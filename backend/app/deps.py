"""公共依赖：JWT 鉴权、管理员校验、用户级 KV。"""
from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from .db import get_db
from .models import HISTORY_SHARED_KEY, PROMPT_KEY, Setting, User
from .security import decode_token

UNAUTHORIZED = "未登录或登录已过期"
bearer_scheme = HTTPBearer(auto_error=False)


def get_current_user(
    cred: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> User:
    if cred is None or not (cred.credentials or "").strip():
        raise HTTPException(status_code=401, detail=UNAUTHORIZED)
    payload = decode_token(cred.credentials.strip())
    if not payload or not payload.get("sub"):
        raise HTTPException(status_code=401, detail=UNAUTHORIZED)
    try:
        uid = int(payload["sub"])
    except (TypeError, ValueError):
        raise HTTPException(status_code=401, detail=UNAUTHORIZED)
    user = db.get(User, uid)
    if user is None:
        raise HTTPException(status_code=401, detail=UNAUTHORIZED)
    return user


def require_admin(user: User = Depends(get_current_user)) -> User:
    if user.role != "admin":
        raise HTTPException(status_code=403, detail="仅管理员可执行该操作")
    return user


# ------------------------------------------------------------------ 用户级 KV
def get_setting(db: Session, owner_id: int, key: str) -> str | None:
    row = (
        db.query(Setting)
        .filter(Setting.owner_id == owner_id, Setting.key == key)
        .one_or_none()
    )
    return row.value if row else None


def set_setting(db: Session, owner_id: int, key: str, value: str | None) -> None:
    row = (
        db.query(Setting)
        .filter(Setting.owner_id == owner_id, Setting.key == key)
        .one_or_none()
    )
    if row is None:
        db.add(Setting(owner_id=owner_id, key=key, value=value))
    else:
        row.value = value
    db.commit()


def delete_setting(db: Session, owner_id: int, key: str) -> None:
    db.query(Setting).filter(Setting.owner_id == owner_id, Setting.key == key).delete()
    db.commit()


def get_prompt_template(db: Session, user: User) -> str | None:
    return get_setting(db, user.id, PROMPT_KEY)


def get_shared_pref(db: Session, user: User) -> bool:
    return (get_setting(db, user.id, HISTORY_SHARED_KEY) or "").lower() in ("1", "true", "yes")
