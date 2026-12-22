# Text-to-SQL 后端

FastAPI + SQLAlchemy(SQLite) 实现的 Text-to-SQL 后端，严格实现 `../API_CONTRACT.md` v1 + 增补 v1.1。

## 启动

```bash
cd backend
../.venv/bin/pip install -r requirements.txt          # 已装可跳过
JWT_SECRET="换成你的随机串" ../.venv/bin/python -m uvicorn app.main:app --host 0.0.0.0 --port 8000
```

- 接口前缀 `/api`；健康检查 `GET /api/health`；调试文档 `GET /api/docs`。
- 生产（容器）：`docker build -t ttsql-backend backend && docker run -e JWT_SECRET=xxx -v ttsql-data:/data -p 8000:8000 ttsql-backend`

## 环境变量

| 变量 | 默认 | 说明 |
| --- | --- | --- |
| `JWT_SECRET` | 未设置则随机生成并打 WARNING | HS256 签名密钥，生产必须显式配置 |
| `DB_PATH` | `data/app.db` | 应用元数据库（容器内 `/data/app.db`） |
| `MAX_ROWS` | `1000` | `/api/sql/execute` 自动 LIMIT 上限 |
| `QUERY_TIMEOUT` | `30` | 秒：驱动 read_timeout / `statement_timeout` / `MAX_EXECUTION_TIME` |
| `CONNECT_TIMEOUT` | `10` | 秒：TCP 连接超时（独立可调，连不通时不干等） |
| `LLM_TIMEOUT` | `60` | 秒：`/api/chat/generate` 调模型超时 |
| `JWT_EXPIRE_HOURS` | `12` | token 有效期 |

## 结构

```
backend/
├── app/
│   ├── main.py            # 应用装配：CORS、/api/health、422→400、全局异常兜底
│   ├── config.py          # pydantic-settings；JWT_SECRET 缺省随机 + WARNING
│   ├── db.py              # SQLite + SQLAlchemy engine / SessionLocal
│   ├── models.py          # ORM：User/Datasource/ModelConfig/SchemaTable/QueryHistory/TokenUsage/QueryAudit/Setting
│   ├── schemas.py         # Pydantic 出入参（字段名对齐契约）
│   ├── security.py        # bcrypt 哈希 + JWT(HS256, 12h)
│   ├── deps.py            # Bearer 鉴权、admin 校验、用户级 KV
│   ├── guard.py           # sqlglot 只读护栏 + LIMIT + 标识符白名单
│   ├── connectors.py      # pymysql(MySQL/Doris) / psycopg2(PG)，同步驱动
│   ├── llm.py             # httpx 调 OpenAI 兼容接口
│   └── routers/           # auth users datasources meta schema models_config settings_router chat execute history usage
├── fake_llm.py            # 假 OpenAI 兼容服务（冒烟测试用）
├── selfcheck.py           # 元数据/执行 SQL 自检（假驱动 + sqlglot 解析）
├── smoke_test.sh          # 端到端契约冒烟测试（140 项）
├── requirements.txt
└── Dockerfile
```

## 自检

```bash
cd backend
../.venv/bin/python selfcheck.py     # 元数据 SQL 语法 + 参数绑定校验（不连真库）
bash smoke_test.sh                   # 起随机端口 uvicorn + 假 LLM，curl 跑全契约
```

`smoke_test.sh` 每次都用全新临时 SQLite 文件与随机端口，可反复执行；退出码非 0 表示有用例失败。

## 安全要点

- 密码 bcrypt；JWT HS256，secret 从 `JWT_SECRET` 读，缺省随机并告警，12h 过期。
- 业务库密码 / LLM api_key 只写不读：任何响应体都不含 `password` / `api_key`，模型只回显 `has_key`。
- 所有业务资源按 `owner_id` 隔离；模型共享 = 本人 + 他人 `shared=true`；他人共享模型改删 → 403。
- 元数据 `db` / `table` 走 `[A-Za-z0-9_$\u4e00-\u9fa5]` 白名单，information_schema 一律参数绑定，标识符再按方言加引号。
- `/api/sql/execute` 护栏：sqlglot 按方言解析、拒绝多语句、仅 SELECT/WITH/集合查询、拒绝 INTO OUTFILE·用户变量·危险函数、自动 LIMIT、双层超时（会话变量 + 驱动 read_timeout）、全部写 `query_audit` 审计表。
