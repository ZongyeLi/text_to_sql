"""认证：注册 / 登录 / 当前用户。"""
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from ..db import get_db
from ..deps import get_current_user
from ..models import User, utcnow
from ..schemas import CredentialIn, MeOut, TokenOut, UserOut
from ..security import create_token, hash_password, verify_password

router = APIRouter(prefix="/api/auth", tags=["auth"])

MIN_PW = 6


def _validate(payload: CredentialIn) -> tuple[str, str]:
    username = (payload.username or "").strip()
    password = payload.password or ""
    if not username:
        raise HTTPException(status_code=400, detail="用户名不能为空")
    if len(username) > 64:
        raise HTTPException(status_code=400, detail="用户名长度不能超过 64 个字符")
    if len(password) < MIN_PW:
        raise HTTPException(status_code=400, detail=f"密码长度至少 {MIN_PW} 位")
    return username, password


@router.post("/register", response_model=TokenOut)
def register(payload: CredentialIn, db: Session = Depends(get_db)):
    username, password = _validate(payload)
    if db.query(User).filter(User.username == username).first():
        raise HTTPException(status_code=409, detail="该用户名已被注册，请直接登录")
    is_first = db.query(User).count() == 0
    user = User(
        username=username,
        password_hash=hash_password(password),
        role="admin" if is_first else "user",
        last_login_at=utcnow(),
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return TokenOut(token=create_token(user.id, user.username), user=UserOut.from_orm_obj(user))


@router.post("/login", response_model=TokenOut)
def login(payload: CredentialIn, db: Session = Depends(get_db)):
    username = (payload.username or "").strip()
    user = db.query(User).filter(User.username == username).first() if username else None
    if user is None or not verify_password(payload.password or "", user.password_hash):
        raise HTTPException(status_code=401, detail="用户不存在或密码错误")
    user.last_login_at = utcnow()
    db.commit()
    db.refresh(user)
    return TokenOut(token=create_token(user.id, user.username), user=UserOut.from_orm_obj(user))


@router.get("/me", response_model=MeOut)
def me(user: User = Depends(get_current_user)):
    return MeOut(user=UserOut.from_orm_obj(user))
