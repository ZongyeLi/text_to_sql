"""元数据接口（挂在数据源下，兼容前端 metaApiClient 约定）。

GET /api/datasources/{id}/meta/databases
GET /api/datasources/{id}/meta/tables?db=&q=
GET /api/datasources/{id}/meta/ddl?db=&table=
"""
from functools import partial

import anyio
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from ..connectors import ConnError, fetch_ddl, list_databases, list_tables
from ..db import get_db
from ..deps import get_current_user
from ..guard import GuardError
from ..guard import validate_ident as _validate_ident
from ..models import User
from .datasources import _own_datasource, conn_info_of

router = APIRouter(prefix="/api/datasources/{ds_id}/meta", tags=["meta"])


async def _run(fn, info, *args):
    try:
        return await anyio.to_thread.run_sync(partial(fn, info, *args))
    except GuardError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except ConnError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except HTTPException:
        raise
    except Exception as e:  # 兜底：元数据接口绝不 500
        raise HTTPException(status_code=400, detail=f"元数据查询失败：{str(e)[:200]}")


@router.get("/databases", response_model=list[str])
async def get_databases(
    ds_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)
):
    ds = _own_datasource(db, user, ds_id)
    return await _run(list_databases, conn_info_of(ds, None))


@router.get("/tables")
async def get_tables(
    ds_id: int,
    db_name: str = Query("", alias="db"),
    q: str = "",
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    ds = _own_datasource(db, user, ds_id)
    if not (db_name or "").strip():
        raise HTTPException(status_code=400, detail="缺少参数 db")
    try:
        _validate_ident(db_name, "数据库名")
    except GuardError as e:
        raise HTTPException(status_code=400, detail=str(e))
    return await _run(list_tables, conn_info_of(ds, db_name), db_name, (q or "").strip())


@router.get("/ddl")
async def get_ddl(
    ds_id: int,
    db_name: str = Query(..., alias="db"),
    table: str = Query(...),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    ds = _own_datasource(db, user, ds_id)
    if not (table or "").strip():
        raise HTTPException(status_code=400, detail="缺少参数 table")
    try:
        _validate_ident(db_name, "数据库名")
        _validate_ident(table, "表名")
    except GuardError as e:
        raise HTTPException(status_code=400, detail=str(e))
    return await _run(fetch_ddl, conn_info_of(ds, db_name), db_name, table)
