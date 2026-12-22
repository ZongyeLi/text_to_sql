"""SQL 只读护栏：sqlglot 按方言解析，拒绝多语句 / DML / DDL / 危险构造，并强制 LIMIT。"""
import re

import sqlglot
from sqlglot import exp

DIALECT_MAP = {
    "mysql": "mysql",
    "doris": "doris",
    "postgresql": "postgres",
    "postgres": "postgres",
}

# 合法库名/表名：字母 数字 下划线 $ 与中文
IDENT_RE = re.compile(r"^[A-Za-z0-9_$\u4e00-\u9fa5]{1,128}$")

# 允许的顶层语句：SELECT / WITH(...SELECT) / UNION·INTERSECT·EXCEPT / 子查询
ALLOWED_ROOT = (exp.Select, exp.Union, exp.Subquery, exp.Values)

# 任何位置出现即拒绝的节点
FORBIDDEN_NODES = (
    exp.Insert,
    exp.Update,
    exp.Delete,
    exp.Merge,
    exp.Drop,
    exp.Create,
    exp.Alter,
    exp.TruncateTable,
    exp.Command,
    exp.Transaction,
    exp.Commit,
    exp.Rollback,
    exp.Grant,
    exp.Revoke,
    exp.Set,
    exp.SetItem,
    exp.Use,
    exp.LoadData,
    exp.Copy,
    exp.Execute,
    exp.Kill,
    exp.Analyze,
    exp.Into,  # SELECT ... INTO OUTFILE / INTO DUMPFILE / INTO @var
    exp.Parameter,  # @var 用户变量
    exp.SessionParameter,  # @@system_var
    exp.Lock,
)

# 危险函数（大小写不敏感）
FORBIDDEN_FUNCTIONS = {
    # mysql / doris
    "sleep",
    "benchmark",
    "load_file",
    "get_lock",
    "release_lock",
    "is_free_lock",
    "master_pos_wait",
    "wait_for_executed_gtid_set",
    # postgresql
    "pg_sleep",
    "pg_advisory_lock",
    "pg_advisory_unlock",
    "pg_cancel_backend",
    "pg_terminate_backend",
    "pg_reload_conf",
    "pg_rotate_logfile",
    "pg_read_file",
    "pg_read_binary_file",
    "pg_ls_dir",
    "pg_stat_file",
    "pg_ls_logdir",
    "pg_ls_waldir",
    "lo_import",
    "lo_export",
    "dblink",
    "dblink_exec",
    "set_config",
    "pg_logdir_ls",
    # 通用 / 其它引擎
    "sys_exec",
    "sys_eval",
    "xp_cmdshell",
    "utl_http.request",
    "utl_inaddr.get_host_name",
}


class GuardError(Exception):
    """护栏拒绝，调用方转 400。"""


def validate_ident(name: str, label: str = "标识符") -> str:
    """严格白名单校验（防注入），非法直接拒绝。"""
    if not name or not isinstance(name, str):
        raise GuardError(f"{label}不能为空")
    if not IDENT_RE.match(name):
        raise GuardError(f"{label}「{name}」不合法：仅允许字母、数字、下划线、$ 与中文")
    return name


def quote_ident(name: str, db_type: str) -> str:
    """带引号的安全标识符（已白名单校验）。"""
    validate_ident(name, "标识符")
    if db_type in ("mysql", "doris"):
        return "`" + name.replace("`", "``") + "`"
    return '"' + name.replace('"', '""') + '"'


def _func_names(node: exp.Expression) -> set[str]:
    out: set[str] = set()
    if isinstance(node, exp.Anonymous):
        if isinstance(node.this, str):
            out.add(node.this.lower())
    elif isinstance(node, exp.Func):
        try:
            out.add((node.key or "").lower())
            sql_names = type(node).sql_names()
            for n in sql_names:
                out.add(n.lower())
        except Exception:  # pragma: no cover - 防御
            pass
    return out


def guard_sql(sql: str, db_type: str, max_rows: int) -> tuple[str, bool]:
    """校验并改写 SQL。

    返回 (最终 SQL, limited)。limited=True 表示服务端追加或下调了 LIMIT。
    不合法时抛 GuardError（中文原因）。
    """
    if not sql or not sql.strip():
        raise GuardError("SQL 不能为空")
    cleaned = sql.strip().rstrip(";").strip()
    if not cleaned:
        raise GuardError("SQL 不能为空")

    dialect = DIALECT_MAP.get((db_type or "").lower(), "mysql")

    # 注释里夹带的分号不应被当成多语句，交由 sqlglot 判断语句数量
    try:
        statements = [s for s in sqlglot.parse(cleaned, read=dialect) if s is not None]
    except Exception as e:  # sqlglot 抛多种解析异常
        raise GuardError(f"SQL 解析失败：{str(e).splitlines()[0][:200]}") from e

    if not statements:
        raise GuardError("未识别到有效 SQL，仅支持只读查询语句")
    if len(statements) > 1:
        raise GuardError("不允许一次执行多条 SQL 语句")

    stmt = statements[0]
    if not isinstance(stmt, ALLOWED_ROOT):
        raise GuardError(
            f"仅支持只读查询（SELECT / WITH / UNION），当前语句类型：{type(stmt).__name__}"
        )

    for node in stmt.walk():
        if isinstance(node, tuple):  # sqlglot walk 可能产出 (node, parent, key)
            node = node[0]
        if isinstance(node, FORBIDDEN_NODES):
            raise GuardError(f"SQL 含被禁止的构造：{type(node).__name__}")
        for fn in _func_names(node):
            if fn in FORBIDDEN_FUNCTIONS:
                raise GuardError(f"SQL 含被禁止的函数：{fn}")
        # INTO OUTFILE / DUMPFILE 方言兜底
        if isinstance(node, exp.Select) and node.args.get("into") is not None:
            raise GuardError("SQL 含被禁止的构造：INTO")

    # 强制 LIMIT：已带则取 min
    limit_node = stmt.args.get("limit")
    existing: int | None = None
    if limit_node is not None:
        try:
            lit = limit_node.expression
            if isinstance(lit, exp.Literal) and lit.is_number:
                existing = int(float(lit.name))
        except Exception:  # pragma: no cover - 防御
            existing = None

    if existing is None:
        limited = True
        applied = max_rows
    else:
        applied = min(existing, max_rows)
        limited = applied < existing  # 服务端下调了用户的 LIMIT

    guarded = stmt.limit(applied)
    final_sql = guarded.sql(dialect=dialect)
    if not final_sql or not final_sql.upper().startswith(("SELECT", "WITH", "(", "VALUES")):
        raise GuardError("仅支持只读查询语句")
    return final_sql, limited
