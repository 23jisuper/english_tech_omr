import base64
import json
import os
import re
import time
import urllib.error
import urllib.request
from dataclasses import dataclass
from pathlib import Path
from urllib.parse import urlparse
from io import BytesIO

from dotenv import load_dotenv
from PIL import Image, ImageOps

from .config import get
from .omr_service import recognize_standard_choices
from .paths import APP_ROOT

load_dotenv(APP_ROOT / ".env")

# 16 × 16 标准白色 PNG，仅用于验证接口与多模态图片输入是否可用。
CONNECTION_TEST_IMAGE = "iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAIAAACQkWg2AAAAI0lEQVR4nGP8//8/AymAiSTVDKMaiANMRKqDg1ENxACSQwkAVW0DHeN02ZEAAAAASUVORK5CYII="

# 密钥回显前缀：以该前缀开头的值视为打码值，保存时沿用数据库中的原文。
MASKED_KEY_PREFIX = "••••"


@dataclass(frozen=True)
class ModelConfig:
    base_url: str
    api_key: str
    model: str
    timeout: float
    temperature: float = 0.0
    max_tokens: int | None = None


def _model_registry() -> list[dict]:
    """config.yaml ai.models 段的模型注册表（非敏感信息）。

    每个条目：name / base_url / api_key_env（密钥在 .env 中的变量名）/
    timeout / temperature / max_tokens。仅返回结构合法的条目。
    """
    entries = get("ai", "models", default=[]) or []
    registry = []
    for entry in entries:
        if not isinstance(entry, dict) or not entry.get("name") or not entry.get("base_url"):
            continue
        registry.append({
            "name": str(entry["name"]).strip(),
            "base_url": str(entry["base_url"]).strip().rstrip("/"),
            "api_key_env": str(entry.get("api_key_env") or "AI_API_KEY"),
            "timeout": float(entry.get("timeout") or os.getenv("AI_TIMEOUT", "120")),
            "temperature": float(entry.get("temperature", 0) or 0),
            "max_tokens": int(entry["max_tokens"]) if entry.get("max_tokens") else None,
        })
    return registry


def _model_entry(model: str) -> dict | None:
    for entry in _model_registry():
        if entry["name"] == model:
            return entry
    return None


def saved_connection():
    """前端“模型连接”页保存的完整配置（base_url / api_key / model / timeout）。

    密钥原文仅在后端使用；任何接口响应都只能通过 connection_summary() 回显打码值。
    """
    from .database import get_setting

    try:
        saved = json.loads(get_setting("model_connection", "{}"))
        if isinstance(saved, dict):
            return saved
    except json.JSONDecodeError:
        pass
    return {}


def connection_summary():
    """供接口返回的连接信息：密钥只回显末 4 位打码值。"""
    saved = saved_connection()
    api_key = str(saved.get("api_key") or "").strip()
    base_url = str(saved.get("base_url") or "").strip()
    model = str(saved.get("model") or "").strip()
    try:
        timeout = float(saved.get("timeout") or 0)
    except (TypeError, ValueError):
        timeout = 0
    return {
        "baseUrl": base_url,
        "model": model,
        "timeout": timeout or 120,
        "apiKeyMasked": f"{MASKED_KEY_PREFIX}{api_key[-4:]}" if api_key else "",
        "configured": bool(base_url and model and api_key),
    }


def configured_models():
    """已可用（连接已配置）的模型列表：前端保存的连接优先，注册表与旧环境变量兜底。"""
    saved = saved_connection()
    models = []
    if all(str(saved.get(key) or "").strip() for key in ("base_url", "api_key", "model")):
        models.append(str(saved["model"]).strip())
    for entry in _model_registry():
        if os.getenv(entry["api_key_env"]) and entry["name"] not in models:
            models.append(entry["name"])
    legacy_list = os.getenv("AI_MODELS", "")
    for model in re.split(r"[,，\n]", legacy_list) + [os.getenv("AI_MODEL", "")]:
        model = model.strip()
        if model and model not in models:
            models.append(model)
    return models


def active_model():
    from .database import get_setting

    saved = get_setting("active_model")
    models = configured_models()
    return saved if saved in models else (models[0] if models else "")


def provider_config():
    # 保留旧配置中的 AI_PROVIDER=mock 也不会再启用演示识别。
    return "openai_compatible", bool(configured_models())


def resolve_config(base_url=None, api_key=None, model=None, timeout=None):
    model_name = (model or active_model()).strip()
    saved = saved_connection()
    if not base_url and not api_key and model_name and model_name == saved.get("model"):
        # 前端保存的连接配置优先；环境变量仅在未保存时兜底。
        try:
            saved_timeout = float(saved.get("timeout") or 0)
        except (TypeError, ValueError):
            saved_timeout = 0
        config = ModelConfig(
            base_url=str(saved.get("base_url") or "").strip().rstrip("/"),
            api_key=str(saved.get("api_key") or "").strip(),
            model=model_name,
            timeout=float(timeout or saved_timeout or os.getenv("AI_TIMEOUT", "120")),
        )
    else:
        entry = _model_entry(model_name) or {}
        config = ModelConfig(
            base_url=(base_url or entry.get("base_url") or os.getenv("AI_BASE_URL", "")).strip().rstrip("/"),
            api_key=(api_key or os.getenv(entry.get("api_key_env", "AI_API_KEY"), "") or os.getenv("AI_API_KEY", "")).strip(),
            model=model_name,
            timeout=float(timeout or entry.get("timeout") or os.getenv("AI_TIMEOUT", "120")),
            temperature=float(entry.get("temperature", 0)),
            max_tokens=entry.get("max_tokens"),
        )
    if not all((config.base_url, config.api_key, config.model)):
        raise ValueError("请先在 config.yaml 的 ai.models 配置模型，并在 .env 设置对应密钥")
    if urlparse(config.base_url).scheme not in {"http", "https"}:
        raise ValueError("模型 base_url 必须是有效的 HTTP 或 HTTPS 地址")
    if not 1 <= config.timeout <= 300:
        raise ValueError("模型超时时间必须在 1 到 300 秒之间")
    return config


def _request_chat(payload, config):
    request = urllib.request.Request(
        config.base_url + "/chat/completions",
        data=json.dumps(payload).encode(),
        headers={"Content-Type": "application/json", "Authorization": "Bearer " + config.api_key},
        method="POST",
    )
    try:
        with urllib.request.urlopen(request, timeout=config.timeout) as response:
            return json.loads(response.read())
    except urllib.error.HTTPError as exc:
        detail = ""
        try:
            error_body = json.loads(exc.read())
            detail = error_body.get("error", {}).get("message", "") if isinstance(error_body, dict) else ""
        except (json.JSONDecodeError, AttributeError):
            pass
        raise RuntimeError(f"模型接口返回 HTTP {exc.code}{'：' + detail if detail else ''}") from exc
    except (urllib.error.URLError, TimeoutError, json.JSONDecodeError) as exc:
        raise RuntimeError(f"无法连接模型接口：{exc}") from exc


def _message_content(body):
    content = body["choices"][0]["message"]["content"]
    if isinstance(content, str):
        return content
    if isinstance(content, list):
        return "".join(part.get("text", "") for part in content if isinstance(part, dict))
    raise ValueError("模型返回了不支持的消息格式")


def test_connection(base_url=None, api_key=None, model=None, timeout=None):
    config = resolve_config(base_url, api_key, model, timeout)
    payload = {
        "model": config.model,
        "temperature": 0,
        "max_tokens": 256,
        "messages": [{"role": "user", "content": [
            {"type": "text", "text": "This is a vision API connection test. Reply with OK only."},
            {"type": "image_url", "image_url": {"url": f"data:image/png;base64,{CONNECTION_TEST_IMAGE}"}},
        ]}],
    }
    started = time.perf_counter()
    try:
        body = _request_chat(payload, config)
        content = _message_content(body).strip()
        if not content:
            raise ValueError("模型返回了空内容")
    except (KeyError, IndexError, TypeError, ValueError) as exc:
        raise RuntimeError(f"模型响应格式无效：{exc}") from exc
    return {
        "success": True,
        "model": config.model,
        "latencyMs": round((time.perf_counter() - started) * 1000),
        "message": "模型连接与图片输入验证通过",
        "response": content[:100],
    }


DEFAULT_PROMPTS = {
    "common": (
        "所有图片是同一学生答题卡的连续页面，请跨页读取。答题卡只有一、选择题；二、填空题；三、书面表达三个模块，禁止新增或细分模块。"
        "只能使用题目清单中已有的印刷题号作为 number；题号可能跨列、跳号或不按视觉顺序排列。"
        "必须直接读取题号旁的学生答案，禁止按视觉顺序重新编号、连续补号或根据上一题推算下一题。"
        "无法辨认时 answer 留空且 confidence 小于 0.5，不得猜测。"
    ),
    "fill": (
        "忠实转写学生填写的英文，不纠正拼写、语法或大小写。有划改时取最终保留的内容。"
        "忽略红叉、绿框、蓝色数字等批改标记。score 为 null，feedback 留空。"
    ),
    "essay": (
        "完整转写作文并保留自然换行，不润色原文；再依据评分细则给出不超过该题分值的建议分 score，"
        "并在 feedback 中用中文简要说明扣分点。"
    ),
}
MODULES = (("二、填空题", {"fill"}, "fill"), ("三、书面表达", {"essay"}, "essay"))


def get_prompts():
    from .database import get_setting

    prompts = dict(DEFAULT_PROMPTS)
    try:
        saved = json.loads(get_setting("recognition_prompts", "{}"))
        if isinstance(saved, dict):
            for key in prompts:
                if isinstance(saved.get(key), str):
                    prompts[key] = saved[key]
    except json.JSONDecodeError:
        pass
    return prompts


def build_recognition_prompt(questions, rubric, prompts=None):
    prompts = prompts or get_prompts()
    question_spec = [
        {"number": q["number"], "section": q["section"], "type": q["type"], "score": q["score"]}
        for q in questions
    ]
    # 选择题永远由本地 OMR 识别，不会进入模型请求。
    scope = "本次只处理清单中的填空题和书面表达；选择题由本地 OMR 识别，禁止读取。"
    parts = ["你是英语答题卡识别与评分助手。只处理本次指定的题目，最终合并到同一个 results 数组。", scope, prompts["common"]]
    for module_name, types, prompt_key in MODULES:
        if any(q["type"] in types for q in questions):
            parts.append(f"【{module_name}提取规则】\n{prompts[prompt_key]}")
    parts.extend([
        f"【题目清单】\n{json.dumps(question_spec, ensure_ascii=False)}",
        f"【作文评分细则】\n{rubric or '按内容、语言、结构综合评分'}",
        "【固定输出协议】\n仅返回 JSON 对象 {\"results\":[...]}，每项为 {number:number,answer:string,confidence:0到1,score:number|null,feedback:string,page:number}。"
        "page 为该题答案来源的答题卡页码（从 1 开始，与图片标注的页码一致）。"
        "题目清单中每题最多返回一次，不得返回清单之外的题号。",
    ])
    return "\n\n".join(parts)


def _prepare_image_for_ai(image_bytes, mime_type):
    try:
        image = ImageOps.exif_transpose(Image.open(BytesIO(image_bytes))).convert("RGB")
        if image.width < 1600:
            ratio = 1600 / image.width
            image = image.resize((1600, round(image.height * ratio)), Image.Resampling.LANCZOS)
        if image.width > 2400:
            ratio = 2400 / image.width
            image = image.resize((2400, round(image.height * ratio)), Image.Resampling.LANCZOS)
        image = ImageOps.autocontrast(image, cutoff=1)
        output = BytesIO()
        image.save(output, format="JPEG", quality=92, optimize=True)
        return output.getvalue(), "image/jpeg"
    except (OSError, ValueError):
        return image_bytes, mime_type


def _recognize_with_ai(config, pages, questions, rubric):
    content = [{"type": "text", "text": build_recognition_prompt(questions, rubric)}]
    for index, (image_bytes, mime_type) in enumerate(pages, start=1):
        prepared_bytes, prepared_mime = _prepare_image_for_ai(image_bytes, mime_type)
        content.append({"type": "text", "text": f"答题卡第 {index} 页："})
        content.append({"type": "image_url", "image_url": {"url": f"data:{prepared_mime};base64,{base64.b64encode(prepared_bytes).decode()}"}})
    payload = {
        "model": config.model,
        "temperature": config.temperature,
        "response_format": {"type": "json_object"},
        "messages": [{"role": "user", "content": content}],
    }
    if config.max_tokens:
        payload["max_tokens"] = config.max_tokens
    try:
        body = _request_chat(payload, config)
        message = _message_content(body)
        cleaned = re.sub(r"^```(?:json)?\s*|\s*```$", "", message.strip())
        parsed = json.loads(cleaned)
        results = parsed.get("results", []) if isinstance(parsed, dict) else parsed
        if not isinstance(results, list):
            raise ValueError("AI 返回的 results 不是数组")
    except (KeyError, IndexError, TypeError, ValueError, json.JSONDecodeError) as exc:
        raise RuntimeError(f"AI 返回结果解析失败：{exc}") from exc

    allowed_numbers = {q["number"] for q in questions}
    accepted = []
    seen = set()
    for result in results:
        try:
            number = int(result.get("number"))
        except (TypeError, ValueError, AttributeError):
            continue
        if number in allowed_numbers and number not in seen:
            # 记录答案来源页码，供复核页点击题号时翻页定位。
            try:
                page = int(result.get("page", 0) or 0)
            except (TypeError, ValueError):
                page = 0
            if len(pages) == 1:
                page = 1
            result.pop("page", None)
            result["detail"] = {"engine": "llm", **({"pageIndex": page - 1} if 1 <= page <= len(pages) else {})}
            accepted.append(result)
            seen.add(number)
    return accepted


def recognize(pages, questions, rubric, custom_spec=None, template_key=None):
    config = resolve_config()
    if not pages:
        raise ValueError("至少需要一张答题卡页面图片")

    # 固定的两条流水线：选择题一律走本地 OMR（内置模板硬编码坐标，或自定义模板的
    # 标定数据 custom_spec）；填空与作文走一次多模态 AI 调用。
    # 未标定的模板在上游已被拒绝，这里不存在"选择题交给 AI"的兜底路径。
    choices = [q for q in questions if q["type"] in {"single", "multiple"}]
    writing = [q for q in questions if q["type"] not in {"single", "multiple"}]
    result_map = recognize_standard_choices(pages, choices, spec=custom_spec, template_key=template_key)
    if writing:
        for result in _recognize_with_ai(config, pages, writing, rubric):
            result_map[int(result["number"])] = result

    ordered = [result_map[q["number"]] for q in questions if q["number"] in result_map]
    return ordered, "live"
