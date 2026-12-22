"""查询历史与共享偏好。"""
from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from ..db import get_db
from ..deps import get_current_user, get_shared_pref, set_setting
from ..models import HISTORY_SHARED_KEY, QueryHistory, User
from ..schemas import HistoryOut, SharedIn, SharedOut

router = APIRouter(prefix="/api/history", tags=["history"])

PAGE_LIMIT = 200


@router.get("", response_model=list[HistoryOut])
def list_history(
    scope: str = Query("personal"),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    query = db.query(QueryHistory)
    if (scope or "personal").lower() == "shared":
        query = query.filter(QueryHistory.shared.is_(True))
    else:
        query = query.filter(QueryHistory.owner_id == user.id)
    rows = query.order_by(QueryHistory.id.desc()).limit(PAGE_LIMIT).all()

    names: dict[int, str] = {}
    for h in rows:
        if h.owner_id not in names:
            u = db.get(User, h.owner_id)
            names[h.owner_id] = u.username if u else ""
    return [HistoryOut.from_orm_obj(h, names.get(h.owner_id, "")) for h in rows]


@router.get("/shared", response_model=SharedOut)
def read_shared_pref(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    """契约增补 A5：读取当前用户共享偏好，缺省 false。"""
    return SharedOut(shared=get_shared_pref(db, user))


@router.put("/shared", response_model=SharedOut)
def write_shared_pref(
    payload: SharedIn, db: Session = Depends(get_db), user: User = Depends(get_current_user)
):
    set_setting(db, user.id, HISTORY_SHARED_KEY, "1" if payload.shared else "0")
    return SharedOut(shared=bool(payload.shared))


@router.delete("")
def clear_history(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    deleted = (
        db.query(QueryHistory)
        .filter(QueryHistory.owner_id == user.id)
        .delete(synchronize_session=False)
    )
    db.commit()
    return {"ok": True, "deleted": int(deleted or 0)}
