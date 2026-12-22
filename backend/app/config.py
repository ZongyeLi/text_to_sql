"""运行期配置。环境变量：JWT_SECRET / DB_PATH / MAX_ROWS / QUERY_TIMEOUT / LLM_TIMEOUT 等。"""
import logging
import secrets
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

logger = logging.getLogger("app.config")

BASE_DIR = Path(__file__).resolve().parent.parent  # .../backend


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    # 认证
    jwt_secret: str | None = None
    jwt_algorithm: str = "HS256"
    jwt_expire_hours: int = 12

    # 元数据库（应用自身）
    db_path: str = "data/app.db"

    # 查询护栏
    max_rows: int = 1000          # /api/sql/execute 自动 LIMIT 上限
    query_timeout: int = 30       # 秒：驱动 read_timeout / statement_timeout / MAX_EXECUTION_TIME
    connect_timeout: int = 10     # 秒：TCP 连接超时（独立可调，避免连不通时干等）
    meta_timeout: int = 15        # 秒：元数据接口超时

    # LLM
    llm_timeout: int = 60         # 秒：/api/chat/generate 调用超时

    # Schema 检索召回（按问题只送最相关的表，减少 token 消耗与模型选错表）
    schema_recall_enabled: bool = True
    schema_recall_top_k: int = 8          # 表总数超过 10 时，最多送入多少张相关表
    schema_recall_min_score: float = 0.3  # 低于该相关度分数的表不入选；全部不达标时回退全量
    schema_recall_synonyms_path: str = "" # 留空使用内置 schema_synonyms.json；可指向自定义 JSON

    api_version: str = "1.0"

    @property
    def resolved_db_path(self) -> Path:
        p = Path(self.db_path).expanduser()
        return p if p.is_absolute() else (BASE_DIR / p)


settings = Settings()

if not settings.jwt_secret:
    # 未配置 JWT_SECRET：生成随机密钥（重启后旧 token 失效），仅用于本地开发
    settings.jwt_secret = secrets.token_urlsafe(48)
    logger.warning(
        "环境变量 JWT_SECRET 未设置，已生成随机密钥（进程重启后所有登录态失效）。生产环境请务必显式配置！"
    )


def jwt_secret() -> str:
    assert settings.jwt_secret is not None
    return settings.jwt_secret
