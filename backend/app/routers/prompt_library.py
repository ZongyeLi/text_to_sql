"""提示词工程库：用户创建的提示词模板，可共享给所有用户。

- 共享（shared=True）的模板：所有登录用户可见、可「应用」到自己的当前提示词；
- 私有（shared=False）的模板：仅创建者本人可见；
- 编辑 / 删除：仅创建者本人或 admin。
"""
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import or_
from sqlalchemy.orm import Session

from ..db import get_db
from ..deps import get_current_user
from ..models import PromptTemplate, User
from ..schemas import PromptLibraryIn, PromptLibraryOut, PromptLibraryUpdate

router = APIRouter(prefix="/api/prompt-library", tags=["prompt-library"])

MAX_NAME = 80
MAX_DESC = 300
MAX_CONTENT = 20000
PLACEHOLDERS = ("{schema}", "{question}")


def _out(row: PromptTemplate, user: User) -> PromptLibraryOut:
    return PromptLibraryOut(
        id=row.id,
        owner=row.owner,
        name=row.name,
        description=row.description or "",
        content=row.content or "",
        shared=bool(row.shared),
        is_mine=row.owner == user.username,
        created_at=row.created_at,
        updated_at=row.updated_at,
    )


def _validate(name: str, description: str, content: str) -> tuple[str, str, str]:
    name = (name or "").strip()
    description = (description or "").strip()
    content = (content or "").strip()
    if not name:
        raise HTTPException(status_code=400, detail="请填写模板名称")
    if len(name) > MAX_NAME:
        raise HTTPException(status_code=400, detail=f"模板名称不能超过 {MAX_NAME} 个字符")
    if len(description) > MAX_DESC:
        raise HTTPException(status_code=400, detail=f"模板描述不能超过 {MAX_DESC} 个字符")
    if not content:
        raise HTTPException(status_code=400, detail="提示词内容不能为空")
    if len(content) > MAX_CONTENT:
        raise HTTPException(status_code=400, detail=f"提示词内容不能超过 {MAX_CONTENT} 个字符")
    for ph in PLACEHOLDERS:
        if ph not in content:
            raise HTTPException(status_code=400, detail=f"模板必须包含占位符 {ph}")
    return name, description, content


def _get_visible(db: Session, user: User, prompt_id: int) -> PromptTemplate:
    row = db.get(PromptTemplate, prompt_id)
    if row is None or (not row.shared and row.owner != user.username):
        raise HTTPException(status_code=404, detail="提示词模板不存在")
    return row


def _can_edit(row: PromptTemplate, user: User) -> bool:
    return row.owner == user.username or user.role == "admin"


@router.get("", response_model=list[PromptLibraryOut])
def list_prompts(
    q: str = Query("", max_length=100),
    mine_only: bool = Query(False),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    query = db.query(PromptTemplate)
    if mine_only:
        query = query.filter(PromptTemplate.owner == user.username)
    else:
        query = query.filter(
            or_(PromptTemplate.shared.is_(True), PromptTemplate.owner == user.username)
        )
    kw = (q or "").strip()
    if kw:
        like = f"%{kw}%"
        query = query.filter(
            or_(
                PromptTemplate.name.like(like),
                PromptTemplate.description.like(like),
                PromptTemplate.content.like(like),
            )
        )
    rows = query.order_by(PromptTemplate.updated_at.desc(), PromptTemplate.id.desc()).limit(200).all()
    # 本人的排前面
    rows = sorted(rows, key=lambda r: (r.owner != user.username,))
    return [_out(r, user) for r in rows]


@router.post("", response_model=PromptLibraryOut)
def create_prompt(
    payload: PromptLibraryIn,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    name, description, content = _validate(payload.name, payload.description, payload.content)
    row = PromptTemplate(
        owner=user.username,
        name=name,
        description=description,
        content=content,
        shared=bool(payload.shared),
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return _out(row, user)


@router.put("/{prompt_id}", response_model=PromptLibraryOut)
def update_prompt(
    prompt_id: int,
    payload: PromptLibraryUpdate,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    row = _get_visible(db, user, prompt_id)
    if not _can_edit(row, user):
        raise HTTPException(status_code=403, detail="只能修改自己创建的提示词模板")
    name = payload.name if payload.name is not None else row.name
    description = payload.description if payload.description is not None else row.description
    content = payload.content if payload.content is not None else row.content
    name, description, content = _validate(name, description, content)
    row.name = name
    row.description = description
    row.content = content
    if payload.shared is not None:
        row.shared = bool(payload.shared)
    db.commit()
    db.refresh(row)
    return _out(row, user)


@router.delete("/{prompt_id}")
def delete_prompt(
    prompt_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    row = _get_visible(db, user, prompt_id)
    if not _can_edit(row, user):
        raise HTTPException(status_code=403, detail="只能删除自己创建的提示词模板")
    db.delete(row)
    db.commit()
    return {"ok": True}
