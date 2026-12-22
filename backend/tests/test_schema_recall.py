"""Schema 召回模块单元测试（unittest，零额外依赖）。运行：
cd backend && ../.venv/bin/python -m unittest discover -s tests -v
"""
import unittest
from types import SimpleNamespace

from app.schema_recall import (
    recall_tables,
    tokenize,
    expand_query_tokens,
    _tables_in_sql,
    _history_context,
)


def T(db, name, desc="", fields=None):
    return SimpleNamespace(db=db, name=name, desc=desc, fields=fields or [])


def make_tables(n=12):
    tables = [
        T("dws", "dws_sales_daily", "销售日汇总", ["stat_date date -- 统计日期", "store_id bigint -- 门店ID",
                                              "sales_amount decimal -- 销售额", "profit decimal -- 利润"]),
        T("dim", "dim_store", "门店维度", ["store_id bigint -- 门店ID", "store_name varchar -- 门店名称",
                                        "city varchar -- 城市"]),
        T("dwd", "dwd_order_detail", "订单明细", ["order_id bigint -- 订单ID", "order_amount decimal -- 订单金额",
                                               "order_date date -- 下单日期"]),
        T("dim", "dim_product", "商品维度", ["product_id bigint -- 商品ID", "category varchar -- 品类",
                                           "price decimal -- 单价"]),
        T("dwd", "dwd_refund", "退款单", ["refund_id bigint -- 退款单ID", "refund_amount decimal -- 退款金额",
                                         "refund_reason varchar -- 退款原因"]),
    ]
    for i in range(n - len(tables)):
        tables.append(T("dim", f"dim_other_{i}", f"其他维度表{i}", [f"other_field_{i} varchar -- 无关字段{i}"]))
    return tables


class TestTokenizer(unittest.TestCase):
    def test_english_snake_and_camel(self):
        toks = tokenize("DWD_OrderDetail.order_amount")
        for t in ("order", "detail", "amount"):
            self.assertIn(t, toks)

    def test_chinese_bigram(self):
        toks = tokenize("各门店销售额")
        self.assertIn("门店", toks)
        self.assertIn("销售", toks)
        self.assertIn("售额", toks)

    def test_empty(self):
        self.assertEqual(tokenize(None), [])
        self.assertEqual(tokenize(""), [])


class TestSynonym(unittest.TestCase):
    def test_chinese_to_english(self):
        toks = expand_query_tokens("成交额最高的门店", {"成交额": ["sales", "amount", "gmv"], "门店": ["store"]})
        self.assertIn("sales", toks)
        self.assertIn("store", toks)

    def test_reverse_english_to_chinese(self):
        toks = expand_query_tokens("show total gmv by store", {"成交额": ["gmv"], "门店": ["store"]})
        self.assertIn("成交", toks)
        self.assertIn("门店", toks)

    def test_no_substring_false_hit(self):
        toks = expand_query_tokens("wholesale business", {"成交额": ["sales"]})
        self.assertNotIn("成交", toks)


class TestRecall(unittest.TestCase):
    def test_small_table_limit_returns_all(self):
        tables = make_tables(6)
        res = recall_tables("门店销售额", tables, top_k=3)
        self.assertEqual(res.mode, "all_small")
        self.assertEqual(len(res.tables), 6)

    def test_bm25_picks_relevant_tables(self):
        tables = make_tables(12)
        res = recall_tables("上个月各门店的销售额", tables, top_k=3, synonyms={})
        self.assertEqual(res.mode, "bm25")
        self.assertLessEqual(res.used, 3)
        self.assertIn("dim_store", [n.split(".")[-1] for n in res.names[:3]])
        self.assertIn("dws_sales_daily", [n.split(".")[-1] for n in res.names[:3]])

    def test_synonym_bridges_gmv(self):
        tables = make_tables(12)
        res = recall_tables("成交额最高的门店", tables, top_k=3)  # 使用内置同义词表
        names = [n.split(".")[-1] for n in res.names]
        self.assertIn("dws_sales_daily", names[:3])

    def test_literal_table_name_boost(self):
        tables = make_tables(12)
        res = recall_tables("查询 dwd_refund 里退款原因", tables, top_k=2, synonyms={})
        self.assertEqual(res.names[0].split(".")[-1], "dwd_refund")

    def test_disabled_returns_all(self):
        tables = make_tables(12)
        res = recall_tables("门店销售额", tables, enabled=False)
        self.assertEqual(res.mode, "disabled")
        self.assertEqual(len(res.tables), 12)

    def test_no_match_fallback_all(self):
        tables = make_tables(12)
        res = recall_tables("zzzz qqqq", tables, top_k=3, synonyms={}, min_score=0.3)
        self.assertEqual(res.mode, "fallback_all")
        self.assertEqual(len(res.tables), 12)

    def test_min_score_filters(self):
        tables = make_tables(12)
        res = recall_tables("门店销售额", tables, top_k=5, synonyms={}, min_score=1000)
        self.assertEqual(res.mode, "fallback_all")

    def test_multi_turn_keeps_previous_sql_tables(self):
        tables = make_tables(12)
        history = [
            {"role": "user", "content": "各门店退款情况"},
            {"role": "assistant", "content": "SELECT store_id, refund_amount FROM dws.dwd_refund"},
        ]
        res = recall_tables("那上个月呢", tables, history=history, top_k=2, synonyms={}, min_score=0.3)
        self.assertIn("dwd_refund", [n.split(".")[-1] for n in res.names])

    def test_returns_names_and_scores(self):
        tables = make_tables(12)
        res = recall_tables("门店销售额", tables, top_k=3, synonyms={})
        self.assertEqual(len(res.tables), res.used)
        self.assertEqual(len(res.names), res.used)
        self.assertEqual(len(res.scores), res.used)
        self.assertEqual(res.total, 12)


class TestHistoryHelpers(unittest.TestCase):
    def test_tables_in_sql(self):
        got = _tables_in_sql("SELECT a.x FROM dws.dws_sales_daily a JOIN dim_store b ON a.store_id = b.store_id")
        self.assertIn("dws_sales_daily", got)
        self.assertIn("dim_store", got)
        self.assertIn("dws.dws_sales_daily", got)

    def test_tables_in_sql_bad_sql_fallback(self):
        got = _tables_in_sql("SELECT * FROM dwd_refund WHERE")
        self.assertIn("dwd_refund", got)

    def test_history_context_last_two_user(self):
        history = [
            {"role": "user", "content": "第一轮"},
            {"role": "assistant", "content": "SELECT * FROM t_old"},
            {"role": "user", "content": "第二轮"},
            {"role": "assistant", "content": "SELECT * FROM t_prev"},
            {"role": "user", "content": "第三轮"},
        ]
        text, prev = _history_context("当前问题", history)
        self.assertIn("当前问题", text)
        self.assertIn("第二轮", text)
        self.assertIn("第三轮", text)
        self.assertNotIn("第一轮", text)
        self.assertIn("t_prev", prev)
        self.assertNotIn("t_old", prev)


if __name__ == "__main__":
    unittest.main()
