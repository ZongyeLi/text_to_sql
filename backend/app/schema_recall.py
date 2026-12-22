"""Schema 检索召回（Schema Linking）：按用户问题从已接入的表里筛出最相关的 top-K 张表。

第一版为纯 Python 词法召回（BM25），零额外依赖：
- 分词：英文/数字按标识符切分（下划线、驼峰自动拆开）；中文按 bigram 切片
- 字段加权：表名(含库名) ×3.0、字段名/注释 ×1.0、表注释 ×0.5
- 同义词扩展：内置 schema_synonyms.json（如 成交额 → sales / amount / 销售），支持自定义路径
- 多轮追问：最近 1~2 轮用户问题一起参与检索；上一轮 SQL 用到的表直接加权保留
- 兜底：表总数 <= 10 时直接全量；问题完全匹配不到任何表时回退全量

后续可在此模块上叠加 Embedding 向量召回做混合打分，接口保持不变。
"""
from __future__ import annotations

import json
import math
import re
from collections import Counter
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

import sqlglot
from sqlglot import exp

# ---------------------------------------------------------------- 常量
DEFAULT_TOP_K = 8
SMALL_TABLE_LIMIT = 10          # 表总数不超过该值时直接全量，不做召回
NAME_WEIGHT = 3.0               # 表名 + 库名
FIELD_WEIGHT = 1.0              # 字段名 + 字段注释
DESC_WEIGHT = 0.5               # 表注释
EXACT_TABLE_BONUS = 20.0        # 问题里字面出现表名 / 库表名
PREV_SQL_BONUS = 8.0            # 上一轮 SQL 用过的表（多轮追问）
FIELD_LITERAL_BONUS = 1.5       # 问题里字面出现字段名
FIELD_LITERAL_CAP = 4
BM25_K1 = 1.2
BM25_B = 0.75

_CAMEL_RE = re.compile(r"(?<=[a-z0-9])(?=[A-Z])")
_ASCII_RE = re.compile(r"[A-Za-z0-9]+")
_HAN_RE = re.compile(r"[\u4e00-\u9fff]+")
_IDENT_RE = re.compile(r"[A-Za-z_][A-Za-z0-9_]*")

_DEFAULT_SYNONYMS_PATH = Path(__file__).with_name("schema_synonyms.json")
_SYN_CACHE: dict[str, Any] = {"path": None, "mtime": None, "data": {}}


@dataclass
class RecallResult:
    tables: list = field(default_factory=list)   # 选中的表对象（按相关度降序）
    names: list[str] = field(default_factory=list)  # 选中表名 db.table（供接口返回 / 展示）
    scores: list[float] = field(default_factory=list)  # 与 tables 对齐的得分
    mode: str = "all"            # bm25 | all_small | disabled | fallback_all | empty
    total: int = 0
    used: int = 0


# ---------------------------------------------------------------- 分词
def _has_han(text: str) -> bool:
    return bool(_HAN_RE.search(text or ""))


def tokenize(text: Any) -> list[str]:
    """英文标识符（拆下划线/驼峰）+ 中文 bigram。"""
    if text is None:
        return []
    s = str(text)
    s = _CAMEL_RE.sub(" ", s)
    tokens = [m.lower() for m in _ASCII_RE.findall(s)]
    for seg in _HAN_RE.findall(s):
        if len(seg) == 1:
            tokens.append(seg)
        else:
            tokens.extend(seg[i : i + 2] for i in range(len(seg) - 1))
    return tokens


# ---------------------------------------------------------------- 同义词
def load_synonyms(path: str | None = None) -> dict[str, list[str]]:
    """读取同义词表（按文件 mtime 缓存）；格式：{"业务词": ["英文词", "中文词", ...]}。"""
    p = Path(path).expanduser() if path else _DEFAULT_SYNONYMS_PATH
    try:
        mtime = p.stat().st_mtime
    except OSError:
        return {}
    key = str(p)
    if _SYN_CACHE["path"] == key and _SYN_CACHE["mtime"] == mtime:
        return _SYN_CACHE["data"]
    try:
        raw = json.loads(p.read_text(encoding="utf-8"))
        data: dict[str, list[str]] = {}
        if isinstance(raw, dict):
            for k, v in raw.items():
                if isinstance(v, str):
                    vals = [v]
                elif isinstance(v, list):
                    vals = [str(x) for x in v if str(x).strip()]
                else:
                    vals = []
                if str(k).strip() and vals:
                    data[str(k).strip()] = vals
    except Exception:
        data = {}
    _SYN_CACHE.update({"path": key, "mtime": mtime, "data": data})
    return data


def _ascii_terms(text: str) -> set[str]:
    s = _CAMEL_RE.sub(" ", text or "")
    return {m.lower() for m in _ASCII_RE.findall(s)}


def expand_query_tokens(question: str, synonyms: dict[str, list[str]]) -> list[str]:
    """问题分词 + 同义词扩展（中文/英文双向），扩展词与基础词去重，避免重复加权。"""
    base = tokenize(question)
    base_set = set(base)
    q_lower = (question or "").lower()
    alpha = _ascii_terms(question)
    extras: list[str] = []
    seen = set(base_set)

    def add_terms(text: str) -> None:
        for tok in tokenize(text):
            if tok not in seen:
                seen.add(tok)
                extras.append(tok)

    for key, vals in (synonyms or {}).items():
        key_s = str(key)
        if _has_han(key_s):
            key_hit = key_s.lower() in q_lower
        else:
            key_hit = key_s.lower() in alpha
        if key_hit:
            for v in vals:
                add_terms(v)
        # 反向：问题里出现英文/中文同义词时，补上主词（如 gmv → 成交额）
        for v in vals:
            v_s = str(v)
            v_hit = (v_s.lower() in q_lower) if _has_han(v_s) else (v_s.lower() in alpha)
            if v_hit:
                add_terms(key_s)
                break
    return base + extras


# ---------------------------------------------------------------- BM25
def _bm25_scores(query_tokens: list[str], docs: list[list[str]]) -> list[float]:
    n = len(docs)
    if n == 0:
        return []
    avgdl = sum(len(d) for d in docs) / n
    if avgdl <= 0:
        return [0.0] * n
    tfs: list[Counter] = []
    df: Counter = Counter()
    for d in docs:
        tf = Counter(d)
        tfs.append(tf)
        for tok in tf:
            df[tok] += 1
    q = Counter(query_tokens)
    scores: list[float] = []
    for tf, d in zip(tfs, docs):
        dl = len(d)
        s = 0.0
        for tok, qf in q.items():
            f = tf.get(tok, 0)
            if not f:
                continue
            idf = math.log(1 + (n - df[tok] + 0.5) / (df[tok] + 0.5))
            s += qf * idf * f * (BM25_K1 + 1) / (f + BM25_K1 * (1 - BM25_B + BM25_B * dl / avgdl))
        scores.append(s)
    return scores


# ---------------------------------------------------------------- 表文档
def _table_label(t: Any) -> str:
    db = str(getattr(t, "db", "") or "")
    name = str(getattr(t, "name", "") or "")
    return f"{db}.{name}" if db else name


def _name_doc(t: Any) -> list[str]:
    return tokenize(f"{getattr(t, 'db', '') or ''} {getattr(t, 'name', '') or ''}")


def _desc_doc(t: Any) -> list[str]:
    return tokenize(getattr(t, "desc", "") or "")


def _fields_doc(t: Any) -> list[str]:
    """field 字符串形如 "order_amount decimal(18,2) -- 订单金额"：取字段名 + 注释（去掉类型噪声）。"""
    toks: list[str] = []
    for f in getattr(t, "fields", None) or []:
        s = str(f)
        left, _, comment = s.partition("--")
        left = left.strip()
        # 字段名 = 第一段；其余（类型）不进文档，避免 bigint/varchar 之类噪声
        name = left.split()[0] if left else ""
        toks.extend(tokenize(name))
        toks.extend(tokenize(comment))
    return toks


def _field_identifiers(t: Any) -> list[str]:
    out: list[str] = []
    for f in getattr(t, "fields", None) or []:
        left = str(f).partition("--")[0].strip()
        if not left:
            continue
        name = left.split()[0].strip("`\"[]")
        if _IDENT_RE.fullmatch(name) and len(name) >= 3:
            out.append(name.lower())
    return out


# ---------------------------------------------------------------- 多轮上下文
def _msg_attr(m: Any, key: str) -> Any:
    if isinstance(m, dict):
        return m.get(key)
    return getattr(m, key, None)


def _tables_in_sql(sql: str) -> set[str]:
    """用 sqlglot 从上一轮生成的 SQL 中提取表名（失败时正则兜底）。"""
    out: set[str] = set()
    if not (sql or "").strip():
        return out
    try:
        for stmt in sqlglot.parse(sql):
            if stmt is None:
                continue
            for node in stmt.walk():
                if isinstance(node, exp.Table):
                    name = (node.name or "").lower()
                    db = (node.db or "").lower()
                    if name:
                        out.add(name)
                        if db:
                            out.add(f"{db}.{name}")
    except Exception:
        for m in re.finditer(r"(?i)\b(?:from|join)\s+([`\"\w.]+)", sql):
            raw = m.group(1).strip("`\"").lower()
            if raw:
                out.add(raw)
                out.add(raw.split(".")[-1])
    return out


def _history_context(question: str, history: list | None) -> tuple[str, set[str]]:
    """返回（拼接后的检索文本, 上一轮 SQL 用到的表名集合）。"""
    parts = [question or ""]
    prev_tables: set[str] = set()
    if not history:
        return " ".join(parts), prev_tables
    msgs = list(history)[-6:]
    user_msgs = [
        str(_msg_attr(m, "content") or "")
        for m in msgs
        if str(_msg_attr(m, "role") or "").lower() == "user" and str(_msg_attr(m, "content") or "").strip()
    ]
    # 最近 2 条历史用户问题参与检索（当前问题已包含在 question 中）
    parts.extend(user_msgs[-2:])
    for m in reversed(msgs):
        if str(_msg_attr(m, "role") or "").lower() == "assistant":
            content = str(_msg_attr(m, "content") or "")
            if content.strip():
                prev_tables |= _tables_in_sql(content)
                break
    return " ".join(parts), prev_tables


# ---------------------------------------------------------------- 主入口
def recall_tables(
    question: str,
    tables: list,
    *,
    history: list | None = None,
    top_k: int = DEFAULT_TOP_K,
    min_score: float = 0.3,
    enabled: bool = True,
    synonyms_path: str | None = None,
    small_limit: int = SMALL_TABLE_LIMIT,
    synonyms: dict[str, list[str]] | None = None,
) -> RecallResult:
    tables = list(tables or [])
    n = len(tables)
    if n == 0:
        return RecallResult(tables=[], names=[], scores=[], mode="empty", total=0, used=0)
    all_names = [_table_label(t) for t in tables]
    if not enabled:
        return RecallResult(tables=tables, names=all_names, scores=[], mode="disabled", total=n, used=n)
    if n <= small_limit:
        return RecallResult(tables=tables, names=all_names, scores=[], mode="all_small", total=n, used=n)

    try:
        top_k = max(1, int(top_k))
    except (TypeError, ValueError):
        top_k = DEFAULT_TOP_K
    try:
        min_score = float(min_score)
    except (TypeError, ValueError):
        min_score = 0.0

    syn = synonyms if synonyms is not None else load_synonyms(synonyms_path)
    query_text, prev_tables = _history_context(question, history)
    q_tokens = expand_query_tokens(query_text, syn)
    q_lower = (question or "").lower()

    name_scores = _bm25_scores(q_tokens, [_name_doc(t) for t in tables])
    desc_scores = _bm25_scores(q_tokens, [_desc_doc(t) for t in tables])
    field_scores = _bm25_scores(q_tokens, [_fields_doc(t) for t in tables])

    scores: list[float] = []
    for i, t in enumerate(tables):
        s = NAME_WEIGHT * name_scores[i] + DESC_WEIGHT * desc_scores[i] + FIELD_WEIGHT * field_scores[i]
        name_l = str(getattr(t, "name", "") or "").lower()
        db_l = str(getattr(t, "db", "") or "").lower()
        label_l = f"{db_l}.{name_l}" if db_l else name_l
        # 字面命中表名 / 库表名
        if name_l and (name_l in q_lower or (label_l and label_l in q_lower)):
            s += EXACT_TABLE_BONUS
        # 上一轮 SQL 用到的表（多轮追问加权保留）
        if name_l and (name_l in prev_tables or (label_l and label_l in prev_tables)):
            s += PREV_SQL_BONUS
        # 字面命中字段名
        if q_lower:
            hits = 0
            for ident in _field_identifiers(t):
                if re.search(rf"(?<![a-z0-9_]){re.escape(ident)}(?![a-z0-9_])", q_lower):
                    hits += 1
            if hits:
                s += min(hits, FIELD_LITERAL_CAP) * FIELD_LITERAL_BONUS
        scores.append(s)

    ranked = sorted(range(n), key=lambda i: (-scores[i], i))
    picked = [i for i in ranked if scores[i] >= min_score][:top_k]
    if not picked:
        return RecallResult(tables=tables, names=all_names, scores=[], mode="fallback_all", total=n, used=n)

    return RecallResult(
        tables=[tables[i] for i in picked],
        names=[all_names[i] for i in picked],
        scores=[round(float(scores[i]), 4) for i in picked],
        mode="bm25",
        total=n,
        used=len(picked),
    )
