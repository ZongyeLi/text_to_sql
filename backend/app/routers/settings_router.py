"""提示词模板（用户级）。"""
from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from ..db import get_db
from ..deps import delete_setting, get_current_user, get_setting, set_setting
from ..models import PROMPT_KEY, User
from ..prompts import DEFAULT_TEMPLATE
from ..schemas import PromptIn, PromptOut

router = APIRouter(prefix="/api/settings", tags=["settings"])


@router.get("/prompt", response_model=PromptOut)
def get_prompt(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    return PromptOut(
        template=get_setting(db, user.id, PROMPT_KEY), default_template=DEFAULT_TEMPLATE
    )


@router.put("/prompt", response_model=PromptOut)
def put_prompt(
    payload: PromptIn, db: Session = Depends(get_db), user: User = Depends(get_current_user)
):
    template = payload.template
    if template is not None and not template.strip():
        template = None
    set_setting(db, user.id, PROMPT_KEY, template)
    return PromptOut(template=template, default_template=DEFAULT_TEMPLATE)


@router.delete("/prompt", response_model=PromptOut)
def delete_prompt(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    """恢复默认：删除记录，前端回退到内置模板。"""
    delete_setting(db, user.id, PROMPT_KEY)
    return PromptOut(template=None, default_template=DEFAULT_TEMPLATE)
