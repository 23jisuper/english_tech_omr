import json
import os
import tempfile
import unittest
import urllib.error
from io import BytesIO
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient

# 存量用例默认在免登录模式下运行；AuthApiTest 单独验证登录鉴权流程。
os.environ.setdefault("APP_AUTH", "0")
# 功能开关（omr_lab / sheets_manage）跟随本地 config.yaml，测试统一强制开启。
os.environ.setdefault("APP_FEATURES", "1")

from backend import ai_service, database, main, sheets
from backend.grading import clamp_essay_score, grade_objective


class GradingRulesTest(unittest.TestCase):
    def test_single_ignores_case_and_space(self):
        question = {"type": "single", "score": 5, "correct_answer": "A", "alternatives": []}
        self.assertEqual(grade_objective(question, "  a ")[0], 5)

    def test_multiple_ignores_order_and_separator(self):
        question = {"type": "multiple", "score": 10, "correct_answer": "ACD", "alternatives": []}
        self.assertEqual(grade_objective(question, "d, a c")[0], 10)
        self.assertEqual(grade_objective(question, "A C")[0], 0)

    def test_fill_accepts_alternative(self):
        question = {"type": "fill", "score": 8, "correct_answer": "take part in", "alternatives": ["participate in"]}
        self.assertEqual(grade_objective(question, " Participate   In ")[0], 8)

    def test_essay_score_is_clamped(self):
        self.assertEqual(clamp_essay_score(99, 25), 25)
        self.assertEqual(clamp_essay_score(-3, 25), 0)
        self.assertEqual(clamp_essay_score("bad", 25), 0)


class ModelRegistryTest(unittest.TestCase):
    def test_registry_entry_resolves_base_url_key_and_params(self):
        with patch.dict("os.environ", {"MIMO_API_KEY": "mimo-secret"}, clear=False):
            config = ai_service.resolve_config(model="mimo-v2.6-pro")
        self.assertEqual(config.base_url, "https://api.xiaomimimo.com/v1")
        self.assertEqual(config.api_key, "mimo-secret")
        self.assertEqual(config.model, "mimo-v2.6-pro")
        self.assertEqual(config.timeout, 120)
        self.assertEqual(config.temperature, 0)
        self.assertIsNone(config.max_tokens)

    def test_registry_model_stays_hidden_until_key_configured(self):
        with patch.dict("os.environ", {}, clear=True):
            self.assertNotIn("mimo-v2.6-pro", ai_service.configured_models())
        with patch.dict("os.environ", {"MIMO_API_KEY": "mimo-secret"}, clear=False):
            self.assertIn("mimo-v2.6-pro", ai_service.configured_models())


class ModuleRecognitionTest(unittest.TestCase):
    @patch("backend.ai_service.get_prompts", return_value=ai_service.DEFAULT_PROMPTS)
    @patch("backend.ai_service.resolve_config")
    @patch("backend.ai_service._request_chat")
    def test_choices_never_reach_ai_and_writing_uses_focused_request(self, request_chat, resolve_config, _prompts):
        # 两条独立流水线：选择题只走本地 OMR，不会作为 AI 的输入；
        # OMR 无法定位时选择题直接缺席，落库后由教师人工复核。
        resolve_config.return_value = ai_service.ModelConfig("https://models.example.com/v1", "key", "vision", 120)
        questions = [
            {"number": 1, "section": "一、选择题", "type": "single", "score": 2},
            {"number": 2, "section": "二、填空题", "type": "fill", "score": 2},
            {"number": 3, "section": "三、书面表达", "type": "essay", "score": 15},
        ]
        request_chat.return_value = {"choices": [{"message": {"content": json.dumps({"results": [
            {"number": 1, "answer": "A"}, {"number": 2, "answer": "home"}, {"number": 3, "answer": "作文"},
            {"number": 1, "answer": "B"}, {"number": 99, "answer": "越界"},
        ]})}}]}

        results, mode = ai_service.recognize([(b"page", "image/jpeg")], questions, "内容、语言、结构")
        self.assertEqual(mode, "live")
        # 无效图片使 OMR 定位失败，选择题 1 不进入 AI 请求，结果中缺席交人工。
        self.assertEqual([result["number"] for result in results], [2, 3])
        self.assertEqual(request_chat.call_count, 1)
        writing_prompt = request_chat.call_args_list[0].args[0]["messages"][0]["content"][0]["text"]
        self.assertIn("【二、填空题提取规则】", writing_prompt)
        self.assertIn("【三、书面表达提取规则】", writing_prompt)
        self.assertNotIn("【一、选择题提取规则】", writing_prompt)
        self.assertIn("禁止按视觉顺序重新编号", writing_prompt)
        self.assertIn("【固定输出协议】", writing_prompt)
        self.assertIn("【作文评分细则】\n内容、语言、结构", writing_prompt)
        writing_spec = writing_prompt.split("【题目清单】\n", 1)[1].split("\n\n", 1)[0]
        self.assertEqual(len(json.loads(writing_spec)), 2)


class FakeResponse:
    def __init__(self, payload):
        self.payload = payload

    def read(self):
        return json.dumps(self.payload).encode()

    def __enter__(self):
        return self

    def __exit__(self, *args):
        return False


class ApiWorkflowTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.old_db = database.DB_PATH
        self.old_upload = main.UPLOAD_DIR
        self.old_sheets_dir = sheets.SHEETS_DIR
        database.DB_PATH = Path(self.temp.name) / "test.db"
        main.UPLOAD_DIR = Path(self.temp.name) / "uploads"
        main.UPLOAD_DIR.mkdir()
        sheets.SHEETS_DIR = Path(self.temp.name) / "sheets"
        sheets.SHEETS_DIR.mkdir()
        database.init_db()
        self.client = TestClient(main.app)

    def tearDown(self):
        self.temp.cleanup()
        database.DB_PATH = self.old_db
        main.UPLOAD_DIR = self.old_upload
        sheets.SHEETS_DIR = self.old_sheets_dir

    def test_sheet_import_validate_activate_and_delete(self):
        """答题卡管理：导入校验（定位标不足如实报告）、激活、内置保护、删除清理。"""
        from PIL import Image as PILImage
        buffer = BytesIO()
        PILImage.new("RGB", (600, 800), "white").save(buffer, "PNG")
        listing = self.client.get("/api/sheets").json()
        self.assertEqual(
            sorted(sheet["id"] for sheet in listing if sheet["isBuiltin"]),
            ["builtin-standard-v1", "builtin-standard-v2"],
        )
        created = self.client.post(
            "/api/sheets/import",
            data={"name": "测试答题卡"},
            files={"file": ("sheet.png", buffer.getvalue(), "image/png")},
        )
        self.assertEqual(created.status_code, 201, created.text)
        sheet = created.json()
        self.assertEqual(sheet["pageCount"], 1)
        # 白纸无定位标：校验不通过，但导入成功且问题如实记录
        self.assertFalse(sheet["validation"]["ok"])
        self.assertTrue(any("定位标" in issue for issue in sheet["validation"]["issues"]))
        self.assertEqual(self.client.post(f"/api/sheets/{sheet['id']}/activate").status_code, 200)
        listing = self.client.get("/api/sheets").json()
        self.assertEqual([item["id"] for item in listing if item["active"]], [sheet["id"]])
        self.assertEqual(self.client.delete("/api/sheets/builtin-standard-v1").status_code, 403)
        self.assertEqual(self.client.delete(f"/api/sheets/{sheet['id']}").status_code, 204)
        self.assertFalse(Path(sheets.SHEETS_DIR / sheet["id"]).exists())
        self.assertEqual(self.client.post("/api/sheets/import", files={"file": ("x.gif", b"gif", "image/gif")}).status_code, 400)

    def test_upload_uses_selected_sheet_template(self):
        """选择题强制 OMR：未标定的自定义模板 400 拒绝；标定后传入标定数据；内置模板 spec 为 None。"""
        from PIL import Image as PILImage
        buffer = BytesIO()
        PILImage.new("RGB", (600, 800), "white").save(buffer, "PNG")
        png = buffer.getvalue()
        sheet = self.client.post("/api/sheets/import", data={"name": "自定义卡"}, files={"file": ("c.png", png, "image/png")}).json()
        exam = self.client.post("/api/exams", json={
            "name": "分流测试卷", "questions": [
                {"number": 1, "section": "一、选择题", "type": "single", "score": 2, "correctAnswer": "A"},
                {"number": 2, "section": "二、填空题", "type": "fill", "score": 5, "correctAnswer": "apple"},
            ]}).json()
        # 未标定的自定义模板：直接拒绝，不存在"选择题交给 AI"的兜底
        response = self.client.post(f"/api/exams/{exam['id']}/submissions",
            data={"student_name": "张三", "sheet_id": sheet["id"]},
            files={"files": ("p.png", png, "image/png")})
        self.assertEqual(response.status_code, 400)
        self.assertIn("尚未标定坐标", response.json()["detail"])
        # 标定后：recognize 收到自定义模板的标定数据
        spec = {
            "anchors": [[50, 40], [550, 40], [50, 760], [550, 760]],
            "questions": {
                "1": {"bubbles": [
                    {"option": "A", "x": 100, "y": 200, "width": 25, "height": 14},
                    {"option": "B", "x": 131, "y": 200, "width": 25, "height": 14},
                    {"option": "C", "x": 162, "y": 200, "width": 25, "height": 14},
                    {"option": "D", "x": 193, "y": 200, "width": 25, "height": 14},
                ]},
            },
        }
        saved = self.client.put(f"/api/sheets/{sheet['id']}/calibration", json=spec)
        self.assertEqual(saved.status_code, 200, saved.text)
        self.assertTrue(saved.json()["calibrated"])
        with patch.object(main, "recognize", return_value=([], "live")) as mocked:
            response = self.client.post(f"/api/exams/{exam['id']}/submissions",
                data={"student_name": "张三", "sheet_id": sheet["id"]},
                files={"files": ("p.png", png, "image/png")})
            self.assertEqual(response.status_code, 201, response.text)
            passed_spec = mocked.call_args.kwargs["custom_spec"]
            self.assertEqual(passed_spec["anchors"], spec["anchors"])
            self.assertIn("1", passed_spec["questions"])
        # 内置标准模板：custom_spec 为 None（使用硬编码坐标）
        with patch.object(main, "recognize", return_value=([], "live")) as mocked:
            response = self.client.post(f"/api/exams/{exam['id']}/submissions",
                data={"student_name": "李四"}, files={"files": ("p.png", png, "image/png")})
            self.assertEqual(response.status_code, 201, response.text)
            self.assertIsNone(mocked.call_args.kwargs["custom_spec"])
        response = self.client.post(f"/api/exams/{exam['id']}/submissions",
            data={"student_name": "王五", "sheet_id": "not-exist"}, files={"files": ("p.png", png, "image/png")})
        self.assertEqual(response.status_code, 400)

    def test_sheet_auto_detect_grid(self):
        """自动检测版式：程序生成规整网格（4 锚点 + 2列×5行×4气泡）应完整检出；无气泡白图报 400。"""
        from PIL import Image as PILImage, ImageDraw
        image = PILImage.new("L", (600, 800), 255)
        draw = ImageDraw.Draw(image)
        for cx, cy in ((27, 27), (573, 27), (27, 773), (573, 773)):
            # 空心定位标（实心 fill≈1.0 会被锚点过滤的 fill_max=0.98 拒绝）
            draw.rectangle((cx - 17, cy - 17, cx + 17, cy + 17), outline=0, width=6)
        for row in range(5):
            y = 100 + row * 30
            for col_start in (100, 320):
                for index in range(4):
                    x = col_start + index * 28
                    draw.rectangle((x - 10, y - 4, x + 10, y + 4), outline=0, width=2)
        buffer = BytesIO()
        image.save(buffer, "PNG")
        created = self.client.post("/api/sheets/import", data={"name": "检测卡"},
            files={"file": ("grid.png", buffer.getvalue(), "image/png")})
        self.assertEqual(created.status_code, 201, created.text)
        result = self.client.get(f"/api/sheets/{created.json()['id']}/auto-detect")
        self.assertEqual(result.status_code, 200, result.text)
        data = result.json()
        self.assertEqual(len(data["anchors"]), 4)
        self.assertEqual(len(data["questions"]), 10)
        for question in data["questions"]:
            self.assertEqual(len(question["bubbles"]), 4)
        first = data["questions"][0]["bubbles"]
        self.assertAlmostEqual(first[0]["x"], 100, delta=2)
        self.assertAlmostEqual(first[-1]["x"], 184, delta=2)
        # 顺序：行优先（第 2 组是同行右列）
        self.assertAlmostEqual(data["questions"][1]["bubbles"][0]["x"], 320, delta=2)
        # 内置模板无预览图 → 404；白图无气泡 → 400
        self.assertEqual(self.client.get("/api/sheets/builtin-standard-v1/auto-detect").status_code, 404)
        white = BytesIO()
        PILImage.new("L", (600, 800), 255).save(white, "PNG")
        plain = self.client.post("/api/sheets/import", data={"name": "空白卡"},
            files={"file": ("white.png", white.getvalue(), "image/png")})
        self.assertEqual(self.client.get(f"/api/sheets/{plain.json()['id']}/auto-detect").status_code, 400)

    def test_sheet_calibration_validation(self):
        """标定 API：结构校验（锚点顺序/气泡数量/选项字母）、内置模板不可标定、GET 回读。"""
        spec = {
            "anchors": [[50, 40], [550, 40], [50, 760], [550, 760]],
            "questions": {"1": {"bubbles": [
                {"option": "A", "x": 100, "y": 200, "width": 25, "height": 14},
                {"option": "B", "x": 131, "y": 200, "width": 25, "height": 14},
            ]}},
        }
        # 内置模板不可标定
        self.assertEqual(self.client.put("/api/sheets/builtin-standard-v1/calibration", json=spec).status_code, 403)
        from PIL import Image as PILImage
        buffer = BytesIO()
        PILImage.new("RGB", (600, 800), "white").save(buffer, "PNG")
        created = self.client.post("/api/sheets/import", data={"name": "标定卡"},
            files={"file": ("c.png", buffer.getvalue(), "image/png")})
        self.assertEqual(created.status_code, 201, created.text)
        sheet_id = created.json()["id"]
        self.assertIsNone(self.client.get(f"/api/sheets/{sheet_id}/calibration").json())
        # 未标定前列表中 calibrated=False
        self.assertFalse(created.json()["calibrated"])
        # 定位标顺序错误 → 400
        bad = {**spec, "anchors": [[550, 40], [50, 40], [50, 760], [550, 760]]}
        self.assertEqual(self.client.put(f"/api/sheets/{sheet_id}/calibration", json=bad).status_code, 400)
        # 选项字母非法 → 400
        bad_bubble = {"anchors": spec["anchors"], "questions": {"1": {"bubbles": [
            {"option": "Z", "x": 100, "y": 200, "width": 25, "height": 14},
            {"option": "B", "x": 131, "y": 200, "width": 25, "height": 14},
        ]}}}
        self.assertEqual(self.client.put(f"/api/sheets/{sheet_id}/calibration", json=bad_bubble).status_code, 400)
        # 题目为空 → 400
        self.assertEqual(self.client.put(f"/api/sheets/{sheet_id}/calibration", json={"anchors": spec["anchors"], "questions": {}}).status_code, 400)
        # 合法数据保存后 GET 回读一致
        self.assertEqual(self.client.put(f"/api/sheets/{sheet_id}/calibration", json=spec).status_code, 200)
        fetched = self.client.get(f"/api/sheets/{sheet_id}/calibration").json()
        self.assertEqual(fetched["anchors"], spec["anchors"])
        self.assertEqual(fetched["questions"]["1"]["bubbles"][0]["option"], "A")
        self.assertIn("templateName", fetched)
        listing = {item["id"]: item for item in self.client.get("/api/sheets").json()}
        self.assertTrue(listing[sheet_id]["calibrated"])

    @patch("backend.main.recognize")
    def test_submission_delete_removes_record_and_images(self, _recognize):
        _recognize.return_value = ([{
            "number": number, "answer": "A", "confidence": 0.96, "score": None, "feedback": "",
        } for number in range(1, 9)], "live")
        exam = self.client.get("/api/exams").json()[0]
        created = self.client.post(
            f"/api/exams/{exam['id']}/submissions",
            data={"student_name": "待删除学生"},
            files=[("files", ("sheet.png", b"sheet-image", "image/png"))],
        )
        self.assertEqual(created.status_code, 201, created.text)
        detail = created.json()
        submission_id = detail["id"]
        image_url = detail["imageUrls"][0]
        self.assertEqual(self.client.get(image_url).status_code, 200)

        deleted = self.client.delete(f"/api/submissions/{submission_id}")
        self.assertEqual(deleted.status_code, 204)
        self.assertEqual(self.client.get(f"/api/submissions/{submission_id}").status_code, 404)
        self.assertEqual(self.client.get(image_url).status_code, 404)
        remaining = [s["id"] for s in self.client.get("/api/submissions").json()]
        self.assertNotIn(submission_id, remaining)

    def test_omr_lab_feature_gate(self):
        """OMR 试验台功能开关（config.yaml app.features.omr_lab）：关闭时接口 403，健康检查同步标志。"""
        with patch.object(main, "omr_lab_enabled", lambda: True):
            self.assertTrue(self.client.get("/api/health").json()["features"]["omrLab"])
            self.assertEqual(self.client.get("/api/omr/template").status_code, 200)
        with patch.object(main, "omr_lab_enabled", lambda: False):
            self.assertFalse(self.client.get("/api/health").json()["features"]["omrLab"])
            self.assertEqual(self.client.get("/api/omr/template").status_code, 403)

    def test_sheets_manage_feature_gate(self):
        """答题卡管理功能开关（config.yaml app.features.sheets_manage）：关闭时管理接口 403，模板列表对批改页保持可用。"""
        with patch.object(main, "sheets_manage_enabled", lambda: True):
            self.assertTrue(self.client.get("/api/health").json()["features"]["sheetsManage"])
            self.assertEqual(self.client.get("/api/sheets").status_code, 200)
        with patch.object(main, "sheets_manage_enabled", lambda: False):
            self.assertFalse(self.client.get("/api/health").json()["features"]["sheetsManage"])
            self.assertEqual(self.client.get("/api/sheets").status_code, 200)
            self.assertEqual(self.client.post("/api/sheets/import", data={"name": "x"}, files={"file": ("x.png", b"png", "image/png")}).status_code, 403)
            self.assertEqual(self.client.delete("/api/sheets/builtin-standard-v1").status_code, 403)

    def tearDown(self):
        database.DB_PATH = self.old_db
        main.UPLOAD_DIR = self.old_upload
        self.temp.cleanup()

    @patch("backend.main.provider_config", return_value=("openai_compatible", False))
    def test_health_never_uses_demo_mode(self, _config):
        response = self.client.get("/api/health")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["mode"], "live")
        self.assertFalse(response.json()["aiConfigured"])

    def test_model_selection_and_prompts_are_saved_without_exposing_secrets(self):
        environment = {
            "AI_BASE_URL": "https://models.example.com/v1",
            "AI_API_KEY": "server-secret",
            "AI_MODEL": "vision-a",
            "AI_MODELS": "vision-a,vision-b",
            "MIMO_API_KEY": "",
        }
        with patch.dict("os.environ", environment, clear=False):
            initial = self.client.get("/api/settings")
            self.assertEqual(initial.status_code, 200)
            self.assertEqual(initial.json()["configuredModels"], ["vision-a", "vision-b"])
            self.assertNotIn("server-secret", initial.text)
            prompts = initial.json()["prompts"]
            prompts["fill"] = "自定义填空题提取规则"
            saved = self.client.put("/api/settings", json={"activeModel": "vision-b", "prompts": prompts})
            self.assertEqual(saved.status_code, 200, saved.text)
            self.assertEqual(saved.json()["activeModel"], "vision-b")
            self.assertEqual(ai_service.resolve_config().model, "vision-b")
            self.assertEqual(ai_service.get_prompts()["fill"], "自定义填空题提取规则")
            invalid = self.client.put("/api/settings", json={"activeModel": "not-configured", "prompts": prompts})
            self.assertEqual(invalid.status_code, 400)

    def test_frontend_connection_is_saved_and_secret_never_echoed(self):
        # 前端配置的连接优先生效：保存后密钥只回显打码值，原文仅落库供后端调用。
        initial = self.client.get("/api/settings")
        self.assertEqual(initial.status_code, 200)
        self.assertFalse(initial.json()["connection"]["configured"])

        saved = self.client.put("/api/settings", json={
            "activeModel": "front-model",
            "prompts": initial.json()["prompts"],
            "connection": {"baseUrl": "https://front.example.com/v1", "apiKey": "front-secret-key", "model": "front-model", "timeout": 60},
        })
        self.assertEqual(saved.status_code, 200, saved.text)
        body = saved.json()
        self.assertEqual(body["activeModel"], "front-model")
        self.assertEqual(body["connection"]["baseUrl"], "https://front.example.com/v1")
        self.assertEqual(body["connection"]["apiKeyMasked"], "••••-key")
        self.assertNotIn("front-secret-key", saved.text)
        config = ai_service.resolve_config()
        self.assertEqual(config.base_url, "https://front.example.com/v1")
        self.assertEqual(config.api_key, "front-secret-key")
        self.assertEqual(config.model, "front-model")
        self.assertEqual(config.timeout, 60)

        # 打码密钥回传不覆盖原文，但允许更新其他字段；不完整连接被拒绝。
        updated = self.client.put("/api/settings", json={
            "activeModel": "front-model",
            "prompts": body["prompts"],
            "connection": {"baseUrl": "https://front2.example.com/v1", "apiKey": body["connection"]["apiKeyMasked"], "model": "front-model", "timeout": 90},
        })
        self.assertEqual(updated.status_code, 200, updated.text)
        config = ai_service.resolve_config()
        self.assertEqual(config.base_url, "https://front2.example.com/v1")
        self.assertEqual(config.api_key, "front-secret-key")
        self.assertEqual(config.timeout, 90)
        incomplete = self.client.put("/api/settings", json={
            "activeModel": "front-model",
            "prompts": body["prompts"],
            "connection": {"baseUrl": "", "apiKey": "", "model": "", "timeout": 120},
        })
        self.assertEqual(incomplete.status_code, 400)

    @patch("backend.ai_service.urllib.request.urlopen")
    def test_model_connection_sends_real_vision_request(self, urlopen):
        urlopen.return_value = FakeResponse({"choices": [{"message": {"content": "OK"}}]})
        response = self.client.post("/api/ai/test", json={
            "baseUrl": "https://models.example.com/v1",
            "apiKey": "test-key",
            "model": "vision-test",
        })
        self.assertEqual(response.status_code, 200, response.text)
        self.assertTrue(response.json()["success"])
        self.assertEqual(response.json()["model"], "vision-test")
        request = urlopen.call_args.args[0]
        self.assertEqual(request.full_url, "https://models.example.com/v1/chat/completions")
        payload = json.loads(request.data)
        content = payload["messages"][0]["content"]
        self.assertTrue(any(part["type"] == "image_url" for part in content))

    @patch("backend.ai_service.urllib.request.urlopen", side_effect=urllib.error.URLError("connection refused"))
    def test_model_connection_reports_failure(self, _urlopen):
        response = self.client.post("/api/ai/test", json={
            "baseUrl": "https://models.example.com/v1",
            "apiKey": "test-key",
            "model": "vision-test",
        })
        self.assertEqual(response.status_code, 502)
        self.assertIn("无法连接模型接口", response.json()["detail"])

    @patch("backend.main.recognize")
    def test_multipage_grading_uses_one_request_and_preserves_pages(self, recognize):
        recognize.return_value = ([{
            "number": number,
            "answer": "A" if number <= 5 else ("作文" if number == 8 else "答案"),
            "confidence": 0.96,
            "score": 20 if number == 8 else None,
            "feedback": "测试识别",
        } for number in range(1, 9)], "live")
        exam = self.client.get("/api/exams").json()[0]
        response = self.client.post(
            f"/api/exams/{exam['id']}/submissions",
            data={"student_name": "多页测试学生"},
            files=[
                ("files", ("page-1.png", b"first-page", "image/png")),
                ("files", ("page-2.png", b"second-page", "image/png")),
            ],
        )
        self.assertEqual(response.status_code, 201, response.text)
        detail = response.json()
        self.assertEqual(detail["mode"], "live")
        self.assertEqual(len(detail["answers"]), 8)
        self.assertEqual(len(detail["imageUrls"]), 2)
        self.assertEqual(recognize.call_count, 1)
        pages = recognize.call_args.args[0]
        self.assertEqual([page[0] for page in pages], [b"first-page", b"second-page"])
        second_page = self.client.get(detail["imageUrls"][1])
        self.assertEqual(second_page.status_code, 200)
        self.assertEqual(second_page.content, b"second-page")
        for answer in detail["answers"]:
            reviewed = self.client.patch(
                f"/api/submissions/{detail['id']}/answers/{answer['id']}",
                json={"studentAnswer": answer["studentAnswer"], "score": answer["score"], "reviewed": True},
            )
            self.assertEqual(reviewed.status_code, 200, reviewed.text)
        finalized = self.client.post(f"/api/submissions/{detail['id']}/finalize")
        self.assertEqual(finalized.status_code, 200, finalized.text)
        self.assertEqual(finalized.json()["reviewCount"], 0)

    @patch("backend.main.recognize")
    def test_omr_detail_with_option_boxes_is_persisted(self, recognize):
        recognize.return_value = ([{
            "number": number,
            "answer": "A" if number <= 5 else ("作文" if number == 8 else "答案"),
            "confidence": 0.96,
            "score": 20 if number == 8 else None,
            "feedback": "测试识别",
            **({
                "detail": {
                    "engine": "omr",
                    "status": "answered",
                    "options": [{"option": "A", "bbox": [100, 200, 140, 230], "fillRatio": 0.9, "darkRatio": 0.85, "contrast": 120.0, "score": 0.99, "status": "marked"}],
                    "anchors": [[10, 10], [590, 10], [10, 830], [590, 830]],
                    "imageSize": {"width": 600, "height": 840},
                    "pageIndex": 0,
                },
            } if number <= 5 else {}),
        } for number in range(1, 9)], "live")
        exam = self.client.get("/api/exams").json()[0]
        response = self.client.post(
            f"/api/exams/{exam['id']}/submissions",
            data={"student_name": "标记框测试学生"},
            files=[("files", ("page.png", b"page", "image/png"))],
        )
        self.assertEqual(response.status_code, 201, response.text)
        detail = response.json()
        objective = [a for a in detail["answers"] if a["type"] in {"single", "multiple"}]
        written = [a for a in detail["answers"] if a["type"] not in {"single", "multiple"}]
        for answer in objective:
            self.assertEqual(answer["detail"]["engine"], "omr")
            self.assertEqual(answer["detail"]["options"][0]["bbox"], [100, 200, 140, 230])
            self.assertEqual(answer["detail"]["pageIndex"], 0)
        for answer in written:
            self.assertEqual(answer["detail"], {})
        fetched = self.client.get(f"/api/submissions/{detail['id']}").json()
        self.assertEqual(fetched["answers"][0]["detail"]["anchors"][0], [10, 10])

    def test_exam_can_be_updated_in_place_and_deleted(self):
        exam_id = self.client.get("/api/exams").json()[0]["id"]
        detail = self.client.get(f"/api/exams/{exam_id}").json()
        question_ids = {q["number"]: q["id"] for q in detail["questions"]}

        # 原地更新：题号不变时保留原 question id，已有批改记录不受影响
        questions = [{**q, "score": q["score"] + 1} for q in detail["questions"]]
        updated = self.client.put(f"/api/exams/{exam_id}", json={
            "name": "更新后的试卷", "description": "新说明", "rubric": "新细则", "questions": questions,
        })
        self.assertEqual(updated.status_code, 200, updated.text)
        body = updated.json()
        self.assertEqual(body["name"], "更新后的试卷")
        self.assertEqual(body["questions"][0]["score"], questions[0]["score"])
        self.assertEqual(body["questions"][0]["id"], question_ids[body["questions"][0]["number"]])

        # 移除末题
        reduced = questions[:-1]
        resp = self.client.put(f"/api/exams/{exam_id}", json={"name": "更新后的试卷", "description": "", "rubric": "", "questions": reduced})
        self.assertEqual(resp.status_code, 200, resp.text)
        self.assertEqual(len(resp.json()["questions"]), len(reduced))

        # 删除试卷及其级联数据
        deleted = self.client.delete(f"/api/exams/{exam_id}")
        self.assertEqual(deleted.status_code, 204)
        self.assertEqual(self.client.get(f"/api/exams/{exam_id}").status_code, 404)
        self.assertEqual(self.client.delete(f"/api/exams/{exam_id}").status_code, 404)

    @patch("backend.main.recognize")
    def test_too_many_pages_are_rejected_before_model_call(self, recognize):
        exam = self.client.get("/api/exams").json()[0]
        files = [("files", (f"page-{page}.png", b"page", "image/png")) for page in range(7)]
        response = self.client.post(
            f"/api/exams/{exam['id']}/submissions",
            data={"student_name": "页数测试"},
            files=files,
        )
        self.assertEqual(response.status_code, 400)
        recognize.assert_not_called()


class AuthApiTest(unittest.TestCase):
    """登录鉴权：config.yaml app.auth 存在时全接口要求 Bearer token。"""

    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.old_db = database.DB_PATH
        database.DB_PATH = Path(self.temp.name) / "auth.db"
        database.init_db()

    def tearDown(self):
        self.temp.cleanup()
        database.DB_PATH = self.old_db

    def test_login_flow(self):
        saved = os.environ.pop("APP_AUTH", None)
        database.save_settings({"auth_token": ""})
        username = main.auth_credentials()[0]
        try:
            with TestClient(main.app) as client:
                self.assertEqual(client.get("/api/exams").status_code, 401)
                self.assertEqual(
                    client.post("/api/auth/login", json={"username": username, "password": "wrong-password"}).status_code, 401)
                result = client.post("/api/auth/login", json={"username": username, "password": main.auth_credentials()[1]})
                self.assertEqual(result.status_code, 200)
                token = result.json()["token"]
                self.assertEqual(result.json()["username"], username)
                self.assertEqual(
                    client.get("/api/exams", headers={"Authorization": f"Bearer {token}"}).status_code, 200)
                self.assertEqual(client.post("/api/auth/logout", headers={"Authorization": f"Bearer {token}"}).status_code, 200)
                # 登出后 token 失效
                self.assertEqual(
                    client.get("/api/exams", headers={"Authorization": f"Bearer {token}"}).status_code, 401)
        finally:
            database.save_settings({"auth_token": ""})
            if saved is not None:
                os.environ["APP_AUTH"] = saved

    def test_first_run_password_init_flow(self):
        """发布模式：config.yaml 只带账号（密码为空），首次启动在网页初始化密码（加盐哈希存库）。"""
        saved = os.environ.pop("APP_AUTH", None)
        with patch.object(main, "config_auth", return_value={"username": "teacher", "password": ""}):
            try:
                with TestClient(main.app) as client:
                    # 未初始化：业务接口被拦截，状态接口公开且显示待初始化
                    self.assertEqual(client.get("/api/exams").status_code, 401)
                    status = client.get("/api/auth/status").json()
                    self.assertEqual((status["required"], status["initialized"], status["username"]), (True, False, "teacher"))
                    # 初始化：弱密码被校验拦截，成功后直接拿到 token
                    self.assertEqual(client.post("/api/auth/init", json={"password": "123"}).status_code, 422)
                    result = client.post("/api/auth/init", json={"password": "initial-pass"})
                    self.assertEqual(result.status_code, 200, result.text)
                    self.assertTrue(result.json()["token"])
                    # 初始化完成后：init 接口关闭，新密码可登录、旧校验仍生效
                    self.assertEqual(client.post("/api/auth/init", json={"password": "another-pass"}).status_code, 403)
                    self.assertEqual(client.get("/api/exams").status_code, 401)
                    self.assertEqual(client.post("/api/auth/login", json={"username": "teacher", "password": "initial-pass"}).status_code, 200)
                    self.assertEqual(client.post("/api/auth/login", json={"username": "teacher", "password": "wrong"}).status_code, 401)
            finally:
                database.save_settings({"auth_token": ""})
                if saved is not None:
                    os.environ["APP_AUTH"] = saved


if __name__ == "__main__":
    unittest.main()
