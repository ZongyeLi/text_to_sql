"""用户管理（仅 admin）。"""
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from ..db import get_db
from ..deps import require_admin
from ..models import (
    Datasource,
    ModelConfig,
    QueryHistory,
    SchemaTable,
    Setting,
    TokenUsage,
    User,
)
from ..schemas import UserOut

router = APIRouter(prefix="/api/users", tags=["users"])


@router.get("", response_model=list[UserOut])
def list_users(db: Session = Depends(get_db), admin: User = Depends(require_admin)):
    users = db.query(User).order_by(User.id.asc()).all()
    return [UserOut.from_orm_obj(u) for u in users]


@router.delete("/{user_id}")
def delete_user(
    user_id: int, db: Session = Depends(get_db), admin: User = Depends(require_admin)
):
    if user_id == admin.id:
        raise HTTPException(status_code=400, detail="不能删除当前登录的账号")
    user = db.get(User, user_id)
    if user is None:
        raise HTTPException(status_code=404, detail="用户不存在")
    # 清理其名下业务数据，避免留下孤儿记录
    for model in (ModelConfig, Datasource, SchemaTable, QueryHistory, Setting, TokenUsage):
        db.query(model).filter(model.owner_id == user_id).delete()
    db.delete(user)
    db.commit()
    return {"ok": True, "id": user_id}
