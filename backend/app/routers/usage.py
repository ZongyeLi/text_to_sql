"""Token 用量聚合（本人）。"""
from fastapi import APIRouter, Depends
from sqlalchemy import func
from sqlalchemy.orm import Session

from ..db import get_db
from ..deps import get_current_user
from ..models import TokenUsage, User
from ..schemas import UsageOut

router = APIRouter(prefix="/api/usage", tags=["usage"])


@router.get("/tokens", response_model=list[UsageOut])
def token_usage(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    rows = (
        db.query(
            TokenUsage.model_name,
            func.coalesce(func.sum(TokenUsage.calls), 0).label("calls"),
            func.coalesce(func.sum(TokenUsage.tokens), 0).label("total_tokens"),
        )
        .filter(TokenUsage.owner_id == user.id)
        .group_by(TokenUsage.model_name)
        .order_by(func.coalesce(func.sum(TokenUsage.tokens), 0).desc())
        .all()
    )
    return [
        UsageOut(model_name=r.model_name or "", calls=int(r.calls), total_tokens=int(r.total_tokens))
        for r in rows
    ]
