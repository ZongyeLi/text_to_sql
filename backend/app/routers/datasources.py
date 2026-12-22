"""数据源 CRUD + 启停 + 连通性测试。"""
from functools import partial

import anyio
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from ..connectors import ConnInfo, test_connection
from ..db import get_db
from ..deps import get_current_user
from ..models import Datasource, User, utcnow
from ..schemas import DatasourceIn, DatasourceOut, OkMsg

router = APIRouter(prefix="/api/datasources", tags=["datasources"])

DEFAULT_PORT = {"mysql": 3306, "doris": 9030, "postgresql": 5432}


def _own_datasource(db: Session, user: User, ds_id: int) -> Datasource:
    ds = db.get(Datasource, ds_id)
    if ds is None or ds.owner_id != user.id:
        raise HTTPException(status_code=404, detail="数据源不存在")
    return ds


def conn_info_of(ds: Datasource, database: str | None = None) -> ConnInfo:
    return ConnInfo(
        db_type=ds.db_type,
        host=ds.host or "",
        port=int(ds.port or DEFAULT_PORT.get(ds.db_type, 3306)),
        user=ds.db_user or "",
        password=ds.password or "",
        database=database if database is not None else (ds.default_database or None),
    )


def _apply(payload: DatasourceIn, ds: Datasource, *, creating: bool) -> None:
    ds.name = payload.name
    ds.db_type = payload.db_type
    ds.env = payload.env or ""
    ds.host = (payload.host or "").strip()
    if payload.port:
        ds.port = int(payload.port)
    elif creating:
        ds.port = DEFAULT_PORT.get(payload.db_type, 3306)
    ds.default_database = payload.default_database or ""
    ds.db_user = payload.db_user or ""
    # password 缺省或空串 = 不修改原密码
    if payload.password:
        ds.password = payload.password


@router.get("", response_model=list[DatasourceOut])
def list_datasources(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    rows = (
        db.query(Datasource)
        .filter(Datasource.owner_id == user.id)
        .order_by(Datasource.id.asc())
        .all()
    )
    return [DatasourceOut.from_orm_obj(d) for d in rows]


@router.post("", response_model=DatasourceOut)
def create_datasource(
    payload: DatasourceIn, db: Session = Depends(get_db), user: User = Depends(get_current_user)
):
    exists = (
        db.query(Datasource)
        .filter(Datasource.owner_id == user.id, Datasource.name == payload.name)
        .first()
    )
    if exists:
        raise HTTPException(status_code=409, detail="该数据源名称已存在")
    ds = Datasource(owner_id=user.id, status="active")
    _apply(payload, ds, creating=True)
    db.add(ds)
    db.commit()
    db.refresh(ds)
    return DatasourceOut.from_orm_obj(ds)


@router.put("/{ds_id}", response_model=DatasourceOut)
def update_datasource(
    ds_id: int,
    payload: DatasourceIn,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    ds = _own_datasource(db, user, ds_id)
    dup = (
        db.query(Datasource)
        .filter(
            Datasource.owner_id == user.id,
            Datasource.name == payload.name,
            Datasource.id != ds_id,
        )
        .first()
    )
    if dup:
        raise HTTPException(status_code=409, detail="该数据源名称已存在")
    _apply(payload, ds, creating=False)
    db.commit()
    db.refresh(ds)
    return DatasourceOut.from_orm_obj(ds)


@router.delete("/{ds_id}")
def delete_datasource(
    ds_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)
):
    ds = _own_datasource(db, user, ds_id)
    db.delete(ds)
    db.commit()
    return {"ok": True, "id": ds_id}


@router.post("/{ds_id}/toggle", response_model=DatasourceOut)
def toggle_datasource(
    ds_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)
):
    ds = _own_datasource(db, user, ds_id)
    ds.status = "disabled" if ds.status == "active" else "active"
    db.commit()
    db.refresh(ds)
    return DatasourceOut.from_orm_obj(ds)


@router.post("/{ds_id}/test", response_model=OkMsg)
async def test_datasource(
    ds_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)
):
    ds = _own_datasource(db, user, ds_id)
    info = conn_info_of(ds, ds.default_database or None)
    try:
        ok, msg = await anyio.to_thread.run_sync(partial(test_connection, info))
    except Exception as e:  # 兜底：测试接口绝不 500
        ok, msg = False, f"连接测试失败：{str(e)[:200]}"
    ds.status = "active" if ok else "error"
    ds.last_test_at = utcnow()
    db.commit()
    return OkMsg(ok=ok, msg=msg)
