"""SQL 执行：护栏 + 超时 + 审计。SQL 报错返回 200 + {error}，护栏违规返回 400。"""
import time
from functools import partial

import anyio
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from ..config import settings
from ..connectors import ConnError, run_query
from ..db import get_db
from ..deps import get_current_user
from ..guard import GuardError, guard_sql, validate_ident
from ..models import QueryAudit, User
from ..schemas import ExecuteIn
from .datasources import _own_datasource, conn_info_of

router = APIRouter(prefix="/api/sql", tags=["sql"])


def _audit(db: Session, user: User, ds_name: str, db_name: str, sql: str, ms: int, rows: int, ok: bool, error: str) -> None:
    try:
        db.add(
            QueryAudit(
                owner=user.username,
                datasource=ds_name,
                db=db_name,
                sql=sql,
                elapsed_ms=int(ms),
                rows=int(rows),
                ok=bool(ok),
                error=error or "",
            )
        )
        db.commit()
    except Exception:  # 审计失败不影响主流程
        db.rollback()


@router.post("/execute")
async def execute(
    payload: ExecuteIn,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    ds = _own_datasource(db, user, payload.datasource_id)
    db_name = (payload.db or ds.default_database or "") or ""
    original_sql = (payload.sql or "").strip()

    if db_name:
        try:
            validate_ident(db_name, "数据库名")
        except GuardError as e:
            _audit(db, user, ds.name, db_name, original_sql, 0, 0, False, str(e))
            raise HTTPException(status_code=400, detail=str(e))

    # ---- 硬护栏：违规 400（不触库）
    try:
        guarded_sql, limited = guard_sql(original_sql, ds.db_type, int(settings.max_rows))
    except GuardError as e:
        _audit(db, user, ds.name, db_name, original_sql, 0, 0, False, str(e))
        raise HTTPException(status_code=400, detail=str(e))

    info = conn_info_of(ds, db_name or None)
    started = time.perf_counter()
    try:
        columns, rows = await anyio.to_thread.run_sync(partial(run_query, info, guarded_sql))
    except ConnError as e:
        elapsed = int((time.perf_counter() - started) * 1000)
        _audit(db, user, ds.name, db_name, original_sql, elapsed, 0, False, str(e))
        return {"error": str(e)}
    except Exception as e:  # 兜底：执行接口绝不 500
        elapsed = int((time.perf_counter() - started) * 1000)
        msg = f"查询执行失败：{str(e)[:200]}"
        _audit(db, user, ds.name, db_name, original_sql, elapsed, 0, False, msg)
        return {"error": msg}

    elapsed = int((time.perf_counter() - started) * 1000)
    _audit(db, user, ds.name, db_name, original_sql, elapsed, len(rows), True, "")
    return {
        "columns": columns,
        "rows": rows,
        "row_count": len(rows),
        "elapsed_ms": elapsed,
        "limited": limited,
    }
