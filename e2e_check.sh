#!/usr/bin/env bash
set -u
# 被测地址：默认本地 vite（/api 代理到后端），可用环境变量指向其他环境
B=${T2SQL_BASE:-http://127.0.0.1:8080/api}
U="e2e_$RANDOM$RANDOM"

T=$(curl -s -m 10 -X POST $B/auth/register -H 'Content-Type: application/json' \
  -d "{\"username\":\"$U\",\"password\":\"pass123456\"}" \
  | python3 -c 'import sys,json;print(json.load(sys.stdin)["token"])')
echo "token-ok=${T:0:12}..."
AUTH="Authorization: Bearer $T"

DS=$(curl -s -m 10 -X POST $B/datasources -H "$AUTH" -H 'Content-Type: application/json' \
  -d '{"name":"假Doris","db_type":"doris","env":"dev","host":"127.0.0.1","port":13306,"default_database":"dwd","db_user":"ro","password":"x"}')
DSID=$(echo "$DS" | python3 -c 'import sys,json;print(json.load(sys.stdin)["id"])')
echo "ds-id=$DSID pwd-leak=$(echo "$DS" | grep -q '"password"' && echo YES || echo no)"

cat > /tmp/bulk.json <<'EOF'
{"tables":[{"db":"dwd","name":"orders","db_type":"doris","source":"ddl","desc":"订单表",
  "fields":["id BIGINT COMMENT '订单ID'","amount DECIMAL(18,2) COMMENT '金额'"]}]}
EOF
echo "bulk: $(curl -s -m 10 -X POST $B/schema/tables/bulk -H "$AUTH" -H 'Content-Type: application/json' -d @/tmp/bulk.json | head -c 160)"
echo "tables: $(curl -s -m 10 $B/schema/tables -H "$AUTH" | python3 -c 'import sys,json;d=json.load(sys.stdin);print(len(d),[t["name"] for t in d])')"

M=$(curl -s -m 10 -X POST $B/models -H "$AUTH" -H 'Content-Type: application/json' \
  -d '{"name":"假模型","provider":"openai","endpoint":"http://127.0.0.1:9/v1","remote_name":"fake-m","is_default":true}')
MID=$(echo "$M" | python3 -c 'import sys,json;print(json.load(sys.stdin)["id"])')

cat > /tmp/chat.json <<EOF
{"question":"查订单总额","model_id":$MID}
EOF
curl -s -m 25 -X POST $B/chat/generate -H "$AUTH" -H 'Content-Type: application/json' -d @/tmp/chat.json \
  | python3 -c 'import sys,json;d=json.load(sys.stdin);print("chat:",d.get("source"),"| sql:",repr(d.get("sql","")[:25]),"| tokens:",d.get("tokens"))'

curl -s -m 10 -o /dev/null -w 'execute-UPDATE=%{http_code}\n' -X POST $B/sql/execute -H "$AUTH" -H 'Content-Type: application/json' \
  -d "{\"datasource_id\":$DSID,\"db\":\"dwd\",\"sql\":\"UPDATE orders SET amount=1\"}"

cat > /tmp/exec.json <<EOF
{"datasource_id":$DSID,"db":"dwd","sql":"SELECT id, amount FROM orders LIMIT 5"}
EOF
echo "exec-select: $(curl -s -m 15 -X POST $B/sql/execute -H "$AUTH" -H 'Content-Type: application/json' -d @/tmp/exec.json | head -c 150)"

echo "history: $(curl -s -m 10 $B/history -H "$AUTH" | head -c 200)"
echo "usage: $(curl -s -m 10 $B/usage/tokens -H "$AUTH")"
