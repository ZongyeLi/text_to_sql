#!/usr/bin/env python3
"""元数据 / 执行 SQL 自检（不依赖真实数据库）。

用假 DBAPI 连接捕获 connectors 实际发出的 SQL，逐条用 sqlglot 按对应方言解析，
确保 information_schema / pg_catalog 查询语法可用，且库表名一律参数绑定、不做字符串拼接。

  用法： cd backend && ../.venv/bin/python selfcheck.py
"""
from __future__ import annotations

import sys

import sqlglot

from app import connectors
from app.connectors import ConnInfo, fetch_ddl, list_databases, list_tables, run_query
from app.guard import DIALECT_MAP

CAPTURED: list[tuple[str, str, tuple | None]] = []  # (db_type, sql, params)


class FakeCursor:
    def __init__(self, db_type: str):
        self.db_type = db_type
        self.description = [("col",)]
        self._rows: list[tuple] = []

    def execute(self, sql, params=None):
        CAPTURED.append((self.db_type, sql, params))
        low = sql.strip().lower()
        if low.startswith("show create table"):
            self._rows = [("t", "CREATE TABLE `t` (`id` bigint)")]
        elif "column_name" in low or "attname" in low:
            self._rows = [("id", "bigint", "主键", True, None)] if self.db_type == "postgresql" else [
                ("id", "bigint", "主键")
            ]
        elif "table_comment" in low or "obj_description" in low or "obj_description" in sql:
            self._rows = [("t", "表备注")]
        elif "datname" in low:
            self._rows = [("bi",), ("ads_dw",)]
        elif "nspname" in low:
            self._rows = [("public",)]
        elif "pg_constraint" in low:
            self._rows = [("PRIMARY KEY (id)",)]
        elif "show databases" in low:
            self._rows = [("bi",), ("mysql",), ("__internal_schema",)]
        else:
            self._rows = [(1,)]
        return None

    def fetchall(self):
        return list(self._rows)

    def fetchone(self):
        return self._rows[0] if self._rows else None

    def close(self):
        pass


class FakeConn:
    def __init__(self, db_type: str):
        self.db_type = db_type

    def cursor(self):
        return FakeCursor(self.db_type)

    def set_session(self, **kwargs):
        pass

    def close(self):
        pass


def _fake_connect(info: ConnInfo):
    return FakeConn(info.db_type)


connectors.connect = _fake_connect  # 注入假驱动


def check(label: str, cond: bool, detail: str = "") -> bool:
    print(("  \033[32m✓\033[0m " if cond else "  \033[31m✗\033[0m ") + label + ("" if cond else f"  {detail}"))
    return cond


def parse_ok(db_type: str, sql: str, params) -> tuple[bool, str]:
    """把 %s 占位换成数字字面量后按对应方言解析（纯语法校验）。"""
    try:
        prepared = sql.replace("%s", "1")
        stmts = [s for s in sqlglot.parse(prepared, read=DIALECT_MAP[db_type]) if s is not None]
        return (len(stmts) >= 1, "")
    except Exception as e:
        return (False, f"{type(e).__name__}: {str(e)[:120]}")


def main() -> int:
    failures = 0
    for db_type in ("mysql", "doris", "postgresql"):
        print(f"\n== {db_type} 元数据 SQL ==")
        info = ConnInfo(db_type=db_type, host="h", port=3306, user="u", password="p", database="dwd")
        CAPTURED.clear()
        dbs = list_databases(info)
        tables = list_tables(info, "dwd", "ord")
        ddl = fetch_ddl(info, "dwd", "orders")

        ok = check("list_databases 返回结果", bool(dbs), str(dbs))
        ok &= check("list_tables 返回 {name,desc}", bool(tables) and set(tables[0]) == {"name", "desc"}, str(tables))
        ok &= check(
            "fetch_ddl 返回 desc/fields/ddlText",
            set(ddl) == {"desc", "fields", "ddlText"} and bool(ddl["ddlText"]) and bool(ddl["fields"]),
            str(ddl)[:160],
        )
        for dbt, sql, params in CAPTURED:
            good, err = parse_ok(db_type, sql, params)
            ok &= check(f"SQL 可被 {db_type} 解析：{sql.strip()[:56]}…", good, err)
            if "information_schema" in sql.lower():
                ok &= check(
                    "information_schema 查询使用参数绑定",
                    "%s" in sql and params is not None,
                    sql[:120],
                )
                ok &= check(
                    "库表名未拼进 SQL 文本",
                    "'dwd'" not in sql and "'orders'" not in sql,
                    sql[:120],
                )
        if db_type == "mysql":
            ok &= check("系统库已过滤", "mysql" not in dbs and "__internal_schema" not in dbs, str(dbs))
            ok &= check(
                "SHOW CREATE TABLE 走反引号且经白名单",
                any(s.strip().lower().startswith("show create table `dwd`.`orders`") for _, s, _ in CAPTURED),
                str([s for _, s, _ in CAPTURED if "SHOW" in s.upper()]),
            )
        if db_type == "postgresql":
            ok &= check(
                "PG 重建了 CREATE TABLE",
                ddl["ddlText"].startswith("CREATE TABLE") and "COMMENT ON" in ddl["ddlText"],
                ddl["ddlText"][:120],
            )
            ok &= check(
                "PG 过滤模板库",
                any("datistemplate" in s for _, s, _ in CAPTURED),
                "",
            )

        print(f"\n== {db_type} 执行 SQL ==")
        CAPTURED.clear()
        cols, rows = run_query(info, "SELECT 1 AS x LIMIT 1000")
        ok &= check("run_query 返回列与行", cols == ["col"] and rows == [[1]], str((cols, rows)))
        ok &= check(
            "执行前按引擎设置超时",
            any(
                ("statement_timeout" in s) if db_type == "postgresql" else ("MAX_EXECUTION_TIME" in s or "query_timeout" in s)
                for _, s, _ in CAPTURED
            ),
            str([s for _, s, _ in CAPTURED]),
        )
        failures += 0 if ok else 1

    print("\n结论：", "全部通过 ✅" if failures == 0 else f"{failures} 个方言失败 ❌")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
