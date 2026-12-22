"""业务库连接与查询（同步驱动；由路由经 anyio.to_thread 调用，避免阻塞事件循环）。

mysql / doris → pymysql（doris 与 mysql 同协议）
postgresql    → psycopg2
"""
from __future__ import annotations

import socket
from dataclasses import dataclass
from datetime import date, datetime, time, timedelta
from decimal import Decimal
from typing import Any

from .config import settings
from .guard import quote_ident, validate_ident

SYSTEM_MYSQL_DB = {
    "information_schema",
    "mysql",
    "performance_schema",
    "sys",
    "__internal_schema",
}
SYSTEM_PG_DB = {"template0", "template1", "pg_catalog"}
PG_SYSTEM_SCHEMA = ("pg_catalog", "information_schema")


class ConnError(Exception):
    """连接 / 执行失败（中文消息，调用方转 {ok:false,msg} 或 {error}）。"""


@dataclass(frozen=True)
class ConnInfo:
    db_type: str
    host: str
    port: int
    user: str
    password: str
    database: str | None = None

    @property
    def is_pg(self) -> bool:
        return (self.db_type or "").lower() in ("postgresql", "postgres")


def _timeout_s() -> int:
    return max(1, int(settings.query_timeout))


def _connect_timeout_s() -> int:
    return max(1, int(settings.connect_timeout))


def connect(info: ConnInfo):
    """建立连接（带 connect_timeout / read_timeout 兜底）。"""
    if not info.host:
        raise ConnError("数据源未配置主机地址")
    if info.is_pg:
        try:
            import psycopg2
        except ImportError as e:  # pragma: no cover
            raise ConnError("缺少 psycopg2 驱动，无法连接 PostgreSQL") from e
        ms = _timeout_s() * 1000
        try:
            conn = psycopg2.connect(
                host=info.host,
                port=int(info.port or 5432),
                user=info.user,
                password=info.password,
                dbname=info.database or "postgres",
                connect_timeout=_connect_timeout_s(),
                options=f"-c statement_timeout={ms} -c idle_in_transaction_session_timeout={ms}",
                application_name="text-to-sql",
            )
            conn.set_session(readonly=True, autocommit=True)
            return conn
        except Exception as e:
            raise ConnError(_friendly_db_error(e, info)) from e

    try:
        import pymysql
    except ImportError as e:  # pragma: no cover
        raise ConnError("缺少 pymysql 驱动，无法连接 MySQL/Doris") from e
    try:
        return pymysql.connect(
            host=info.host,
            port=int(info.port or 3306),
            user=info.user or "root",
            password=info.password or "",
            database=info.database or None,
            charset="utf8mb4",
            connect_timeout=_connect_timeout_s(),
            read_timeout=_timeout_s(),
            write_timeout=_timeout_s(),
            autocommit=True,
        )
    except Exception as e:
        raise ConnError(_friendly_db_error(e, info)) from e


def _friendly_db_error(exc: Exception, info: ConnInfo) -> str:
    msg = str(exc) or exc.__class__.__name__
    low = msg.lower()
    target = f"{info.host}:{info.port}"
    if "access denied" in low:
        return f"账号或密码错误（{info.user}@{target}）"
    if "can't connect" in low or "connection refused" in low or "operational error" in low:
        return f"无法连接数据库 {target}，请检查主机、端口与网络"
    if "unknown database" in low or "does not exist" in low and "database" in low:
        return f"数据库 {info.database} 不存在或无权限"
    if "timed out" in low or "timeout" in low:
        return f"连接或查询超时（{_timeout_s()}s）"
    if "getaddrinfo" in low or "name or service not known" in low or "nameresolution" in low:
        return f"主机名无法解析：{info.host}"
    if "ssl" in low:
        return f"SSL 握手失败：{msg[:200]}"
    return msg[:300]


def _close(conn) -> None:
    try:
        if conn is not None:
            conn.close()
    except Exception:
        pass


def _jsonable(v: Any) -> Any:
    if v is None or isinstance(v, (str, bool, int, float)):
        return v
    if isinstance(v, bytes) or isinstance(v, memoryview):
        try:
            return bytes(v).decode("utf-8", "replace")
        except Exception:
            return f"<binary {len(bytes(v))}B>"
    if isinstance(v, Decimal):
        f = float(v)
        return int(f) if f.is_integer() and abs(f) < 1e15 else f
    if isinstance(v, datetime):
        return v.isoformat(sep=" ", timespec="seconds")
    if isinstance(v, date):
        return v.isoformat()
    if isinstance(v, time):
        return v.isoformat()
    if isinstance(v, timedelta):
        return str(v)
    return str(v)


# ------------------------------------------------------------------ 连通性测试
def test_connection(info: ConnInfo) -> tuple[bool, str]:
    conn = None
    try:
        conn = connect(info)
        cur = conn.cursor()
        cur.execute("SELECT 1")
        cur.fetchall()
        cur.close()
        db = info.database or ("库 postgres" if info.is_pg else "默认库")
        return True, f"连接成功（{info.host}:{info.port} / {db}）"
    except ConnError as e:
        return False, str(e)
    except Exception as e:
        return False, _friendly_db_error(e, info)
    finally:
        _close(conn)


# ------------------------------------------------------------------ 元数据
def list_databases(info: ConnInfo) -> list[str]:
    conn = None
    try:
        conn = connect(info)
        cur = conn.cursor()
        if info.is_pg:
            cur.execute(
                "SELECT datname FROM pg_database "
                "WHERE datistemplate = false AND datname <> ALL(%s) ORDER BY datname",
                ([list(SYSTEM_PG_DB | {"pg_catalog"})],),
            )
            rows = [r[0] for r in cur.fetchall()]
        else:
            cur.execute("SHOW DATABASES")
            rows = [r[0] for r in cur.fetchall()]
            rows = [d for d in rows if str(d).lower() not in SYSTEM_MYSQL_DB]
        cur.close()
        return [str(d) for d in rows]
    except ConnError:
        raise
    except Exception as e:
        raise ConnError(_friendly_db_error(e, info)) from e
    finally:
        _close(conn)


def list_tables(info: ConnInfo, db: str, q: str = "") -> list[dict]:
    validate_ident(db, "数据库名")
    like = f"%{q}%" if q else None
    conn = None
    try:
        conn = connect(info)
        cur = conn.cursor()
        if info.is_pg:
            # 元数据直查 pg_catalog（系统目录对所有人可读）：
            # 配合「仅 CONNECT + USAGE」的最小权限账号，无需任何表数据权限即可列出表
            sql = (
                "SELECT c.relname, COALESCE(d.description, '') AS table_comment "
                "FROM pg_class c "
                "JOIN pg_namespace n ON n.oid = c.relnamespace "
                "LEFT JOIN pg_description d ON d.objoid = c.oid AND d.objsubid = 0 "
                "WHERE n.nspname <> ALL(%s) "
                "AND c.relkind IN ('r','v','p')"
            )
            params: list[Any] = [list(PG_SYSTEM_SCHEMA)]
            if like:
                sql += " AND (c.relname ILIKE %s OR COALESCE(d.description,'') ILIKE %s)"
                params += [like, like]
            sql += " ORDER BY n.nspname, c.relname LIMIT 500"
            cur.execute(sql, params)
            rows = [{"name": r[0], "desc": r[1] or ""} for r in cur.fetchall()]
        else:
            sql = (
                "SELECT TABLE_NAME, TABLE_COMMENT FROM information_schema.TABLES "
                "WHERE TABLE_SCHEMA = %s AND TABLE_TYPE IN ('BASE TABLE','VIEW')"
            )
            params = [db]
            if like:
                sql += " AND (TABLE_NAME LIKE %s OR TABLE_COMMENT LIKE %s)"
                params += [like, like]
            sql += " ORDER BY TABLE_NAME LIMIT 500"
            cur.execute(sql, params)
            rows = [{"name": r[0], "desc": r[1] or ""} for r in cur.fetchall()]
        cur.close()
        return rows
    except ConnError:
        raise
    except Exception as e:
        raise ConnError(_friendly_db_error(e, info)) from e
    finally:
        _close(conn)


def _pg_schema_of(cur, db: str, table: str) -> str:
    cur.execute(
        "SELECT n.nspname FROM pg_class c "
        "JOIN pg_namespace n ON n.oid = c.relnamespace "
        "WHERE c.relname = %s AND n.nspname <> ALL(%s) "
        "ORDER BY CASE WHEN n.nspname = 'public' THEN 0 ELSE 1 END, n.nspname LIMIT 1",
        (table, list(PG_SYSTEM_SCHEMA)),
    )
    row = cur.fetchone()
    if not row:
        raise ConnError(f"表 {table} 不存在")
    return row[0]


def fetch_ddl(info: ConnInfo, db: str, table: str) -> dict:
    validate_ident(db, "数据库名")
    validate_ident(table, "表名")
    conn = None
    try:
        conn = connect(info)
        cur = conn.cursor()
        if info.is_pg:
            schema = _pg_schema_of(cur, db, table)
            cur.execute(
                "SELECT a.attname, "
                "pg_catalog.format_type(a.atttypid, a.atttypmod) AS coltype, "
                "COALESCE(pg_catalog.col_description(a.attrelid, a.attnum), '') AS colcomment, "
                "a.attnotnull, "
                "pg_catalog.pg_get_expr(d.adbin, d.adrelid) AS default_expr "
                "FROM pg_attribute a "
                "JOIN pg_class c ON c.oid = a.attrelid "
                "JOIN pg_namespace n ON n.oid = c.relnamespace "
                "LEFT JOIN pg_attrdef d ON d.adrelid = a.attrelid AND d.adnum = a.attnum "
                "WHERE n.nspname = %s AND c.relname = %s AND a.attnum > 0 AND NOT a.attisdropped "
                "ORDER BY a.attnum",
                (schema, table),
            )
            cols = cur.fetchall()
            if not cols:
                raise ConnError(f"表 {table} 不存在或没有可见列")
            fields = [
                f"{c[0]} {c[1]}" + (f" COMMENT '{c[2]}'" if c[2] else "") for c in cols
            ]
            cur.execute(
                "SELECT COALESCE(pg_catalog.obj_description(c.oid), '') "
                "FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace "
                "WHERE n.nspname = %s AND c.relname = %s",
                (schema, table),
            )
            trow = cur.fetchone()
            table_desc = (trow[0] if trow else "") or ""
            cur.execute(
                "SELECT pg_get_constraintdef(oid) FROM pg_constraint "
                "WHERE contype IN ('p','u') AND conrelid = "
                "(SELECT c.oid FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace "
                "WHERE n.nspname = %s AND c.relname = %s) ORDER BY contype, conname",
                (schema, table),
            )
            cons = [r[0] for r in cur.fetchall()]

            lines = [f"    {c[0]} {c[1]}" for c in cols]
            for i, c in enumerate(cols):
                frag = lines[i]
                if c[4]:
                    frag += f" DEFAULT {c[4]}"
                if c[3]:
                    frag += " NOT NULL"
                lines[i] = frag
            lines += list(cons)
            ddl = (
                f'CREATE TABLE {quote_ident(schema, "postgresql")}.{quote_ident(table, "postgresql")} (\n'
                + ",\n".join(lines)
                + "\n);"
            )
            if table_desc:
                ddl += (
                    "\n\nCOMMENT ON TABLE "
                    f"{quote_ident(schema, 'postgresql')}.{quote_ident(table, 'postgresql')} "
                    f"IS '{table_desc.replace(chr(39), chr(39) * 2)}';"
                )
            for c in cols:
                if c[2]:
                    ddl += (
                        "\nCOMMENT ON COLUMN "
                        f"{quote_ident(schema, 'postgresql')}.{quote_ident(table, 'postgresql')}."
                        f"{quote_ident(c[0], 'postgresql')} "
                        f"IS '{c[2].replace(chr(39), chr(39) * 2)}';"
                    )
            result = {"desc": table_desc, "fields": fields, "ddlText": ddl}
        else:
            cur.execute(
                "SELECT COLUMN_NAME, COLUMN_TYPE, COLUMN_COMMENT FROM information_schema.COLUMNS "
                "WHERE TABLE_SCHEMA = %s AND TABLE_NAME = %s ORDER BY ORDINAL_POSITION",
                (db, table),
            )
            cols = cur.fetchall()
            if not cols:
                raise ConnError(f"表 {db}.{table} 不存在或无权限查看列信息")
            fields = [
                f"{c[0]} {c[1]}" + (f" COMMENT '{c[2]}'" if c[2] else "") for c in cols
            ]
            cur.execute(
                "SELECT TABLE_COMMENT FROM information_schema.TABLES "
                "WHERE TABLE_SCHEMA = %s AND TABLE_NAME = %s",
                (db, table),
            )
            trow = cur.fetchone()
            table_desc = (trow[0] if trow else "") or ""
            cur.execute(
                f"SHOW CREATE TABLE {quote_ident(db, info.db_type)}.{quote_ident(table, info.db_type)}"
            )
            srow = cur.fetchone()
            ddl_text = ""
            if srow:
                # MySQL: (Table, Create Table)；部分驱动多返回扩展列
                for candidate in srow[1:]:
                    if isinstance(candidate, (str, bytes)) and "CREATE" in str(candidate).upper():
                        ddl_text = str(candidate)
                        break
            if not ddl_text:
                ddl_text = (
                    f"CREATE TABLE {quote_ident(db, info.db_type)}.{quote_ident(table, info.db_type)} (\n"
                    + ",\n".join(f"    {f}" for f in fields)
                    + "\n);"
                )
            result = {"desc": table_desc, "fields": fields, "ddlText": ddl_text}
        cur.close()
        return result
    except ConnError:
        raise
    except Exception as e:
        raise ConnError(_friendly_db_error(e, info)) from e
    finally:
        _close(conn)


# ------------------------------------------------------------------ 查询执行
def _apply_query_timeout(conn, info: ConnInfo) -> None:
    """按引擎设置语句级超时；失败不阻断查询（不同版本变量名不一）。"""
    try:
        cur = conn.cursor()
        if info.is_pg:
            cur.execute("SET statement_timeout = %s", (int(settings.query_timeout) * 1000,))
        elif (info.db_type or "").lower() == "doris":
            cur.execute(f"SET query_timeout = {int(settings.query_timeout)}")
        else:
            cur.execute(f"SET SESSION MAX_EXECUTION_TIME = {int(settings.query_timeout) * 1000}")
        cur.close()
    except Exception:
        pass


def run_query(info: ConnInfo, sql: str) -> tuple[list[str], list[list[Any]]]:
    conn = None
    try:
        conn = connect(info)
        _apply_query_timeout(conn, info)
        cur = conn.cursor()
        try:
            cur.execute(sql)
            rows_raw = cur.fetchall() if cur.description else []
            columns = [d[0] for d in (cur.description or [])]
        finally:
            try:
                cur.close()
            except Exception:
                pass
        return columns, [[_jsonable(v) for v in row] for row in rows_raw]
    except ConnError:
        raise
    except Exception as e:
        # 驱动超时/语法错误等，统一转中文
        msg = str(e) or e.__class__.__name__
        if isinstance(e, (socket.timeout,)) or "timed out" in msg.lower():
            raise ConnError(f"查询超时（超过 {settings.query_timeout}s）") from e
        if e.__class__.__name__ in ("QueryCanceled", "ProgrammingError", "InternalError"):
            if "canceling statement due to statement timeout" in msg:
                raise ConnError(f"查询超时（超过 {settings.query_timeout}s）") from e
        raise ConnError(_friendly_db_error(e, info)) from e
    finally:
        _close(conn)
