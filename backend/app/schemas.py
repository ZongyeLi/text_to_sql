"""Pydantic 请求/响应模型（字段名严格对齐契约，全部 snake_case）。"""
from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, Field, field_validator

DB_TYPES = ("mysql", "doris", "postgresql")


def _fmt(dt: datetime | None) -> str | None:
    if dt is None:
        return None
    return dt.isoformat(timespec="seconds")


# ----------------------------------------------------------------- 认证 / 用户
class CredentialIn(BaseModel):
    username: str = ""
    password: str = ""


class UserOut(BaseModel):
    id: int
    username: str
    role: str
    created_at: str | None = None
    last_login_at: str | None = None

    @classmethod
    def from_orm_obj(cls, u) -> "UserOut":
        return cls(
            id=u.id,
            username=u.username,
            role=u.role,
            created_at=_fmt(u.created_at),
            last_login_at=_fmt(u.last_login_at),
        )


class TokenOut(BaseModel):
    token: str
    user: UserOut


class MeOut(BaseModel):
    user: UserOut


# ----------------------------------------------------------------- 数据源
class DatasourceIn(BaseModel):
    name: str = ""
    db_type: Literal["mysql", "doris", "postgresql"] = "mysql"
    env: str = ""
    host: str = ""
    port: int | None = None
    default_database: str = ""
    db_user: str = ""
    password: str | None = None  # 仅写入；缺省/空串 = 不修改

    @field_validator("name")
    @classmethod
    def _name_not_empty(cls, v: str) -> str:
        if not v or not v.strip():
            raise ValueError("数据源名称不能为空")
        return v.strip()


class DatasourceOut(BaseModel):
    id: int
    name: str
    db_type: str
    env: str
    host: str
    port: int
    default_database: str
    db_user: str
    status: str
    last_test_at: str | None = None
    created_at: str | None = None

    @classmethod
    def from_orm_obj(cls, d) -> "DatasourceOut":
        return cls(
            id=d.id,
            name=d.name,
            db_type=d.db_type,
            env=d.env or "",
            host=d.host or "",
            port=int(d.port or 0),
            default_database=d.default_database or "",
            db_user=d.db_user or "",
            status=d.status or "active",
            last_test_at=_fmt(d.last_test_at),
            created_at=_fmt(d.created_at),
        )


class OkMsg(BaseModel):
    ok: bool
    msg: str = ""


# ----------------------------------------------------------------- Schema 表
class SchemaTableIn(BaseModel):
    db_type: str = "mysql"
    db: str = ""
    name: str = ""
    desc: str = ""
    fields: list[str] = Field(default_factory=list)
    source: Literal["ddl", "remote"] = "ddl"
    datasource_id: int | None = None
    raw_ddl: str | None = None
    meta: dict[str, Any] | None = None  # 契约增补 A1


class SchemaTableBulkIn(BaseModel):
    tables: list[SchemaTableIn] = Field(default_factory=list)


class SchemaTableUpdate(BaseModel):
    """契约增补 A1：可改 desc / fields / name / db / db_type / raw_ddl / meta。"""

    desc: str | None = None
    fields: list[str] | None = None
    name: str | None = None
    db: str | None = None
    db_type: str | None = None
    raw_ddl: str | None = None
    meta: dict[str, Any] | None = None


class SchemaTableOut(BaseModel):
    id: int
    db_type: str
    db: str
    name: str
    desc: str
    fields: list[str] = Field(default_factory=list)
    source: str
    datasource_id: int | None = None
    raw_ddl: str | None = None
    meta: dict[str, Any] | None = None
    updated_at: str | None = None

    @classmethod
    def from_orm_obj(cls, t) -> "SchemaTableOut":
        return cls(
            id=t.id,
            db_type=t.db_type or "mysql",
            db=t.db or "",
            name=t.name or "",
            desc=t.desc or "",
            fields=list(t.fields or []),
            source=t.source or "ddl",
            datasource_id=t.datasource_id,
            raw_ddl=t.raw_ddl,
            meta=t.meta,
            updated_at=_fmt(t.updated_at),
        )


# ----------------------------------------------------------------- 模型后台
class ModelIn(BaseModel):
    name: str = ""
    provider: str = ""
    endpoint: str = ""
    remote_name: str = ""
    api_key: str | None = None  # 仅写入；缺省 = 不修改
    temperature: float | None = None
    shared: bool | None = None

    @field_validator("name")
    @classmethod
    def _name_not_empty(cls, v: str) -> str:
        if not v or not v.strip():
            raise ValueError("模型名称不能为空")
        return v.strip()


class ModelAdhocIn(BaseModel):
    """契约增补 A3：未保存配置的即席连通性测试。"""

    endpoint: str = ""
    api_key: str | None = None
    remote_name: str | None = None

    @field_validator("endpoint")
    @classmethod
    def _endpoint_not_empty(cls, v: str) -> str:
        if not v or not v.strip():
            raise ValueError("endpoint 不能为空")
        return v.strip()


class ModelUpdate(BaseModel):
    """PUT /api/models/{id}：全部字段可选（契约：shared 可单独改；缺省字段保持原值）。

    api_key 缺省或空串 = 不修改原 key（与数据源 password 规则一致）。
    """

    name: str | None = None
    provider: str | None = None
    endpoint: str | None = None
    remote_name: str | None = None
    api_key: str | None = None
    temperature: float | None = None
    shared: bool | None = None

    @field_validator("name")
    @classmethod
    def _name_ok(cls, v: str | None) -> str | None:
        if v is None:
            return None
        if not v.strip():
            raise ValueError("模型名称不能为空")
        return v.strip()


class ModelOut(BaseModel):
    id: int
    name: str
    provider: str
    endpoint: str
    remote_name: str
    temperature: float
    shared: bool
    owner: str
    has_key: bool
    created_at: str | None = None

    @classmethod
    def from_orm_obj(cls, m, owner_name: str = "") -> "ModelOut":
        return cls(
            id=m.id,
            name=m.name or "",
            provider=m.provider or "",
            endpoint=m.endpoint or "",
            remote_name=m.remote_name or "",
            temperature=float(m.temperature if m.temperature is not None else 0.2),
            shared=bool(m.shared),
            owner=owner_name or "",
            has_key=bool(m.api_key),
            created_at=_fmt(m.created_at),
        )


# ----------------------------------------------------------------- 提示词
class PromptIn(BaseModel):
    template: str | None = None


class PromptOut(BaseModel):
    template: str | None = None
    default_template: str | None = None


# ------------------------------------------------------------- 提示词库
class PromptLibraryIn(BaseModel):
    name: str
    description: str = ""
    content: str
    shared: bool = True


class PromptLibraryUpdate(BaseModel):
    name: str | None = None
    description: str | None = None
    content: str | None = None
    shared: bool | None = None


class PromptLibraryOut(BaseModel):
    id: int
    owner: str
    name: str
    description: str = ""
    content: str
    shared: bool
    is_mine: bool = False
    created_at: datetime | None = None
    updated_at: datetime | None = None


# ----------------------------------------------------------------- 生成
class ChatMessage(BaseModel):
    role: str
    content: str = ""


class GenerateIn(BaseModel):
    model_id: int
    question: str = ""
    history: list[ChatMessage] = Field(default_factory=list)
    table_ids: list[int] | None = None


class GenerateOut(BaseModel):
    sql: str
    tokens: int = 0
    source: Literal["remote", "error"] = "remote"
    model_name: str = ""
    error: str | None = None
    recalled_tables: list[str] = Field(default_factory=list)


# ----------------------------------------------------------------- 执行
class ExecuteIn(BaseModel):
    datasource_id: int
    db: str | None = None
    sql: str = ""


# ----------------------------------------------------------------- 历史
class HistoryOut(BaseModel):
    id: int
    question: str
    sql: str
    tokens: int
    model_name: str
    shared: bool
    owner: str
    created_at: str | None = None

    @classmethod
    def from_orm_obj(cls, h, owner_name: str = "") -> "HistoryOut":
        return cls(
            id=h.id,
            question=h.question or "",
            sql=h.sql or "",
            tokens=int(h.tokens or 0),
            model_name=h.model_name or "",
            shared=bool(h.shared),
            owner=owner_name or "",
            created_at=_fmt(h.created_at),
        )


class SharedIn(BaseModel):
    shared: bool = False


class SharedOut(BaseModel):
    shared: bool


# ----------------------------------------------------------------- 用量
class UsageOut(BaseModel):
    model_name: str
    calls: int
    total_tokens: int
