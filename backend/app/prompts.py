"""提示词相关常量（内置默认模板）。"""

# 内置默认 System 提示词模板，{schema} / {question} 由服务端注入
DEFAULT_TEMPLATE = (
    "你是资深数仓工程师，根据 {schema} 把用户问题 {question} 转成一条可直接执行的只读 SQL；"
    "只输出一条 SQL 语句本身，不要解释；表名/列名必须来自给定 schema。"
)
