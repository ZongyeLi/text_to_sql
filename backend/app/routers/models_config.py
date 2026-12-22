"""模型后台（LLM 配置）。api_key 仅写入，任何接口不回传。"""
from functools import partial

import anyio
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from ..db import get_db
from ..deps import get_current_user
from ..llm import test_model_config
from ..models import ModelConfig, User
from ..schemas import ModelAdhocIn, ModelIn, ModelOut, ModelUpdate, OkMsg

router = APIRouter(prefix="/api/models", tags=["models"])

DEFAULT_TEMPERATURE = 0.2


def _owner_name(db: Session, owner_id: int) -> str:
    u = db.get(User, owner_id)
    return u.username if u else ""


def _visible(db: Session, user: User, model_id: int) -> ModelConfig:
    m = db.get(ModelConfig, model_id)
    if m is None:
        raise HTTPException(status_code=404, detail="模型不存在")
    if m.owner_id != user.id and not m.shared:
        raise HTTPException(status_code=404, detail="模型不存在")
    return m


def _assert_owner(db: Session, user: User, model_id: int) -> ModelConfig:
    m = db.get(ModelConfig, model_id)
    if m is None:
        raise HTTPException(status_code=404, detail="模型不存在")
    if m.owner_id != user.id:
        raise HTTPException(status_code=403, detail="无权操作他人共享的模型")
    return m


@router.get("", response_model=list[ModelOut])
def list_models(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    rows = (
        db.query(ModelConfig)
        .filter((ModelConfig.owner_id == user.id) | (ModelConfig.shared.is_(True)))
        .order_by(ModelConfig.id.asc())
        .all()
    )
    return [ModelOut.from_orm_obj(m, _owner_name(db, m.owner_id)) for m in rows]


@router.post("", response_model=ModelOut)
def create_model(
    payload: ModelIn, db: Session = Depends(get_db), user: User = Depends(get_current_user)
):
    m = ModelConfig(
        owner_id=user.id,
        name=payload.name,
        provider=payload.provider or "",
        endpoint=(payload.endpoint or "").strip(),
        remote_name=payload.remote_name or "",
        api_key=payload.api_key or "",
        temperature=(
            DEFAULT_TEMPERATURE if payload.temperature is None else float(payload.temperature)
        ),
        shared=bool(payload.shared),
    )
    db.add(m)
    db.commit()
    db.refresh(m)
    return ModelOut.from_orm_obj(m, user.username)


@router.put("/{model_id}", response_model=ModelOut)
def update_model(
    model_id: int,
    payload: ModelUpdate,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    m = _assert_owner(db, user, model_id)
    provided = payload.model_fields_set
    if payload.name is not None:
        m.name = payload.name
    if "provider" in provided and payload.provider is not None:
        m.provider = payload.provider
    if "endpoint" in provided and payload.endpoint is not None:
        m.endpoint = payload.endpoint.strip()
    if "remote_name" in provided and payload.remote_name is not None:
        m.remote_name = payload.remote_name
    # api_key 缺省或空串 = 不修改（与数据源 password 规则一致）
    if payload.api_key:
        m.api_key = payload.api_key
    if payload.temperature is not None:
        m.temperature = float(payload.temperature)
    if payload.shared is not None:
        m.shared = bool(payload.shared)
    db.commit()
    db.refresh(m)
    return ModelOut.from_orm_obj(m, _owner_name(db, m.owner_id))


@router.delete("/{model_id}")
def delete_model(
    model_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)
):
    m = _assert_owner(db, user, model_id)
    db.delete(m)
    db.commit()
    return {"ok": True, "id": model_id}


async def _do_test(endpoint: str, api_key: str, remote_name: str) -> OkMsg:
    try:
        ok, msg = await anyio.to_thread.run_sync(
            partial(test_model_config, endpoint, api_key, remote_name)
        )
    except Exception as e:  # 兜底：测试接口绝不 500
        ok, msg = False, f"测试失败：{str(e)[:200]}"
    return OkMsg(ok=ok, msg=msg)


@router.post("/test", response_model=OkMsg)
async def test_adhoc(
    payload: ModelAdhocIn, db: Session = Depends(get_db), user: User = Depends(get_current_user)
):
    """契约增补 A3：对未保存的临时配置做即席连通性测试。"""
    return await _do_test(
        payload.endpoint, payload.api_key or "", payload.remote_name or ""
    )


@router.post("/{model_id}/test", response_model=OkMsg)
async def test_saved(
    model_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)
):
    m = _visible(db, user, model_id)
    return await _do_test(m.endpoint, m.api_key or "", m.remote_name or "")
