"""SQL 生成：调 OpenAI 兼容接口。失败也返回 200 + source:"error"。"""
import logging
import re

import anyio
from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from ..config import settings
from ..db import get_db
from ..deps import get_current_user, get_prompt_template, get_shared_pref
from ..llm import LLMError, chat_completion
from ..models import ModelConfig, QueryHistory, SchemaTable, TokenUsage, User
from ..prompts import DEFAULT_TEMPLATE
from ..schema_recall import recall_tables
from ..schemas import GenerateIn, GenerateOut

router = APIRouter(prefix="/api/chat", tags=["chat"])
logger = logging.getLogger("app.chat")

FENCE_RE = re.compile(r"```(?:sql)?\s*\n?(.*?)```", re.IGNORECASE | re.DOTALL)
MAX_HISTORY = 6


def _render_schema(tables: list[SchemaTable]) -> str:
    if not tables:
        return "（当前用户未注册任何表结构，请提示用户先在 Schema 面板添加表）"
    parts: list[str] = []
    for t in tables:
        head = f"表 {t.db + '.' if t.db else ''}{t.name}"
        if t.desc:
            head += f"（{t.desc}）"
        lines = [head]
        for f in (t.fields or [])[:120]:
            lines.append(f"  - {f}")
        parts.append("\n".join(lines))
    return "\n".join(parts)


def _extract_sql(text: str) -> str:
    s = (text or "").strip()
    m = FENCE_RE.search(s)
    if m:
        s = m.group(1).strip()
    s = s.replace("\r\n", "\n").strip()
    while s.endswith(";"):
        s = s[:-1].rstrip()
    # 去掉模型可能带的行前缀
    lines = []
    for line in s.split("\n"):
        stripped = line.strip()
        if not stripped and not lines:
            continue
        if not lines and stripped.lower().startswith(("sql:", "答案：", "答案:")):
            continue
        lines.append(line)
    return "\n".join(lines).strip()


def _error(msg: str, model_name: str) -> GenerateOut:
    return GenerateOut(
        sql=f"-- {msg}",
        tokens=0,
        source="error",
        error=msg,
        model_name=model_name,
    )


@router.post("/generate", response_model=GenerateOut)
async def generate(
    payload: GenerateIn,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    question = (payload.question or "").strip()
    if not question:
        return _error("问题不能为空，请输入你要查询的内容", "")

    model = db.get(ModelConfig, payload.model_id)
    model_name = ""
    if model is None or (model.owner_id != user.id and not model.shared):
        return _error("所选模型不存在或无访问权限，请重新选择模型", "")
    model_name = model.remote_name or model.name or ""

    query = db.query(SchemaTable).filter(SchemaTable.owner_id == user.id)
    if payload.table_ids is not None:  # 契约增补 A4：省略=全部（ddl+remote），给出则按 id 过滤（仍限本人）
        ids = [int(i) for i in payload.table_ids if isinstance(i, (int, str)) and str(i).strip()]
        query = query.filter(SchemaTable.id.in_(ids or [-1]))
    tables = query.order_by(SchemaTable.db.asc(), SchemaTable.name.asc()).all()

    # Schema 检索召回：表总数超过阈值时，只把与问题最相关的 top-K 张表送入提示词
    recall = recall_tables(
        question=question,
        tables=tables,
        history=payload.history,
        top_k=settings.schema_recall_top_k,
        min_score=settings.schema_recall_min_score,
        enabled=settings.schema_recall_enabled,
        synonyms_path=settings.schema_recall_synonyms_path or None,
    )
    tables = recall.tables
    logger.info(
        "Schema recall: mode=%s total=%d used=%d tables=%s",
        recall.mode, recall.total, recall.used, ",".join(recall.names[:15]),
    )

    template = get_prompt_template(db, user) or DEFAULT_TEMPLATE
    schema_text = _render_schema(tables)
    system_prompt = template.replace("{schema}", schema_text).replace("{question}", question)

    messages: list[dict] = [{"role": "system", "content": system_prompt}]
    for h in (payload.history or [])[-MAX_HISTORY:]:
        role = (h.role or "").lower()
        if role in ("user", "assistant") and (h.content or "").strip():
            messages.append({"role": role, "content": h.content})
    messages.append({"role": "user", "content": question})

    temperature = float(model.temperature if model.temperature is not None else 0.2)
    try:
        result = await anyio.to_thread.run_sync(
            lambda: chat_completion(
                endpoint=model.endpoint,
                api_key=model.api_key or "",
                remote_name=model.remote_name or "",
                messages=messages,
                temperature=temperature,
                timeout=int(settings.llm_timeout),
            )
        )
    except LLMError as e:
        return _error(str(e), model_name)
    except Exception as e:  # 兜底：生成接口绝不 500
        return _error(f"生成失败：{str(e)[:200]}", model_name)

    sql = _extract_sql(result.get("content", ""))
    if not sql:
        return _error("模型未返回有效 SQL，请换个问法或检查提示词模板", model_name)

    tokens = int(result.get("tokens") or 0)
    shared = get_shared_pref(db, user)  # 契约增补 A6：写入用户当前共享偏好快照
    db.add(
        QueryHistory(
            owner_id=user.id,
            question=question,
            sql=sql,
            tokens=tokens,
            model_name=model_name,
            shared=shared,
        )
    )
    db.add(
        TokenUsage(
            owner_id=user.id,
            model_name=model_name,
            calls=1,
            tokens=tokens,
        )
    )
    db.commit()
    return GenerateOut(
        sql=sql,
        tokens=tokens,
        source="remote",
        model_name=model_name,
        recalled_tables=recall.names,
    )
