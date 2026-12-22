<div align="center">

# 🧠 Text-to-SQL 智能问数平台

**用自然语言直接问业务数据库** · 生成 SQL、只读校验、一键执行

[![React](https://img.shields.io/badge/React-18-61dafb?logo=react&logoColor=white)](https://react.dev)
[![Vite](https://img.shields.io/badge/Vite-5-646CFF?logo=vite&logoColor=white)](https://vitejs.dev)
[![Tailwind](https://img.shields.io/badge/Tailwind-3-06B6D4?logo=tailwindcss&logoColor=white)](https://tailwindcss.com)
[![FastAPI](https://img.shields.io/badge/FastAPI-009688?logo=fastapi&logoColor=white)](https://fastapi.tiangolo.com)
[![Python](https://img.shields.io/badge/Python-3.12-3776AB?logo=python&logoColor=white)](https://www.python.org)
[![SQLite](https://img.shields.io/badge/SQLite-003B57?logo=sqlite&logoColor=white)](https://www.sqlite.org)
[![sqlglot](https://img.shields.io/badge/sqlglot-AST%20Guard-8b5cf6)](https://github.com/tobymao/sqlglot)
[![License](https://img.shields.io/badge/License-MIT-yellow)](LICENSE)

[功能特性](#-功能特性) · [架构设计](#-架构设计) · [安全设计](#-安全设计) · [快速开始](#-快速开始) · [项目结构](#-项目结构)

</div>

---

> **一句话介绍**：上传或接入业务库表结构，用中文自然语言提问，大模型生成 SQL → 服务端 sqlglot AST 只读护栏审核 → 一键对 MySQL / Doris / PostgreSQL 执行并查看结果。适合作为企业内部「人人可用的问数入口」。

> [!IMPORTANT]
> 🔐 **安全第一 · 结构账号只看得见表，读不到数据**
> 平台采用**双账号最小权限**设计：用于拉取表结构的「元数据账号」**只有表结构可见权限，没有 SELECT 权限，读不到任何一行业务数据**；真正执行查询时使用独立的**只读查询账号**（仅 SELECT），并叠加服务端 sqlglot AST 只读护栏。**即使结构账号凭据泄漏，也拿不到一条业务数据。**

## ✨ 功能特性

| 模块 | 能力 |
|---|---|
| 🗣️ **自然语言问数** | 对话式提问，生成中可随时中断；自动召回当前用户已接入的表结构作为上下文，支持多轮对话（携带最近 6 轮历史）与历史会话管理 |
| 🗄️ **多数据源** | 统一管理 MySQL / Doris / PostgreSQL 数据源，支持连接测试、启停、批量查看库表 |
| 📐 **Schema 管理** | 上传 DDL 自动解析、从业务库自动拉取表结构；**多选批量接入**热表，按「数据库类型 → 业务库」两级分组，支持搜索、在线编辑字段与备注 |
| 🔎 **Schema 智能召回（Schema Linking）** | 表多时按用户问题只把最相关的 top-K 张表送入模型：BM25 词法打分（表名 ×3 / 字段 ×1 / 注释 ×0.5）+ 中英文同义词扩展 + 表名/字段名精确命中加权 + 多轮追问保留上下文（上一轮 SQL 用到的表直接加权）；SQL 预览区展示本次召回的表，可配置开关、数量、阈值与自定义同义词表 |
| 🛡️ **只读 SQL 护栏** | 基于 sqlglot AST 的方言感知校验：只放行只读查询，拦截多语句 / DML / DDL / 危险函数，并强制行数上限与查询超时 |
| 🔐 **结构账号不读数** | 元数据账号仅需目录/表结构可见权限（如 PostgreSQL 只授 `CONNECT` 直查 `pg_catalog`、MySQL 仅 `SHOW VIEW` 读 `information_schema`），**无法 SELECT 业务数据**；执行查询走独立只读账号，数据与元数据两条链路彻底分离 |
| 🤖 **模型配置后台** | 兼容 OpenAI 协议的模型接入，内置主流厂商预设；支持测试连接、多模型切换、Token 用量统计 |
| 🧩 **提示词工程** | 自定义系统提示词模板，服务端持久化（刷新 / 重新打开不丢失），支持一键恢复默认 |
| 📚 **提示词工程库** | 用户可把模板发布到全员共享的提示词库：支持搜索、仅看我的、**一键应用**（立即生效且不改原文）；共享模板所有登录用户可见，私有模板仅自己可见，创建者 / 管理员可编辑删除 |
| 📊 **执行与审计** | 右侧面板展示生成 SQL，可切换数据源与库执行；每次查询留存审计记录（耗时、行数、成败） |
| 👥 **用户与权限** | 注册 / 登录（bcrypt + JWT），首个注册用户自动成为 admin；业务资源按 owner 隔离，仅 admin 可管理用户 |
| 🎨 **现代化界面** | React 18 + Tailwind CSS 深色主题，左侧 Schema 栏支持拖拽调宽，交互细节完整 |

## 🏗️ 架构设计

```mermaid
flowchart LR
    U[浏览器<br/>React 18 + Vite] -->|"/api 反向代理"| B[FastAPI 后端]
    B -->|"OpenAI 兼容协议"| L[大模型服务]
    B --> M[(SQLite<br/>元数据库)]

    subgraph DB["业务数据库 · MySQL / Doris / PostgreSQL"]
        direction TB
        C[(系统目录<br/>只有表结构元数据)]
        T[(业务数据表)]
    end

    B -->|"① 结构账号 · 仅元数据权限"| C
    C -.->|"无 SELECT 权限 · 读不到数据"| T
    B -->|"② 执行查询"| G{"sqlglot<br/>只读 AST 护栏"}
    G -->|"只读查询账号 · 仅放行 SELECT"| T
```

**请求链路（生成 → 执行）：**

1. 前端把用户问题 + 当前用户已接入的 Schema 摘要发到 `/api/chat`
2. 后端拼装系统提示词（可自定义模板），调用 OpenAI 兼容接口生成 SQL
3. 返回前端展示；用户点击执行后，`/api/sql/execute` 先过 sqlglot 护栏再连业务库
4. 服务端强制追加 / 收紧 `LIMIT`、限制查询超时，执行结果与审计落库

> 元数据库（SQLite）只存用户、数据源配置、Schema、会话、审计等控制面数据；业务数据始终留在你自己的业务库中，查询结果不落库。

## 🛡️ 安全设计

- **🔐 双账号最小权限：元数据与数据访问彻底分离（核心设计）**
  - **结构账号只能看表结构，不能读数**：拉取库表清单、DDL、字段信息时使用「元数据账号」，它只有目录可见权限，**没有 SELECT 权限**，读不到任何一行业务数据；凭据即使泄漏也不泄露数据。
  - **查询账号只读**：真正执行 SQL 时使用独立的「只读查询账号」（仅 SELECT 权限），用于右侧面板的查询执行。
  - 两个账号可分别建为不同数据源：**结构账号 → 从数据库拉取表结构；只读查询账号 → 执行查询**。若误用结构账号去执行查询，业务库会返回权限错误——这是预期行为，说明最小权限生效了。

| 数据源 | 结构账号所需最小权限 | 能否读业务数据 | 查询账号 |
|---|---|---|---|
| **PostgreSQL** | 仅 `GRANT CONNECT`（+ 必要时 `USAGE`）；后端直查 `pg_catalog` 系统目录读取表结构 | ❌ 不能，无 SELECT 权限 | 独立只读账号（仅 SELECT） |
| **MySQL** | 仅 `GRANT SHOW VIEW ON db.*`；读 `information_schema` 获取表结构 | ❌ 不能，无 SELECT 权限 | 独立只读账号（仅 SELECT） |
| **Doris** | 仅 `GRANT SHOW_VIEW`；不同版本可用 `DESC` / `SHOW CREATE TABLE` 验证 | ❌ 不能，无 SELECT 权限 | 独立只读账号（仅 SELECT） |

- **只读护栏（`backend/app/guard.py`）**：sqlglot 按方言解析，仅允许 `SELECT / WITH / UNION / VALUES` 作为根语句；拒绝多语句、DML、DDL，以及 `INTO OUTFILE` 等危险构造与函数白名单之外的调用；解析失败直接拒绝。
- **结果边界**：无论 SQL 是否自带 `LIMIT`，服务端强制收口到 `MAX_ROWS`；业务库查询受 `QUERY_TIMEOUT` 约束，避免慢查询拖垮库。
- **凭据保护**：用户密码 bcrypt 哈希存储；数据源密码、模型 API Key 在接口层不回传明文。
- **身份与隔离**：JWT（HS256，默认 12 小时过期）；Schema、数据源、会话、配置均按 owner 隔离；仅 admin 可管理用户。
- **审计留痕**：SQL 执行记录写入 `query_audit`，便于追溯。

## 🧱 技术栈

| 层 | 技术选型 |
|---|---|
| **前端** | React 18 · Vite 5 · Tailwind CSS 3 · Radix UI · Axios · Sonner · Lucide Icons |
| **后端** | Python 3.12 · FastAPI · SQLAlchemy · SQLite · Pydantic · PyJWT · bcrypt |
| **SQL 引擎** | sqlglot（方言感知 AST 校验与改写）· httpx（OpenAI 兼容协议） |
| **数据库驱动** | PyMySQL（MySQL / Doris）· psycopg2-binary（PostgreSQL） |
| **部署** | Docker Compose · Nginx（静态资源 + 反向代理）· systemd（裸机方案） |

## 🚀 快速开始

### 方式一：本地开发

```bash
# 1) 后端（端口 8000）
cd backend
python3 -m venv ../.venv && ../.venv/bin/pip install -r requirements.txt
JWT_SECRET="$(openssl rand -hex 32)" ../.venv/bin/python -m uvicorn app.main:app --port 8000

# 2) 前端（端口 8080，vite 已配置 /api → 127.0.0.1:8000 代理）
cd ../nocode
npm install
npm run dev
```

打开 `http://localhost:8080` 即可。

### 方式二：Docker Compose

```bash
cp .env.example .env
# 必改：JWT_SECRET（openssl rand -hex 32）
# 按需调节：MAX_ROWS / QUERY_TIMEOUT / LLM_TIMEOUT / FRONTEND_PORT
docker compose up -d --build
```

- `frontend`：Node 构建 → Nginx 托管静态资源，并把 `/api/` 反代到 `backend:8000`（放宽超时以适配 LLM 生成）
- `backend`：python:3.12-slim + uvicorn:8000，SQLite 元数据库落命名卷 `t2sql-data`（容器内 `/data/app.db`）
- 对外只暴露前端端口（默认 8080），后端仅在内网可达

### 首次使用

1. 打开 `http://localhost:8080`（或你的服务器地址），**第一个注册的用户自动成为 admin**
2. 「数据源管理」新建数据源（填业务库连接，建议只读账号）→ 测试连接
3. 「Schema」上传 DDL，或「从数据库拉取」多选表结构接入
4. 「模型配置后台」添加 OpenAI 兼容模型（endpoint + api_key + 模型名），可先「测试连接」
5. 回到对话页开始提问；右侧执行条选择数据源与库，一键执行只读查询

## 🧪 测试

```bash
# 接口契约冒烟：141 项断言，覆盖认证 / Schema / 数据源 / 会话 / 执行 / 护栏全链路
bash backend/smoke_test.sh

# 元数据自检：MySQL / Doris / PostgreSQL 三方言系统目录查询
.venv/bin/python backend/selfcheck.py

# Schema 召回评测：内置 14 张演示表 / 12 个问题（也支持 --db 指向真实元数据库）
# 当前基线：Recall@3/5/8 = 100%，MRR = 1.0，平均 Schema 字符数压缩 64%（top_k=8）
.venv/bin/python backend/eval_recall.py

# Schema 召回单元测试（18 项：分词 / 同义词 / BM25 / 精确命中 / 多轮追问 / 兜底）
cd backend && ../.venv/bin/python -m unittest discover -s tests -v && cd ..

# 端到端冒烟（默认打本地 vite；可用 T2SQL_BASE 指向其他环境）
bash e2e_check.sh
```

## 📁 项目结构

```text
text_to_sql/
├── backend/                  # FastAPI 后端
│   ├── app/
│   │   ├── main.py           # 应用入口与路由挂载
│   │   ├── config.py         # 环境变量配置
│   │   ├── guard.py          # sqlglot 只读 AST 护栏
│   │   ├── connectors.py     # MySQL / Doris / PostgreSQL 连接与元数据读取
│   │   ├── llm.py            # OpenAI 兼容模型调用
│   │   ├── models.py         # SQLAlchemy 元数据模型
│   │   ├── routers/          # auth / schema / datasources / chat / execute / history / usage / meta ...
│   │   └── ...
│   ├── smoke_test.sh         # 141 项接口契约冒烟
│   └── selfcheck.py          # 三方言元数据 SQL 自检
├── nocode/                   # React 前端
│   ├── src/
│   │   ├── pages/            # 主页面（登录拦截 / 标签页 / 布局）
│   │   ├── components/       # schema / chat / datasource / model / preview / admin ...
│   │   ├── hooks/            # useTextToSql / useSchema / useDatasources ...
│   │   └── services/         # API 封装与 DDL 解析
│   ├── nginx.conf
│   └── Dockerfile
├── deploy/                   # 部署辅助脚本
├── docker-compose.yml
├── e2e_check.sh
└── .env.example
```

## 📄 License

本项目基于 [MIT License](LICENSE) 开源。

<div align="center">

**如果这个项目对你有帮助，欢迎点个 ⭐ Star！**

</div>
