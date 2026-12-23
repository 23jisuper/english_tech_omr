# 数据库操作手册（开发阶段）

面向当前 Docker + PostgreSQL 部署方式，记录日常查看数据、修改数据、备份恢复和排错的常用操作。

> 适用环境：`app/` 目录下执行，服务名 `db`，镜像 `postgres:16-trixie`，库名与用户名为 `grading`。
> 密码在 `app/.env` 的 `POSTGRES_PASSWORD`，不要在文档或聊天里明文传播。

---

## 1. 先理解三个前提

1. **数据库没有暴露到宿主机**：`compose.yaml` 里 `db` 只声明了 `5432/tcp`，没有 `ports`，所以宿主机和外部工具都连不上，只能通过容器内部访问。
2. **账号只在首次初始化时创建**：`POSTGRES_USER` / `POSTGRES_DB` / `POSTGRES_PASSWORD` 只在 `pg-data` 卷为空时生效。之后改 `.env` 不会改数据库里的密码，改错会出现「密码认证失败」。
3. **数据存在命名卷 `app_pg-data` 里**，不在你能 `ls` 的目录中。`docker compose down` 保留卷，`down -v` 连卷一起删。

---

## 1.5 命令怎么读（Docker 基础速成）

后面所有命令基本都长这样，先把这一段拆开看懂，剩下的只是换参数：

```bash
docker compose exec db psql -U grading -d grading
└──┬───┘ └─┬─┘ └┬┘ └─┬──┘ └──┬───┘ └─┬─┘
   ①      ②    ③    ④      ⑤      ⑥
```

| 编号 | 片段 | 含义 |
|---|---|---|
| ① | `docker compose` | Docker 的编排插件，读取当前目录的 `compose.yaml`，把「服务名」翻译成真实容器 |
| ② | `exec` | 在**已经在运行**的容器里再启动一个进程（不会新建容器） |
| ③ | `db` | compose 里的**服务名**，不是容器名。真实容器名是 `app-db-1`（项目名\_服务名\_序号） |
| ④ | `psql` | PostgreSQL 客户端程序，在**容器内部**执行；宿主机不需要装 PostgreSQL |
| ⑤ | `-U grading` | 连接数据库使用的**用户名**（不是 Linux 系统用户） |
| ⑥ | `-d grading` | 要连接的**数据库名** |

四个最容易混的点：

1. `docker` 命令用**容器名**，`docker compose` 命令用**服务名**。
2. `exec` 要求容器正在运行，否则报 `service "db" is not running`。
3. `exec` 后面的程序必须存在于镜像里（`psql` 是 postgres 镜像自带的）。
4. `exec` 启动的进程退出后，容器本身继续运行。

### 常用参数

| 参数 | 用在哪 | 作用 |
|---|---|---|
| `-c "SQL"` | `psql` | 执行一条 SQL 后立刻退出，适合脚本和一次性检查 |
| `-f 文件` | `psql` | 执行 SQL 文件 |
| `-T` | `docker compose exec` | 不分配 TTY，**配合管道 `|` 或重定向 `<` `>` 时必须加**，否则输出会错乱 |
| `-t 表名` | `pg_dump` | 只导出指定表 |
| `-s` | `pg_dump` | 只导出结构，不导数据 |
| `-U 用户` / `-d 库` | `psql` / `pg_dump` | 指定用户 / 数据库 |

### 重定向符号由谁执行

```bash
docker compose exec -T db pg_dump -U grading grading > backup.sql
```

`>` 是**宿主机 shell** 处理的，所以 `backup.sql` 写在宿主机的当前目录（`app/`），不在容器里。左侧命令的输出要通过管道传回宿主机再落盘，因此必须加 `-T`。

### 元命令和 SQL 的区别

- `\dt`、`\d 表名`、`\q` 是 psql 的**元命令**，直接回车执行，**不加分号**
- `SELECT ...` 是 **SQL**，**必须以分号结尾**，忘了加分号提示符会停在 `grading-#` 等你补全

---

## 2. 三种进入方式

### 2.1 单条命令（最常用）

```bash
# 先切到 compose.yaml 所在目录，docker compose 默认读取当前目录的配置
cd /home/superj/code/englih_tech/app

# exec 在 db 容器里执行 psql；-c 表示"跑完这条就退出"
docker compose exec db psql -U grading -d grading -c "\dt"
#                  ↑服务名              ↑用户     ↑数据库  ↑执行一条元命令
```

适合快速确认，不需要交互。

### 2.2 交互式命令行

```bash
# 不带 -c 就是交互模式：进入 psql 后可以连续敲多条命令，退出用 \q
docker compose exec db psql -U grading -d grading
```

进去后提示符是 `grading=#`，用 `\q` 退出（Ctrl+D 也可以）。

### 2.3 进入容器 shell

```bash
# sh 是容器里的 shell（不是 psql），相当于"登录到容器内部"
docker compose exec db sh

# 进去之后再手动执行 psql，参数含义同上
psql -U grading -d grading
```

适合要同时用 `ls`、`cat pg_hba.conf` 等命令的场景。退出容器用 `exit`。

### 2.4 图形客户端（DBeaver / pgAdmin）

数据库当前没有端口映射。临时需要时在 `compose.yaml` 的 `db` 服务下加：

```yaml
    ports:
      - "5432:5432"
```

然后 `docker compose up -d db`，客户端连 `127.0.0.1:5432`，库/用户 `grading`，密码取 `.env` 里的值。**用完记得删掉这行**，不要长期把数据库暴露在局域网。

---

## 3. psql 元命令速查

`\` 开头的是 psql 自己的命令，**不需要分号**；SQL 语句必须以 `;` 结尾。

| 命令 | 作用 |
|---|---|
| `\l` | 列出所有数据库 |
| `\dt` | 列出当前库的表 |
| `\d 表名` | 查看表结构、索引、外键 |
| `\d+ 表名` | 更详细（存储、注释） |
| `\du` | 查看数据库用户 |
| `\dn` | 查看 schema |
| `\x` | 切换单行展开显示（字段多时很有用） |
| `\timing` | 显示每条 SQL 的耗时 |
| `\e` | 用编辑器写长 SQL |
| `\q` | 退出 |

---

## 4. 表结构速查

| 表 | 作用 | 关键字段 |
|---|---|---|
| `exams` | 试卷 | `id`、`name`、`rubric`、`created_at` |
| `questions` | 题目 | `exam_id`、`number`、`section`、`type`、`score`、`correct_answer`、`alternatives`(JSON) |
| `submissions` | 一次学生答题卡提交 | `exam_id`、`student_name`、`image_path`、`status`、`score`、`ai_score`、`mode` |
| `answers` | 每题的识别与评分结果 | `submission_id`、`question_id`、`student_answer`、`score`、`confidence`、`needs_review`、`reviewed`、`detail`(JSON) |
| `settings` | 键值配置 | `key`、`value`；模型连接等运行期配置 |

关系：

```
exams 1 ── n questions
exams 1 ── n submissions
submissions 1 ── n answers ── n:1 questions
```

约定：

- 所有主键是 `TEXT`（形如 `exam_xxx`、`sub_xxx`），不是自增数字。
- 所有 `created_at` 是 **UTC 的 ISO 字符串**，例如 `2026-12-15T02:13:29+00:00`。展示北京时间需要 +8 小时。
- `needs_review`、`reviewed` 是 `0/1`，不是布尔类型。
- `detail`、`alternatives` 存 JSON 文本，查询时可用 `detail::jsonb`。

---

## 5. 日常查看

### 5.1 确认表都建好了

```bash
docker compose exec db psql -U grading -d grading -c "\dt"
```

### 5.2 看数据量和库大小

```sql
SELECT 'exams' AS t, COUNT(*) FROM exams
UNION ALL SELECT 'questions', COUNT(*) FROM questions
UNION ALL SELECT 'submissions', COUNT(*) FROM submissions
UNION ALL SELECT 'answers', COUNT(*) FROM answers;

SELECT pg_size_pretty(pg_database_size('grading')) AS db_size;
```

### 5.3 最近批改记录

```sql
SELECT s.student_name, e.name AS exam, s.score, s.status, s.created_at
FROM submissions s JOIN exams e ON e.id = s.exam_id
ORDER BY s.created_at DESC LIMIT 10;
```

### 5.4 待复核题目

```sql
SELECT s.student_name, COUNT(*) AS pending
FROM answers a JOIN submissions s ON s.id = a.submission_id
WHERE a.needs_review = 1 AND a.reviewed = 0
GROUP BY s.student_name ORDER BY pending DESC;
```

### 5.5 某次提交的逐题结果

```sql
SELECT q.number, q.type, a.student_answer, q.correct_answer,
       a.score, q.score AS full_score, a.confidence,
       a.needs_review, a.reviewed
FROM answers a JOIN questions q ON q.id = a.question_id
WHERE a.submission_id = '把提交ID贴这里'
ORDER BY q.number;
```

### 5.6 得分率（按试卷）

```sql
SELECT e.name,
       COUNT(s.id) AS papers,
       ROUND(AVG(s.score), 1) AS avg_score,
       ROUND(AVG(100.0 * s.score / NULLIF((SELECT SUM(score) FROM questions WHERE exam_id = e.id), 0)), 1) AS avg_rate
FROM exams e LEFT JOIN submissions s ON s.exam_id = e.id
GROUP BY e.id, e.name ORDER BY papers DESC;
```

### 5.7 修改试卷名称

```sql
UPDATE exams SET name = '高一英语期中卷（修订）' WHERE id = 'exam_xxx';
```

---

## 6. 常见修改操作

### 6.1 删除一套试卷及其题目、批改记录

外键是 `ON DELETE CASCADE`，删试卷会连带删除题目、提交、答案：

```sql
DELETE FROM exams WHERE id = 'exam_xxx';
```

执行前先确认范围：

```sql
SELECT id, name FROM exams;
SELECT COUNT(*) FROM submissions WHERE exam_id = 'exam_xxx';
```

### 6.2 清空测试数据（保留配置）

```sql
TRUNCATE answers, submissions, questions, exams CASCADE;
```

`settings` 保留。注意：应用每次启动都会检查 `exams` 是否为空，为空就写入演示试卷「英语标准答题卡 · 演示试卷」，所以清空后**不要重启应用**，否则演示数据会回来；需要时再手动删掉那条演示试卷即可。

### 6.3 全部重置

```bash
docker compose down -v          # 删除容器 + pg-data + grading-data（上传图片一起没）
docker compose up -d --build
```

或者只重置数据库、保留上传文件：

```bash
docker compose exec db psql -U grading -d grading -c "DROP SCHEMA public CASCADE; CREATE SCHEMA public;"
docker compose restart english-grading
```

重启后 `init_db()` 会重新建表并写入演示试卷；答题卡模板由 `data/sheets/.seeded` 标记控制，删掉该标记与 `data/sheets` 下的模板目录后会重新写入「英语标准答题卡（演示）」。

---

## 7. 备份与恢复

### 7.1 备份整个库（推荐 plain SQL，方便查看）

```bash
cd /home/superj/code/englih_tech/app

# -T        ：不分配 TTY（有 > 重定向时必须加）
# pg_dump   ：导出工具，不是 psql
# -U grading：用哪个用户连
# grading   ：要导出的数据库名（最后这个位置参数）
# > xxx.sql ：由宿主机 shell 写入当前目录，不在容器里
docker compose exec -T db pg_dump -U grading grading > backup_$(date +%F).sql
```

只备份结构（加 `-s`，不带数据）：

```bash
docker compose exec -T db pg_dump -U grading -s grading > schema.sql
```

只备份某张表（`-t` 后接表名）：

```bash
docker compose exec -T db pg_dump -U grading -t exams grading > exams.sql
```

### 7.2 恢复

```bash
# < 由宿主机 shell 读取本地文件，再通过管道送进容器里的 psql
# 注意 psql 需要 -d 指定库名，pg_dump 不需要
docker compose exec -T db psql -U grading -d grading < backup_2026-12-15.sql
```

恢复到已有数据的库会冲突，先清空再导入（见 6.7）。

### 7.3 恢复后检查

```bash
docker compose exec db psql -U grading -d grading -c "\dt"
docker compose exec db psql -U grading -d grading -c "SELECT COUNT(*) FROM exams;"
```

### 7.4 简单定时备份（可选）

```bash
crontab -e
# 每天 2 点备份，保留到 /home/superj/db-backup
0 2 * * * cd /home/superj/code/englih_tech/app && docker compose exec -T db pg_dump -U grading grading > /home/superj/db-backup/grading_$(date +\%F).sql
```

记得定期清理旧文件，数据库文件本身不要直接拷贝。

---

## 8. 改表结构（当前没有迁移工具）

`init_db()` 建表全部是 `CREATE TABLE IF NOT EXISTS`，**已存在的表不会被修改**。所以：

- 改 `backend/database.py` 里的建表语句，对已有库无效。
- 开发期最省事：`docker compose down -v` 重建（数据清空）。
- 有数据后必须手写 `ALTER TABLE`。

常用写法：

```sql
-- 加列（带默认值，避免历史行 NULL）
ALTER TABLE submissions ADD COLUMN IF NOT EXISTS class_name TEXT NOT NULL DEFAULT '';

-- 改类型
ALTER TABLE submissions ALTER COLUMN score TYPE DOUBLE PRECISION;

-- 加索引
CREATE INDEX IF NOT EXISTS idx_submissions_class ON submissions(class_name);

-- 删列（谨慎，不可恢复）
ALTER TABLE submissions DROP COLUMN IF EXISTS class_name;
```

查实际结构（以数据库为准，不要凭代码猜）：

```sql
\d submissions
SELECT column_name, data_type, is_nullable, column_default
FROM information_schema.columns
WHERE table_name = 'submissions' ORDER BY ordinal_position;
```

改完结构后，把对应的 `ALTER` 语句追加到 `backend/database.py` 的迁移位置或单独记录，否则换环境部署会缺列。

---

## 9. 危险操作清单

| 操作 | 影响 | 建议 |
|---|---|---|
| `TRUNCATE ... CASCADE` | 整表数据清空 | 先 `SELECT COUNT(*)` 确认 |
| `DELETE FROM exams` | 连带题目、提交、答案（CASCADE） | 先查 `submissions` 数量 |
| `DROP SCHEMA public CASCADE` | 库内全部对象 | 仅开发环境 |
| `docker compose down -v` | 删数据库 + 上传图片卷 | 确认没有要留的学生数据 |
| 手动删 `/var/lib/docker` | Docker 元数据错乱 | 永远用 `docker system prune` |
| 直接拷贝 `pg-data` 目录 | 运行中拷贝可能损坏 | 一律用 `pg_dump` |

操作前先做一次备份，成本不到一秒。

---

## 10. 故障排查

| 现象 | 原因 | 处理 |
|---|---|---|
| `service "db" is not running` | 容器没起 | `docker compose ps`、`docker compose up -d db` |
| `psql: error: connection ... No such file` | 容器内 PostgreSQL 未就绪 | `docker compose logs db` |
| `password authentication failed` | `.env` 密码与卷内已初始化的密码不一致 | 改回原密码，或 `down -v` 重建 |
| 应用日志 `psycopg.OperationalError` | 数据库重启后旧连接失效 | 连接池已开启 `check_connection`，重启应用即可 |
| 建表语句改了但没生效 | `CREATE TABLE IF NOT EXISTS` 跳过 | 用 `ALTER TABLE` 或重建卷 |
| 时间显示差 8 小时 | 库里存 UTC | 查询用 `created_at::timestamptz AT TIME ZONE 'Asia/Shanghai'` |
| 磁盘被日志/数据占满 | 容器日志不轮转 | 参考 README 配置 `logging` 的 `max-size` |

查看数据库日志：

```bash
docker compose logs --tail=50 db
```

---

## 11. 命令速查

所有命令都可以套这个模板理解：

```
docker compose exec [选项] <服务名> <容器里的程序> [程序自己的参数]
                    -T        db        psql/pg_dump      -U/-d/-c/...
```

```bash
# 进入数据库（交互模式）
docker compose exec db psql -U grading -d grading

# 一条命令看表（-c 跑完即退出）
docker compose exec db psql -U grading -d grading -c "\dt"

# 一条命令看行数
docker compose exec db psql -U grading -d grading -c "SELECT COUNT(*) FROM submissions;"

# 执行宿主机的 SQL 文件（用重定向，文件不要在容器里找）
docker compose exec -T db psql -U grading -d grading < init.sql

# 备份 / 恢复
docker compose exec -T db pg_dump -U grading grading > backup.sql
docker compose exec -T db psql -U grading -d grading < backup.sql

# 库大小
docker compose exec db psql -U grading -d grading -c "SELECT pg_size_pretty(pg_database_size('grading'));"

# 当前连接数
docker compose exec db psql -U grading -d grading -c "SELECT count(*) FROM pg_stat_activity;"
```

---

## 12. 开发阶段建议

1. 改表结构前先 `pg_dump`，改完把 `ALTER` 记录下来。
2. 联调阶段用 `TRUNCATE` 清业务表，配置保留，省去反复初始化。
3. 每次准备演示或交付前执行一次完整备份，并存到项目目录外。
4. 图形客户端只在临时排查时用，排查完移除 `ports` 映射。
5. 不要把 `backup*.sql` 提交到版本库（里面可能含模型密钥等配置）。
