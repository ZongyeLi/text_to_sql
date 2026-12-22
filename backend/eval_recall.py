#!/usr/bin/env python3
"""Schema 召回评测脚本。

用法：
  # 1) 内置零售演示库（14 张表 / 12 个问题），零依赖直接跑
  ../.venv/bin/python backend/eval_recall.py

  # 2) 评测你自己的真实 Schema（读取元数据库 app.db；需指定用户名）
  ../.venv/bin/python backend/eval_recall.py --db backend/data/app.db --owner <username> \
      --cases my_cases.json

评测集 cases.json 格式：
[
  {"question": "上个月各门店的销售额", "expected_tables": ["dws_sales_daily", "dim_store"]},
  {"question": "那上个月呢", "history": [{"role": "user", "content": "各门店销售额"},
                                       {"role": "assistant", "content": "SELECT ..."}],
   "expected_tables": ["dws_sales_daily"]}
]

输出指标：Recall@1 / Recall@3 / Recall@5 / Recall@K、MRR、平均 schema 字符数压缩比。
"""
from __future__ import annotations

import argparse
import json
import sqlite3
import sys
from pathlib import Path
from types import SimpleNamespace

sys.path.insert(0, str(Path(__file__).resolve().parent))

from app.schema_recall import recall_tables  # noqa: E402


# ---------------------------------------------------------------- 演示数据
DEMO_TABLES = [
    {"db": "dwd", "name": "dwd_order_detail", "desc": "订单明细表，一行一个订单商品",
     "fields": ["order_id bigint -- 订单ID", "customer_id bigint -- 客户ID", "store_id bigint -- 门店ID",
                "product_id bigint -- 商品ID", "order_amount decimal(18,2) -- 订单金额",
                "order_status varchar -- 订单状态", "order_date date -- 下单日期"]},
    {"db": "dim", "name": "dim_store", "desc": "门店维度表",
     "fields": ["store_id bigint -- 门店ID", "store_name varchar -- 门店名称", "region varchar -- 区域",
                "city varchar -- 城市", "manager varchar -- 店长"]},
    {"db": "dim", "name": "dim_product", "desc": "商品维度表",
     "fields": ["product_id bigint -- 商品ID", "product_name varchar -- 商品名称", "category varchar -- 品类",
                "brand varchar -- 品牌", "price decimal(18,2) -- 单价"]},
    {"db": "dwd", "name": "dwd_customer", "desc": "客户信息表",
     "fields": ["customer_id bigint -- 客户ID", "customer_name varchar -- 客户姓名", "gender varchar -- 性别",
                "phone varchar -- 手机号", "member_level varchar -- 会员等级", "register_date date -- 注册日期"]},
    {"db": "dws", "name": "dws_sales_daily", "desc": "销售日汇总表",
     "fields": ["stat_date date -- 统计日期", "store_id bigint -- 门店ID", "sales_amount decimal(18,2) -- 销售额",
                "sales_qty bigint -- 销售数量", "profit decimal(18,2) -- 利润", "cost decimal(18,2) -- 成本"]},
    {"db": "dwd", "name": "dwd_inventory", "desc": "库存明细表",
     "fields": ["sku_id bigint -- 商品SKU", "warehouse_id bigint -- 仓库ID", "stock_qty bigint -- 库存数量",
                "in_date date -- 入库日期"]},
    {"db": "dim", "name": "dim_warehouse", "desc": "仓库维度表",
     "fields": ["warehouse_id bigint -- 仓库ID", "warehouse_name varchar -- 仓库名称", "location varchar -- 仓库位置"]},
    {"db": "dwd", "name": "dwd_refund", "desc": "退款单明细表",
     "fields": ["refund_id bigint -- 退款单ID", "order_id bigint -- 订单ID", "refund_amount decimal(18,2) -- 退款金额",
                "refund_reason varchar -- 退款原因", "refund_date date -- 退款日期"]},
    {"db": "dim", "name": "dim_channel", "desc": "销售渠道维度表",
     "fields": ["channel_id bigint -- 渠道ID", "channel_name varchar -- 渠道名称"]},
    {"db": "dws", "name": "dws_channel_sales", "desc": "渠道销售汇总表",
     "fields": ["channel_id bigint -- 渠道ID", "stat_date date -- 统计日期", "sales_amount decimal(18,2) -- 销售额",
                "order_cnt bigint -- 订单数"]},
    {"db": "dim", "name": "dim_employee", "desc": "员工信息表",
     "fields": ["employee_id bigint -- 员工ID", "employee_name varchar -- 员工姓名", "dept_id bigint -- 部门ID",
                "salary decimal(18,2) -- 工资"]},
    {"db": "dim", "name": "dim_department", "desc": "部门维度表",
     "fields": ["dept_id bigint -- 部门ID", "dept_name varchar -- 部门名称"]},
    {"db": "dwd", "name": "dwd_payment", "desc": "支付流水表",
     "fields": ["payment_id bigint -- 支付流水ID", "order_id bigint -- 订单ID", "pay_channel varchar -- 支付渠道",
                "pay_amount decimal(18,2) -- 支付金额", "pay_time datetime -- 支付时间"]},
    {"db": "dim", "name": "dim_date", "desc": "日期维度表",
     "fields": ["date_key date -- 日期", "year int -- 年", "month int -- 月", "day int -- 日",
                "week varchar -- 星期", "is_weekend tinyint -- 是否周末"]},
]

DEMO_CASES = [
    {"question": "上个月各门店的销售额是多少", "expected_tables": ["dws_sales_daily", "dim_store"]},
    {"question": "各渠道的订单数排名", "expected_tables": ["dws_channel_sales", "dim_channel"]},
    {"question": "退款金额最高的退款原因是什么", "expected_tables": ["dwd_refund"]},
    {"question": "库存数量不足的仓库有哪些", "expected_tables": ["dwd_inventory", "dim_warehouse"]},
    {"question": "每个部门的平均工资", "expected_tables": ["dim_employee", "dim_department"]},
    {"question": "各支付渠道的支付金额", "expected_tables": ["dwd_payment"]},
    {"question": "各品类商品的单价和品牌", "expected_tables": ["dim_product"]},
    {"question": "每天的利润和成本", "expected_tables": ["dws_sales_daily"]},
    {"question": "各城市的会员等级分布", "expected_tables": ["dwd_customer", "dim_store"]},
    {"question": "查询 dwd_order_detail 表里状态为已完成的订单金额", "expected_tables": ["dwd_order_detail"]},
    {"question": "周末的销售金额", "expected_tables": ["dim_date", "dws_sales_daily"]},
    {"question": "成交额最高的门店", "expected_tables": ["dws_sales_daily", "dim_store"]},
]


def load_tables_from_db(db_path: str, owner: str | None) -> list[SimpleNamespace]:
    con = sqlite3.connect(db_path)
    try:
        sql = (
            "SELECT t.db, t.name, t.desc, t.fields FROM schema_tables t "
            "JOIN users u ON u.id = t.owner_id "
        )
        params: tuple = ()
        if owner:
            sql += "WHERE u.username = ? "
            params = (owner,)
        sql += "ORDER BY t.db, t.name"
        rows = con.execute(sql, params).fetchall()
    finally:
        con.close()
    out = []
    for db, name, desc, fields_raw in rows:
        try:
            fields = json.loads(fields_raw or "[]")
        except Exception:
            fields = []
        out.append(SimpleNamespace(db=db or "", name=name or "", desc=desc or "", fields=[str(f) for f in (fields or [])]))
    return out


def _render_chars(tables: list) -> int:
    return sum(len(getattr(t, "name", "") or "") + len(getattr(t, "desc", "") or "")
               + sum(len(str(f)) + 4 for f in (getattr(t, "fields", None) or [])) for t in tables)


def _is_match(expected: str, candidate: str) -> bool:
    e = expected.lower()
    c = candidate.lower()
    return c == e or c.endswith("." + e) or c.split(".")[-1] == e


def evaluate(tables, cases, top_k: int, min_score: float, synonyms_path: str | None) -> int:
    if not tables:
        print("没有可评测的表（真实库请确认 --owner 正确且该用户已接入 Schema）")
        return 1
    ks = sorted({1, 3, 5, top_k})
    recall_hits = {k: 0 for k in ks}
    recall_totals = {k: 0 for k in ks}
    mrr_sum = 0.0
    used_cases = 0
    chars_all_sum = 0
    chars_sel_sum = 0

    print(f"候选表 {len(tables)} 张 | 评测问题 {len(cases)} 个 | top_k={top_k} min_score={min_score}")
    for idx, case in enumerate(cases, 1):
        question = str(case.get("question") or "").strip()
        expected = [str(x) for x in (case.get("expected_tables") or []) if str(x).strip()]
        if not question or not expected:
            continue
        history = case.get("history") or []
        res = recall_tables(
            question, tables, history=history, top_k=max(top_k, max(ks)),
            min_score=min_score, synonyms_path=synonyms_path, small_limit=0,
        )
        used_cases += 1
        chars_all_sum += _render_chars(tables)
        chars_sel_sum += _render_chars(res.tables)

        # 每个期望表的最高命中排名
        ranks = []
        for exp in expected:
            r = next((pos for pos, cand in enumerate(res.names, 1) if _is_match(exp, cand)), None)
            if r is None:
                print(f"  ! #{idx} 未命中期望表 {exp}（问题：{question}）")
            else:
                ranks.append(r)
        for k in ks:
            hit = 0
            for exp in expected:
                if any(_is_match(exp, cand) for cand in res.names[:k]):
                    hit += 1
            recall_hits[k] += hit
            recall_totals[k] += len(expected)
        # MRR：第一个命中的期望表的排名
        first_hit = min(ranks) if ranks else None
        mrr_sum += (1.0 / first_hit) if first_hit else 0.0
        if idx <= 8 or len(cases) <= 20:
            flags = "OK " if len(ranks) == len(expected) else "MISS"
            print(f"  [{flags}] #{idx} {question}")
            print(f"         期望={expected} 召回(top{res.used})={res.names}")

    if used_cases == 0:
        print("评测集为空或格式不正确")
        return 1
    print("\n===== 评测结果 =====")
    for k in ks:
        if recall_totals[k]:
            print(f"Recall@{k}: {recall_hits[k] / recall_totals[k]:.1%}  ({recall_hits[k]}/{recall_totals[k]})")
    print(f"MRR: {mrr_sum / used_cases:.4f}  (共 {used_cases} 个问题)")
    compression = 1 - (chars_sel_sum / chars_all_sum) if chars_all_sum else 0.0
    print(f"平均送入 Schema 字符数：{chars_sel_sum / used_cases:.0f}（全量 {chars_all_sum / used_cases:.0f}，压缩 {compression:.1%}）")
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description="Schema 召回评测（BM25 + 同义词 + 多轮上下文）")
    parser.add_argument("--db", help="元数据库路径（如 backend/data/app.db）；不传则使用内置演示库")
    parser.add_argument("--owner", help="真实库评测时按用户名取该用户的 Schema 表")
    parser.add_argument("--cases", help="评测集 JSON 路径；不传则使用内置演示问题")
    parser.add_argument("--top-k", type=int, default=8)
    parser.add_argument("--min-score", type=float, default=0.3)
    parser.add_argument("--synonyms", help="自定义同义词 JSON 路径")
    args = parser.parse_args()

    if args.db:
        tables = load_tables_from_db(args.db, args.owner)
    else:
        tables = [SimpleNamespace(**t) for t in DEMO_TABLES]
    if args.cases:
        cases = json.loads(Path(args.cases).read_text(encoding="utf-8"))
    else:
        cases = DEMO_CASES
    return evaluate(tables, cases, args.top_k, args.min_score, args.synonyms)


if __name__ == "__main__":
    sys.exit(main())
