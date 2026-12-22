# Text-to-SQL 前后端 API 契约（v1，唯一权威依据）

## 总体
- 后端：FastAPI，端口 8000，所有接口前缀 `/api`，返回 JSON。
- 认证：除 `/api/health`、`/api/auth/register`、`/api/auth/login` 外全部要求
  `Authorization: Bearer <JWT>`。JWT 过期/无效 → 401 `{"detail": "未登录或登录已过期"}`。
- 错误：统一 `{"detail": "中文错误信息"}`（FastAPI 默认形态），前端直接展示 detail。
- 业务错误码：400 参数错 / 401 未登录 / 403 无权限 / 404 不存在 / 409 冲突。
- 首个注册用户 role=admin，其余 user；admin 可管理用户。
- 应用元数据库：SQLite（SQLAlchemy，文件 `data/app.db`）。业务库密码存库但**任何接口不回传明文**。

## 数据模型（字段名即 JSON 字段名，全部 snake_case）
- User: id, username, role("admin"|"user"), created_at, last_login_at
- Datasource: id, name, db_type("mysql"|"doris"|"postgresql"), env, host, port,
  default_database, db_user, status("active"|"disabled"|"error"), last_test_at, created_at
  （密码仅写入：入参字段名 `password`；响应永不含密码）
- ModelConfig: id, name, provider, endpoint, remote_name, temperature,
  shared(bool), owner(string 用户名), has_key(bool), created_at（api_key 仅写入，不回传）
- SchemaTable: id, db_type, db, name, desc, fields(string[]), source("ddl"|"remote"),
  datasource_id(nullable), raw_ddl(nullable), updated_at
- QueryHistory: id, question, sql, tokens, model_name, shared(bool), owner, created_at
- TokenUsage 汇总: GET /api/usage/tokens → [{model_name, calls, total_tokens}]

## 接口清单

### 健康
- GET /api/health → {"ok": true, "version": "1.0"}

### 认证 /api/auth
- POST /api/auth/register {username, password} → {token, user}
  - 密码 <6 位 → 400；重名 → 409 "该用户名已被注册，请直接登录"
- POST /api/auth/login {username, password} → {token, user}；失败 401 "用户不存在或密码错误"
- GET /api/auth/me → {user}
- 用户管理（仅 admin）：
  - GET /api/users → [{id, username, role, created_at, last_login_at}]
  - DELETE /api/users/{id}（不能删自己）

### 数据源 /api/datasources
- GET /api/datasources → [Datasource]（本人创建的）
- POST /api/datasources {name, db_type, env, host, port, default_database, db_user, password}
  → Datasource；重名 409
- PUT /api/datasources/{id} 同上；`password` 缺省或空串 = 不修改原密码
- DELETE /api/datasources/{id}
- POST /api/datasources/{id}/toggle → 在 active/disabled 间切换 → Datasource
- POST /api/datasources/{id}/test → {ok, msg}（真实连接并执行 SELECT 1；更新 status/last_test_at）

### 元数据（挂在数据源下，兼容前端 metaApiClient 现有约定）
- GET /api/datasources/{id}/meta/databases → ["bi", "ads_dw", ...]
- GET /api/datasources/{id}/meta/tables?db=xx&q=xx → [{name, desc}]（q 为表名/备注模糊过滤）
- GET /api/datasources/{id}/meta/ddl?db=xx&table=xx → {desc, fields, ddlText}
  - fields: 每列一条字符串，形如 `user_id BIGINT COMMENT '用户ID'`（MySQL/Doris）；
    PG 用 `col type` 且把列注释拼成 `-- 注释` 或直接 COMMENT 字样，前端只做展示。
  - ddlText: 完整 CREATE TABLE 语句（MySQL/Doris 用 SHOW CREATE TABLE；PG 本地重建）。
  - 非法 db/table 名必须拒绝（防注入，仅允许 [A-Za-z0-9_$\u4e00-\u9fa5] 与中文）。

### Schema 表注册（替代前端 localStorage）/api/schema/tables
- GET /api/schema/tables → [SchemaTable]（本人）
- POST /api/schema/tables/bulk {tables: [{db_type, db, name, desc, fields, source, datasource_id?, raw_ddl?}]}
  → 按 (db, name) upsert 本人记录 → [SchemaTable]
- PUT /api/schema/tables/{id} {desc?, fields?, name?, db?} → SchemaTable
- DELETE /api/schema/tables/{id}
- DELETE /api/schema/tables?source=ddl （清空本地 DDL 表；source 缺省清全部本人记录）

### 模型后台 /api/models
- GET /api/models → [ModelConfig]（本人的 + 他人 shared=true 的）
- POST /api/models {name, provider, endpoint, remote_name, api_key?, temperature?, shared?} → ModelConfig
- PUT /api/models/{id} 同上；`api_key` 缺省 = 不改 key；shared 可单独改
  （仅 owner 可改/删/共享；他人共享模型操作 → 403）
- DELETE /api/models/{id}（仅 owner）
- POST /api/models/{id}/test → {ok, msg}（服务端真实调用 LLM：messages=[{role:"user","content":"hi"}], max_tokens=5）

### 提示词 /api/settings/prompt
- GET /api/settings/prompt → {template}（无则返回 null，前端用内置默认）
- PUT /api/settings/prompt {template} → {template}
- DELETE /api/settings/prompt（恢复默认，即删除记录）

### SQL 生成 /api/chat
- POST /api/chat/generate
  入参 {model_id, question, history: [{role, content}]（最近 ≤6 条）, table_ids?: number[]}
  行为：
  1. 取本人 SchemaTable（table_ids 给出则只取这些）渲染 schema 文本；
  2. 提示词：用户自定义 template（含 {schema} {question} 占位符），无则内置默认模板；
  3. messages = [system, ...history(仅 user/assistant), user(question)]，temperature 取模型配置（默认 0.2）；
  4. httpx 调 OpenAI 兼容 endpoint（Authorization: Bearer <服务端存的 key>），超时 60s；
  5. 提取 SQL（剥 ``` 围栏），记录 TokenUsage，写入 QueryHistory（shared 取用户当前共享偏好）。
  成功 → {sql, tokens, source:"remote", model_name}
  失败 → 200 + {sql: "-- 错误说明注释", tokens: 0, source:"error", error: "中文原因", model_name}
  （保持与前端现有约定一致：失败也返回 200，靠 source 区分）

### SQL 执行 /api/sql
- POST /api/sql/execute {datasource_id, db?, sql}
  安全护栏（全部服务端强制）：
  - sqlglot 解析（按数据源方言），仅允许**单条** SELECT/WITH/UNION 查询；其余（DML/DDL/多语句/
     INTO OUTFILE/用户变量/危险函数）一律 400；
  - 自动追加 LIMIT（上限 env MAX_ROWS 默认 1000，已带 LIMIT 取 min）；
  - 超时：MySQL/Doris `SET SESSION MAX_EXECUTION_TIME`/`query_timeout`，PG `SET statement_timeout`，
    连接级 read_timeout 兜底（默认 30s，env QUERY_TIMEOUT）；
  - 全部执行写审计日志（表 QueryAudit: id, owner, datasource, db, sql, elapsed_ms, rows, ok, error, created_at）。
  成功 → {columns: [str], rows: [[...]], row_count, elapsed_ms, limited: bool}
  失败 → 200 + {error: "中文原因"}（SQL 报错不是 HTTP 错误）

### 查询历史 /api/history
- GET /api/history?scope=personal|shared → [{id, question, sql, tokens, model_name, shared, owner, created_at}]
  （personal=本人；shared=所有 shared=true 的，最新 200 条倒序）
- DELETE /api/history（清本人全部）
- PUT /api/history/shared {shared: bool} → {shared}（用户全局共享偏好，存 settings）

### Token 统计 /api/usage
- GET /api/usage/tokens → [{model_name, calls, total_tokens}]（本人聚合）

## 前端接线约定（前端改造时严格遵守）
- 所有请求走统一 axios 实例（`src/services/api.js`），baseURL `/api`，
  自动附带 Bearer token；401 时清登录态回登录页。
- 数据源的 `metaApi` 字段不再由用户填写：前端在调用 metaApiClient 时
  直接传 `/api/datasources/${id}/meta`（同域相对路径，nginx 反代到后端）。
- LLM 调用从浏览器直连改为 POST /api/chat/generate；模型表单不再把 api_key 存本地，
  提交后服务端保存，回显只显示 has_key。
- 登录 token 存 localStorage key `sql_assistant_token`；当前用户对象 key 不变
  `sql_assistant_current_user`。
- 开发环境 vite proxy：`/api` → `http://127.0.0.1:8000`。

## 部署
- backend/Dockerfile：python:3.12-slim，uvicorn 启动，数据卷 /data
- frontend 构建：node 构建产物 + nginx，nginx 反代 /api → backend:8000
- docker-compose.yml：backend + frontend(nginx) 两个服务，backend 挂 volume，
  环境变量：JWT_SECRET, DB_PATH=/data/app.db, MAX_ROWS, QUERY_TIMEOUT, LLM_TIMEOUT
