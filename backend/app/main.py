"""FastAPI 应用入口。启动：uvicorn app.main:app --port 8000"""
import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from .config import settings
from .db import init_db
from .routers import (
    auth,
    chat,
    datasources,
    execute,
    history,
    meta,
    models_config,
    prompt_library,
    schema,
    settings_router,
    usage,
    users,
)

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s %(levelname)s %(name)s: %(message)s",
)
logger = logging.getLogger("app")

# 建表在导入期完成：uvicorn / TestClient / 脚本直接调用都能保证表已就绪
init_db()


@asynccontextmanager
async def lifespan(app: FastAPI):
    logger.info(
        "Text-to-SQL 后端启动：MAX_ROWS=%s QUERY_TIMEOUT=%ss LLM_TIMEOUT=%ss DB=%s",
        settings.max_rows,
        settings.query_timeout,
        settings.llm_timeout,
        settings.resolved_db_path,
    )
    yield


app = FastAPI(
    title="Text-to-SQL 后端",
    version=settings.api_version,
    docs_url="/api/docs",
    openapi_url="/api/openapi.json",
    lifespan=lifespan,
)

# 开发环境：允许任意来源（生产由 nginx 同域反代 /api）
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["GET", "POST", "PUT", "DELETE", "PATCH", "OPTIONS"],
    allow_headers=["*"],
)


@app.exception_handler(RequestValidationError)
async def on_validation_error(request: Request, exc: RequestValidationError):
    """契约要求参数错走 400 + {"detail": "中文"}。"""
    errors = exc.errors() or []
    detail = "请求参数不正确"
    if errors:
        e = errors[0]
        loc = ".".join(str(x) for x in e.get("loc", ()) if x not in ("body", "query", "path"))
        msg = str(e.get("msg") or "")
        etype = str(e.get("type") or "")
        if msg.startswith("Value error, "):
            msg = msg[len("Value error, ") :]
        elif etype == "missing":
            msg = "缺少必填参数"
        elif etype == "string_type":
            msg = "必须为字符串"
        elif etype in ("int_type", "float_type"):
            msg = "必须为数字"
        elif etype.startswith("literal_error"):
            msg = "取值不在允许范围内"
        detail = f"参数错误：{loc} {msg}".strip() if loc else f"参数错误：{msg}"
    return JSONResponse(status_code=400, content={"detail": detail})


@app.exception_handler(Exception)
async def on_unhandled(request: Request, exc: Exception):
    logger.exception("未处理异常 %s %s", request.method, request.url.path)
    return JSONResponse(status_code=500, content={"detail": "服务器内部错误，请稍后重试"})


@app.get("/api/health")
def health():
    return {"ok": True, "version": settings.api_version}


for _router in (
    auth.router,
    users.router,
    datasources.router,
    meta.router,
    schema.router,
    models_config.router,
    prompt_library.router,
    settings_router.router,
    chat.router,
    execute.router,
    history.router,
    usage.router,
):
    app.include_router(_router)
