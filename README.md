# 英语智评 · english-ai-grading

> 以本地 OMR 为核心的英语答题卡批改系统。手机拍一张答题卡，四角定位、透视校正、逐题填涂判读全部在本机完成，选择题不依赖任何外部服务。

![Python](https://img.shields.io/badge/Python-3.12-3776AB?logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-0.115+-009688?logo=fastapi&logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-4169E1?logo=postgresql&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-Compose-2496ED?logo=docker&logoColor=white)

不需要扫描仪、不需要专用硬件、不联网也能跑完整批改：上传学生答题卡照片（可批量多位学生），系统自动识别判分，教师只复核存疑题目，最后发布成绩并导出 CSV。

> [!IMPORTANT]
> - 本项目目前只针对选择题做过实测；主观题未引入 AI 评测，填空与作文由教师人工录分。
> - 标定的质量直接决定最终评分效果：定位标要点准，气泡框要落在印刷椭圆正中，标定偏一点、后面识别就偏一片。建议标完后先在「OMR 试验台」用一张已填涂的答题卡试读，确认逐题判读正常再投入正式批改。

## 项目优势

- **答题卡可自定义标定，不绑定固定卡型**：任意英语答题卡拍一张空白照片即可自助标定——自动检测四角定位块与选项题组，识别不准时手动框选四角、点选气泡，支持等间距铺排与逐题手动两种方式；标定结果保存为模板，之后同一张卡反复复用，不必迁就厂商出卡或专用扫描仪。
- **识别全在本地**：选择题由自研 OMR 完成，不调用任何外部接口，数据不出内网，断网可用。
- **结果可解释、可疑必复核**：逐题保留填涂比例与置信度，空答、多涂、浅涂不会被强行猜答案，教师对照原图确认即可。
- **轻量自托管**：一条 `docker compose up -d` 起应用与数据库，单机即可支撑日常批改。

## 功能特性

- **本地 OMR**：四角定位 + 透视映射 + 局部自适应阈值 + 同题相对差距判定，全部在 `backend/omr/` 完成；空白、多涂、浅涂直接标记待复核，不做猜测。
- **模板标定**：上传空白答题卡自动检测定位块与选项题组，识别不准可手动框选四角、点选气泡；同一张卡标定一次即可复用。
- **试卷管理**：创建 / 编辑 / 删除试卷，支持 DOCX / TXT 答案导入、分值自动提取与逐题微调。
- **批改流水线**：JPG / PNG / WebP，单张 ≤ 15 MB，一次最多 6 页、总计 40 MB；后台线程池批改，前端轮询进度。
- **复核与发布**：置信度低于 0.80、空答、作文题进入人工复核，点题目即在原图上叠加填涂框；确认后发布成绩并导出 CSV。
- **OMR 试验台**：单张试读，查看定位结果、逐题分数与调试图，不影响正式数据。

## 快速开始

### Docker（推荐）

在 `app/` 目录下先复制环境变量模板，再启动（少了 `.env` 这一步，compose 会直接报 `set POSTGRES_PASSWORD in .env`）：

```bash
cp .env.example .env        # Windows: copy .env.example .env
docker compose up -d --build
```

`.env.example` 里已有一份可直接试用的数据库密码，正式使用建议改成自己的：

```dotenv
POSTGRES_DB=grading
POSTGRES_USER=grading
POSTGRES_PASSWORD=change-me-please
```

浏览器访问 <http://localhost:8000>，无需注册或登录。首次启动自动建表并写入演示数据：

| 内容 | 位置 | 说明 |
| --- | --- | --- |
| 答题卡模板「英语标准答题卡（演示）」 | 答题卡管理 | 已完成四角定位与 66 道题的选项坐标标定 |
| 试卷「英语标准答题卡 · 演示试卷」 | 试卷管理 | 66 道单选，每题 1 分，答案已录入 |
| 已填涂答题卡 `answer-sheet-filled.jpg` | 答题卡批改页下载 | 上传即可看到完整识别与评分结果 |

数据持久化：数据库在 `pg-data` 卷，图片与模板在 `grading-data` 卷，`docker compose down` 不会删除。需要直接查库时执行 `docker compose exec db psql -U grading -d grading`。

### 本地开发

需要 Node.js 20+、Python 3.11+。

```bash
cd app
npm install
python -m pip install -r backend/requirements.txt
npm run dev                 # Windows 也可双击 start-dev.bat
```

访问 <http://localhost:7100>。8000 被占用时自动顺延到 `config.yaml` 的 `server.fallback_port_start`，前端代理同步切换；需要固定端口可用 `API_PORT=8100 npm run dev`。

## 使用流程

首次打开会自动进入分步引导，之后可点右上角「新手指引」重新打开。

| 步骤 | 做什么 | 页面 |
|---|---|---|
| 1. 导入答题卡模板 | 上传空白答题卡，自动识别四角与题组；不准时手动框选四角、点选气泡 | 答题卡管理 |
| 2. 创建试卷并录答案 | 先绑模板，题号与选项数按模板生成；逐题填标准答案与分值 | 试卷管理 |
| 3. 上传答题卡批改 | 选试卷，上传照片，支持多页与批量多学生 | 答题卡批改 |
| 4. 复核存疑题目 | 空答、多涂、浅涂自动待复核，点题目可在原图核对并改答案 | 成绩中心 |
| 5. 发布成绩并导出 | 全部确认后发布，按需导出 CSV | 成绩中心 |

几条硬约束：定位块必须完整入镜；一份试卷绑定一个模板，题号须落在模板范围内、选择题答案须录全才能保存；拍照尽量正对、光线均匀。

## 答题卡标定

标定就是告诉系统这张卡的四角在哪、每道题的选项气泡在哪。进入「答题卡管理」→ 选模板 → 开始标定，多页答题卡逐页切换分别标定。

**步骤 1 · 四角定位标**：任意顺序点击四个角的定位块，第 4 个落下后自动判定左上 / 右上 / 左下 / 右下；照片模糊可先点「自动检测」。点错用「撤销」，「重标四角（保留题组）」只清四角、不动已生成的分块。

**步骤 2 · 分块标定**：一个分块是一段连续题号，填好下表后按提示依次点击气泡。

| 选项 | 含义 |
|---|---|
| 题号范围 | 该分块覆盖的题号，支持 `1-15`、`21-43`、`55,56,58` 等写法 |
| 选项数 | 每题气泡个数，A/B/C/D 即为 4 |
| 排布方式 | `等间距铺排`：点首题全部气泡 + 第 2 题的 A 气泡即按间距推导全部题；`逐题手动`：行距不规则时逐题点，点完一题自动进入下一题 |
| 方向 | `按列（向下）` 或 `按行（向右）`，即题号递增方向 |
| 行数 / 列数 | 分块的行列规模，用于校验题号能否铺满 |

**步骤 3 · 校验保存**：核对叠加框与题号，确认后「保存标定」；有未完成的分块需先标完或删除。分块只是标定辅助，保存后 OMR 只读取题组坐标。「重置标定」清空定位标与全部题组，可从头再来。

## 工作原理

`backend/omr/` 是一条独立的识别流水线，正式批改与试验台共用：

1. **预处理**：EXIF 转正、灰度化、校验竖版与最低分辨率（宽 ≥ 500、高 ≥ 700）。
2. **四角定位**：7 档灰度阈值（55–160）二值化 + 连通域分析，按尺寸 / 长宽比 / 填充度 / 角落距离综合评分；参数不理想时自动放宽角区与长宽比重试。
3. **透视映射**：4 点解单应性矩阵，把模板坐标映射到当前照片，补偿拍摄角度与距离。
4. **ROI 特征**：选项框取中心 62%，提取局部自适应暗像素占比、绝对暗像素占比与背景对比度，加权成 0–1 得分。
5. **分类判定**：动态阈值 `max(0.30, 最高分 × 0.65)`，单选看领先差距，空白看选项均匀度，浅涂 / 多涂 / 缺题分别进入存疑或复核。
6. **输出**：答案 + 状态 + 置信度 + 逐选项分数 + 着色调试图。

调参要点：所有阈值集中在 `config.yaml` 的 `omr` 段，改完需重启后端；浅涂照片先调 `classify.marked_threshold`（0.30 → 0.22），若已判出答案但复核页仍是琥珀色，则是 `app.review_confidence` 这一道独立闸门在起作用。

## 部署与发布

```bash
cd app
docker compose build                              # 构建 english-grading:latest
docker tag english-grading:latest <仓库>/english-grading:<版本>
docker push <仓库>/english-grading:<版本>
```

版本号以 `config.yaml` 的 `app.version` 为单一来源；`.dockerignore` 已排除 `.env`、`data/`、`node_modules/`、`dist/`；升级镜像不影响 `pg-data` 与 `grading-data`；回滚即用旧 tag 重新 `docker compose up -d`。

## 常见问题

- **打不开 <http://localhost:8000>**：先看容器是否在跑 `docker compose ps`，`english-grading` 应为 `Up`（healthy）；没起来就看日志 `docker compose logs --tail=80 english-grading`。常见原因：没创建 `.env`（compose 直接报 `set POSTGRES_PASSWORD in .env`）、`.env` 里 `POSTGRES_PASSWORD` 为空、8000 被占用（改 `.env` 的 `APP_PORT`，或关掉占用进程）、Docker Desktop 未启动或处于 Paused 状态。
- **日志反复出现 `password authentication failed for user "grading"`**：数据库里存的是**初始化时的密码**，之后改 `.env` 不会同步。改过密码、或沿用了旧的 `pg-data` 卷，就会一直连不上。确认后重建：`docker compose down -v`（会清空数据库）再 `docker compose up -d`；不想清数据就进容器改密码：`docker compose exec db psql -U grading -d postgres -c "ALTER ROLE grading WITH PASSWORD '新密码'"`，然后 `docker compose restart english-grading`。
- **提示「未找到答题卡四角定位块」**：确认与该试卷模板是同一张答题卡，四角没被裁掉、没被手指或阴影遮挡；可先用「OMR 试验台」单张试读定位。
- **题目显示「无坐标」**：题号不在所选模板里，检查试卷绑定的模板是否选错。
- **主观题 0 分待复核**：系统默认只跑本地 OMR，填空与作文由教师人工录分，不调用外部模型。
- **浅涂题一直是琥珀色**：见[工作原理](#工作原理)末尾的调参要点。
- **8000 端口被占用**：本地开发自动顺延端口；Docker 部署改 `.env` 的 `APP_PORT`。

## 已知限制

- 依赖模板坐标，未标定的答题卡不能进入批改流程。
- 批改为单实例进程内队列，多实例部署需要外部队列。
- 仓库只包含 PC 端（B/S），接口均为 HTTP API，可直接复用。
- 正式上线还需补齐 HTTPS 与反向代理、自动备份、多教师数据隔离。

## Roadmap

已完成：本地 OMR 全链路、模板标定与自动版式检测、答案导入与分值管理、批量上传与后台批改、人工复核 / 发布 / CSV 导出、OMR 试验台与调试图。

计划中：

- [ ] 补充界面截图与 30 秒演示 GIF
- [ ] 选择并添加 LICENSE
- [ ] 一次上传整叠答题卡与自动分页
- [ ] 上传时自动匹配模板（多模板并存）
- [ ] Excel 成绩导出与班级维度统计
- [ ] 主观题按评分点给分
- [ ] 曲面校正，提升手机拍照容错
- [ ] 识别回归样例集与自动化测试

## 技术栈与引用

**后端**：FastAPI + Uvicorn，psycopg3 连接 PostgreSQL，NumPy / Pillow 处理图像，PyMuPDF 转换 PDF 答题卡，DOCX 答案用标准库 `zipfile` + XML 解析。OMR 为项目内自研，不依赖 OpenCV 等视觉库。

**前端**：React 19 + TypeScript，Vite 构建，Tailwind CSS 排版，lucide-react 图标。

**部署**：Docker 多阶段构建（`node:22-alpine` 编译前端 → `python:3.12-slim` 运行），PostgreSQL 16 作为数据库。

**实现参考**：连通域标记、单应性变换与 ROI 局部自适应阈值均按数字图像处理通用方法在仓库内实现（见 `backend/omr/geometry.py`、`features.py`），并针对手机拍摄的阴影、浅涂与印刷底色做过调参；不含第三方识别代码或训练模型。

## 许可

尚未选择开源许可证，正式开源前请在仓库根目录补充 `LICENSE`。
