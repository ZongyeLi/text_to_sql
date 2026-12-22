"""Schema 表注册（替代前端 localStorage）。"""
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from ..db import get_db
from ..deps import get_current_user
from ..models import SchemaTable, User, utcnow
from ..schemas import (
    SchemaTableBulkIn,
    SchemaTableOut,
    SchemaTableUpdate,
)

router = APIRouter(prefix="/api/schema", tags=["schema"])


def _own_table(db: Session, user: User, table_id: int) -> SchemaTable:
    t = db.get(SchemaTable, table_id)
    if t is None or t.owner_id != user.id:
        raise HTTPException(status_code=404, detail="表不存在")
    return t


def _norm_source(item) -> str:
    return item.source if item.source in ("ddl", "remote") else "ddl"


@router.get("/tables", response_model=list[SchemaTableOut])
def list_tables(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    rows = (
        db.query(SchemaTable)
        .filter(SchemaTable.owner_id == user.id)
        .order_by(SchemaTable.db.asc(), SchemaTable.name.asc())
        .all()
    )
    return [SchemaTableOut.from_orm_obj(t) for t in rows]


@router.post("/tables/bulk", response_model=list[SchemaTableOut])
def bulk_upsert(
    payload: SchemaTableBulkIn,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """契约增补 A2：唯一键 (owner, db, name, source, datasource_id-or-NULL)。"""
    saved: list[SchemaTable] = []
    for item in payload.tables or []:
        source = _norm_source(item)
        ds_id = item.datasource_id if source == "remote" else None
        query = db.query(SchemaTable).filter(
            SchemaTable.owner_id == user.id,
            SchemaTable.db == (item.db or ""),
            SchemaTable.name == (item.name or ""),
            SchemaTable.source == source,
        )
        query = query.filter(
            SchemaTable.datasource_id == ds_id if ds_id is not None else SchemaTable.datasource_id.is_(None)
        )
        row = query.one_or_none()
        if row is None:
            row = SchemaTable(owner_id=user.id, source=source, datasource_id=ds_id)
            db.add(row)
        row.db_type = item.db_type or "mysql"
        row.db = item.db or ""
        row.name = item.name or ""
        provided = item.model_fields_set
        # 增量 upsert：请求体里没带的可选字段保留原值，避免把 meta/raw_ddl 误清空
        if "desc" in provided or row.id is None:
            row.desc = item.desc or ""
        if "fields" in provided or row.id is None:
            row.fields = [str(f) for f in (item.fields or [])]
        if "raw_ddl" in provided:
            row.raw_ddl = item.raw_ddl
        if "meta" in provided:
            row.meta = item.meta
        row.updated_at = utcnow()
        db.flush()
        saved.append(row)
    db.commit()
    for row in saved:
        db.refresh(row)
    return [SchemaTableOut.from_orm_obj(t) for t in saved]


@router.put("/tables/{table_id}", response_model=SchemaTableOut)
def update_table(
    table_id: int,
    payload: SchemaTableUpdate,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    row = _own_table(db, user, table_id)
    data = payload.model_dump(exclude_unset=True)
    for field in ("desc", "name", "db", "db_type", "raw_ddl", "meta", "fields"):
        if field in data and data[field] is not None:
            setattr(row, field, data[field])
    if "fields" in data and data["fields"] is not None:
        row.fields = [str(f) for f in data["fields"]]
    row.updated_at = utcnow()
    db.commit()
    db.refresh(row)
    return SchemaTableOut.from_orm_obj(row)


@router.delete("/tables/{table_id}")
def delete_table(
    table_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)
):
    row = _own_table(db, user, table_id)
    db.delete(row)
    db.commit()
    return {"ok": True, "id": table_id}


@router.delete("/tables")
def clear_tables(
    source: str | None = Query(None),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """source=ddl 清空本地 DDL 表；缺省清本人全部。"""
    query = db.query(SchemaTable).filter(SchemaTable.owner_id == user.id)
    if source:
        query = query.filter(SchemaTable.source == source)
    deleted = query.delete(synchronize_session=False)
    db.commit()
    return {"ok": True, "deleted": int(deleted or 0)}
