# Text-to-SQL 助手 — 部署与运行

前端 React + Vite（`nocode/`），后端 FastAPI + SQLite（`backend/`），业务库支持 MySQL / Doris / PostgreSQL。

## 一、本地开发

```bash
# 后端（端口 8000）
cd backend
../.venv/bin/pip install -r requirements.txt
JWT_SECRET="***" ../.venv/bin/python -m uvicorn app.main:app --port 8000

# 前端（端口 8080，vite 已配置 /api → 127.0.0.1:8000 代理）
cd nocode
npm install
npm run dev
```

自测：`bash backend/smoke_test.sh`（141 项契约冒烟）、`../.venv/bin/python backend/selfcheck.py`（三方言元数据 SQL 自检）。

## 二、Docker 部署（云服务器）

```bash
cp .env.example .env
# 必改：JWT_SECRET（openssl rand -hex 32）；按需调 MAX_ROWS / QUERY_TIMEOUT / LLM_TIMEOUT / FRONTEND_PORT
docker compose up -d --build
```

- frontend：node 构建 → nginx 托管静态资源，反代 `/api/` → `backend:8000`（LLM 生成慢，超时放宽到 180s）
- backend：python:3.12-slim + uvicorn:8000，元数据库 SQLite 落 named volume `t2sql-data`（容器内 `/data/app.db`）
- 对外仅暴露前端端口（默认 8080），backend 只在内部网络

## 三、首次使用

1. 打开 `http://<服务器IP>:8080`，**第一个注册的用户自动成为 admin**
2. 「数据源管理」新建数据源（填业务库连接，建议只读账号）→ 测试连接
3. 「Schema」上传 DDL 或「从数据库拉取」接入热表
4. 「模型配置后台」添加 OpenAI 兼容模型（endpoint + api_key + 模型名），可先「测试连接」
5. 开始提问生成 SQL；右侧执行条选数据源 + 库执行只读查询

## 四、安全要点

- 密码 bcrypt 存储；数据源密码、模型 api_key 任何接口不回传明文
- SQL 执行走 sqlglot AST 只读护栏（拒绝 DML/DDL/多语句/危险函数），强制 `MAX_ROWS` 行上限，查询超时 `QUERY_TIMEOUT` 秒
- JWT HS256，默认 12 小时过期；业务资源按 owner 隔离，仅 admin 可管理用户
