#!/usr/bin/env bash
# Text-to-SQL 后端冒烟测试：起 uvicorn（随机空闲端口 + 临时 SQLite 文件）+ 假 LLM 服务，
# 用 curl 逐项验证契约行为。可重复执行：每次都用全新的临时库。
#   用法： bash backend/smoke_test.sh
set -uo pipefail

BACKEND_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PY="${TTS_PY:-$BACKEND_DIR/../.venv/bin/python}"
[ -x "$PY" ] || PY="$(command -v python3)"
WORK="$(mktemp -d "${TMPDIR:-/tmp}/ttsql_smoke.XXXXXX")"
OUT="$WORK/body.json"
FENCE='```'
UV_PID=""
LLM_PID=""
PASS=0
FAIL=0

cleanup() {
  [ -n "$UV_PID" ] && kill "$UV_PID" >/dev/null 2>&1
  [ -n "$LLM_PID" ] && kill "$LLM_PID" >/dev/null 2>&1
  wait "$UV_PID" 2>/dev/null
  wait "$LLM_PID" 2>/dev/null
}
trap cleanup EXIT

section() { printf '\n\033[1m== %s\033[0m\n' "$1"; }
check() { # check <名称> <期望> <实际>
  if [ "$2" == "$3" ]; then
    PASS=$((PASS + 1)); printf '  \033[32m✓\033[0m %s\n' "$1"
  else
    FAIL=$((FAIL + 1)); printf '  \033[31m✗\033[0m %s  期望[%s] 实际[%s]\n' "$1" "$2" "$3"
  fi
}
check_true() { # check_true <名称> <条件说明> <0/1>
  if [ "$3" == "1" ]; then PASS=$((PASS + 1)); printf '  \033[32m✓\033[0m %s\n' "$1"
  else FAIL=$((FAIL + 1)); printf '  \033[31m✗\033[0m %s  (%s)\n' "$1" "$2"; fi
}

JPY='import sys, json
try:
    d = json.load(sys.stdin)
except Exception:
    print("<no-json>")
    sys.exit(0)
try:
    v = eval(sys.argv[1], {"d": d})
except Exception as e:
    print("<err:" + type(e).__name__ + ">")
    sys.exit(0)
if v is None:
    print("null")
elif isinstance(v, bool):
    print("true" if v else "false")
else:
    print(v)'

jget() { printf '%s' "$1" | "$PY" -c "$JPY" "$2"; }

# req <METHOD> <path> [json] [token]  -> 状态码；响应体写入 $BODY
req() {
  local method=$1 path=$2 body=${3:-} token=${4:-}
  local args=(-s -o "$OUT" -w "%{http_code}" -X "$method" "$BASE$path"
              -H "Content-Type: application/json" --max-time 40)
  [ -n "$body" ] && args+=(-d "$body")
  [ -n "$token" ] && args+=(-H "Authorization: Bearer $token")
  CODE="$(curl "${args[@]}")"
  BODY="$(cat "$OUT" 2>/dev/null || true)"
}

free_port() {
  "$PY" - <<'PYEOF'
import socket
s = socket.socket()
s.bind(("127.0.0.1", 0))
print(s.getsockname()[1])
s.close()
PYEOF
}

# ------------------------------------------------------------------ 启动服务
PORT="$(free_port)"
LLM_PORT="$(free_port)"
BASE="http://127.0.0.1:$PORT"
LLM_BASE="http://127.0.0.1:$LLM_PORT"

cd "$BACKEND_DIR" || exit 1
export DB_PATH="$WORK/app.db"
export JWT_SECRET="smoke-test-secret-please-change-me-0123456789abcdef"
export LLM_TIMEOUT=8
export QUERY_TIMEOUT=5
export CONNECT_TIMEOUT=3
export MAX_ROWS=1000

section "元数据 SQL 自检（假驱动 + sqlglot 解析，不连真库）"
if "$PY" "$BACKEND_DIR/selfcheck.py" >"$WORK/selfcheck.log" 2>&1; then
  check "selfcheck：元数据 SQL 语法 / 参数绑定全部通过" "0" "0"
else
  check "selfcheck：元数据 SQL 语法 / 参数绑定全部通过" "0" "1"
  tail -25 "$WORK/selfcheck.log"
fi

echo "backend : $BASE   fake-llm : $LLM_PORT   db : $DB_PATH"
"$PY" -m uvicorn app.main:app --host 127.0.0.1 --port "$PORT" --log-level warning \
  >"$WORK/uvicorn.log" 2>&1 &
UV_PID=$!
"$PY" "$BACKEND_DIR/fake_llm.py" "$LLM_PORT" >"$WORK/llm.log" 2>&1 &
LLM_PID=$!

for _ in $(seq 1 60); do
  if curl -sf --max-time 2 "$BASE/api/health" >/dev/null 2>&1; then break; fi
  sleep 0.5
done

# ------------------------------------------------------------------ 健康
section "健康检查"
req GET /api/health
check "GET /api/health 状态码" "200" "$CODE"
check "health.ok" "true" "$(jget "$BODY" 'd["ok"]')"
check "health.version" "1.0" "$(jget "$BODY" 'd["version"]')"

# ------------------------------------------------------------------ 认证
section "认证 / 注册 / 登录"
req POST /api/auth/register '{"username":"alice","password":"pass1234"}'
check "注册 alice" "200" "$CODE"
ALICE="$(jget "$BODY" 'd["token"]')"
check "注册返回 token" "1" "$([ ${#ALICE} -gt 20 ] && echo 1 || echo 0)"
check "首个用户 role=admin" "admin" "$(jget "$BODY" 'd["user"]["role"]')"
check "响应不回传 password" "null" "$(jget "$BODY" '"x" if "password" in d["user"] else "null"')"

req POST /api/auth/register '{"username":"bob","password":"pass1234"}'
check "注册 bob" "200" "$CODE"
BOB="$(jget "$BODY" 'd["token"]')"
check "第二个用户 role=user" "user" "$(jget "$BODY" 'd["user"]["role"]')"

req POST /api/auth/register '{"username":"alice","password":"pass1234"}'
check "重名 409" "409" "$CODE"
check "重名中文提示" "该用户名已被注册，请直接登录" "$(jget "$BODY" 'd["detail"]')"

req POST /api/auth/register '{"username":"carol","password":"123"}'
check "短密码 400" "400" "$CODE"
check "短密码中文提示" "1" "$(printf '%s' "$BODY" | grep -q '密码长度至少' && echo 1 || echo 0)"

req POST /api/auth/login '{"username":"alice","password":"wrong-pass"}'
check "错误密码 401" "401" "$CODE"
check "登录失败提示" "用户不存在或密码错误" "$(jget "$BODY" 'd["detail"]')"

req POST /api/auth/login '{"username":"alice","password":"pass1234"}'
check "登录成功" "200" "$CODE"
ALICE="$(jget "$BODY" 'd["token"]')"

req GET /api/auth/me '' "$ALICE"
check "GET /api/auth/me" "alice" "$(jget "$BODY" 'd["user"]["username"]')"

req GET /api/datasources
check "无 token → 401" "401" "$CODE"
check "401 中文提示" "未登录或登录已过期" "$(jget "$BODY" 'd["detail"]')"

req GET /api/datasources '' 'not.a.jwt'
check "坏 token → 401" "401" "$CODE"

# ------------------------------------------------------------------ 数据源
section "数据源 CRUD / 测试 / 启停"
req POST /api/datasources '{"name":"假MySQL","db_type":"mysql","env":"dev","host":"127.0.0.1","port":13306,"default_database":"dwd","db_user":"root","password":"fakepw"}' "$ALICE"
check "创建数据源" "200" "$CODE"
DS1="$(jget "$BODY" 'd["id"]')"
check "响应不含 password" "1" "$(printf '%s' "$BODY" | grep -q 'password' && echo 0 || echo 1)"
check "db_user 回显" "root" "$(jget "$BODY" 'd["db_user"]')"

req POST /api/datasources '{"name":"假PG","db_type":"postgresql","env":"test","host":"127.0.0.1","port":15432,"default_database":"dw","db_user":"pg","password":"fakepw"}' "$ALICE"
check "创建第二个数据源" "200" "$CODE"
DS2="$(jget "$BODY" 'd["id"]')"

req POST /api/datasources '{"name":"假MySQL","db_type":"mysql","host":"127.0.0.1"}' "$ALICE"
check "数据源重名 409" "409" "$CODE"

req POST /api/datasources '{"name":"坏类型","db_type":"oracle","host":"h"}' "$ALICE"
check "非法 db_type → 400" "400" "$CODE"

req POST "/api/datasources/$DS1/test" '' "$ALICE"
check "test 假 host → 200（非 500）" "200" "$CODE"
check "test ok=false" "false" "$(jget "$BODY" 'd["ok"]')"
check "test 有中文 msg" "1" "$([ ${#BODY} -gt 20 ] && echo 1 || echo 0)"

req GET /api/datasources '' "$ALICE"
check "test 后 status=error" "error" "$(jget "$BODY" 'd[0]["status"]')"
check "test 后 last_test_at 非空" "false" "$(jget "$BODY" 'd[0]["last_test_at"] is None')"

req POST "/api/datasources/$DS1/toggle" '' "$ALICE"
check "toggle：error 态一键恢复 active" "active" "$(jget "$BODY" 'd["status"]')"
req POST "/api/datasources/$DS1/toggle" '' "$ALICE"
check "toggle → disabled" "disabled" "$(jget "$BODY" 'd["status"]')"
req POST "/api/datasources/$DS1/toggle" '' "$ALICE"
check "再 toggle → active" "active" "$(jget "$BODY" 'd["status"]')"

req PUT "/api/datasources/$DS1" '{"name":"假MySQL","db_type":"mysql","env":"prod","host":"127.0.0.1","port":13306,"default_database":"dwd","db_user":"root"}' "$ALICE"
check "PUT 不带 password 也可改" "prod" "$(jget "$BODY" 'd["env"]')"

req GET /api/datasources '' "$BOB"
check "bob 看不到 alice 的数据源（owner 隔离）" "0" "$(jget "$BODY" 'len(d)')"
req DELETE "/api/datasources/$DS1" '' "$BOB"
check "bob 删 alice 数据源 → 404" "404" "$CODE"

# ------------------------------------------------------------------ 元数据
section "元数据（白名单 + 假 host 不 500）"
req GET "/api/datasources/$DS1/meta/databases" '' "$ALICE"
check "meta/databases 假 host → 400（非 500）" "400" "$CODE"
req GET "/api/datasources/$DS1/meta/tables?db=dwd" '' "$ALICE"
check "meta/tables 假 host → 400（非 500）" "400" "$CODE"
req GET "/api/datasources/$DS1/meta/tables?db=information_schema%3Bdrop" '' "$ALICE"
check "非法库名 → 400" "400" "$CODE"
req GET "/api/datasources/$DS1/meta/ddl?db=dwd&table=t%60;drop" '' "$ALICE"
check "非法表名 → 400" "400" "$CODE"
req GET "/api/datasources/$DS1/meta/ddl" '' "$ALICE"
check "缺 table 参数 → 400" "400" "$CODE"

# ------------------------------------------------------------------ Schema 表
section "Schema 表注册（bulk upsert / A2 唯一键 / A1 meta）"
req POST /api/schema/tables/bulk '{"tables":[
  {"db_type":"mysql","db":"dwd","name":"orders","desc":"订单表","fields":["order_id BIGINT COMMENT \u0027订单ID\u0027","amount DECIMAL(18,2)"],"source":"ddl","raw_ddl":"CREATE TABLE orders(...)"},
  {"db_type":"mysql","db":"dwd","name":"users","desc":"用户表","fields":["user_id BIGINT"],"source":"ddl"}]}' "$ALICE"
check "bulk 写入 2 张 ddl 表" "2" "$(jget "$BODY" 'len(d)')"
check "fields 为字符串数组" "order_id BIGINT COMMENT '订单ID'" "$(jget "$BODY" 'd[0]["fields"][0]')"

req POST /api/schema/tables/bulk '{"tables":[
  {"db_type":"mysql","db":"dwd","name":"orders","desc":"订单表改","fields":["order_id BIGINT"],"source":"ddl"}]}' "$ALICE"
check "同键再 bulk → 仍 1 行（upsert 生效）" "订单表改" "$(jget "$BODY" 'd[0]["desc"]')"
req GET /api/schema/tables '' "$ALICE"
check "本人表总数仍为 2" "2" "$(jget "$BODY" 'len(d)')"

# A2：source=remote 按 datasource_id 区分，同名 db.name 可并存
req POST /api/schema/tables/bulk '{"tables":[
  {"db_type":"mysql","db":"dwd","name":"orders","desc":"来自MySQL","fields":["a INT"],"source":"remote","datasource_id":'"$DS1"',"meta":{"datasourceId":'"$DS1"',"hasUpdate":true}},
  {"db_type":"postgresql","db":"dw","name":"orders","desc":"来自PG","fields":["b INT"],"source":"remote","datasource_id":'"$DS2"',"meta":{"datasourceId":'"$DS2"',"autoUpdateEnabled":false}},
  {"db_type":"mysql","db":"dwd","name":"orders","desc":"来自MySQL(覆盖)","fields":["a INT"],"source":"remote","datasource_id":'"$DS1"'}]}' "$ALICE"
check "remote 同名表按数据源区分（返回 3 条）" "3" "$(jget "$BODY" 'len(d)')"
req GET /api/schema/tables '' "$ALICE"
check "总表数 = 2 ddl + 2 remote" "4" "$(jget "$BODY" 'len(d)')"
check "同数据源 remote 只保留 1 行" "来自MySQL(覆盖)" "$(jget "$BODY" '[t["desc"] for t in d if t["source"]=="remote" and t["datasource_id"]=='"$DS1"'][0]')"
check "A1 meta 已落库" "true" "$(jget "$BODY" '[t["meta"]["hasUpdate"] for t in d if t["datasource_id"]=='"$DS1"' and t["source"]=="remote"][0]')"

TID="$(jget "$BODY" 'd[0]["id"]')"
req PUT "/api/schema/tables/$TID" '{"desc":"手改备注","fields":["x STRING"],"meta":{"lastSyncedAt":"2026-12-21T00:00:00Z"}}' "$ALICE"
check "PUT 改 desc" "手改备注" "$(jget "$BODY" 'd["desc"]')"
check "PUT 改 fields" "x STRING" "$(jget "$BODY" 'd["fields"][0]')"
check "A1 PUT 改 meta" "2026-12-21T00:00:00Z" "$(jget "$BODY" 'd["meta"]["lastSyncedAt"]')"
req PUT "/api/schema/tables/$TID" '{"db_type":"doris"}' "$ALICE"
check "A1 PUT 改 db_type" "doris" "$(jget "$BODY" 'd["db_type"]')"

req GET /api/schema/tables '' "$BOB"
check "bob 看不到 alice 的表（owner 隔离）" "0" "$(jget "$BODY" 'len(d)')"
req DELETE "/api/schema/tables/$TID" '' "$BOB"
check "bob 删 alice 的表 → 404" "404" "$CODE"

# ------------------------------------------------------------------ 模型后台
section "模型后台（api_key 不回显 / A3 即席测试）"
req POST /api/models '{"name":"假GPT","provider":"openai","endpoint":"'"$LLM_BASE"'/v1","remote_name":"fake-model","api_key":"sk-secret-123","temperature":0.1,"shared":false}' "$ALICE"
check "创建模型" "200" "$CODE"
MID="$(jget "$BODY" 'd["id"]')"
check "api_key 不回显" "1" "$(printf '%s' "$BODY" | grep -q 'api_key\|sk-secret' && echo 0 || echo 1)"
check "has_key=true" "true" "$(jget "$BODY" 'd["has_key"]')"
check "owner 为用户名" "alice" "$(jget "$BODY" 'd["owner"]')"
check "temperature 生效" "0.1" "$(jget "$BODY" 'd["temperature"]')"

req POST /api/models '{"name":"死链路","provider":"openai","endpoint":"http://127.0.0.1:1/v1","remote_name":"dead-model","api_key":"sk-x"}' "$ALICE"
DEAD_ID="$(jget "$BODY" 'd["id"]')"

req GET /api/models '' "$ALICE"
check "本人可见 2 个模型" "2" "$(jget "$BODY" 'len(d)')"
req GET /api/models '' "$BOB"
check "bob 看不到未共享模型" "0" "$(jget "$BODY" 'len(d)')"

req PUT "/api/models/$MID" '{"name":"假GPT","provider":"openai","endpoint":"'"$LLM_BASE"'/v1","remote_name":"fake-model","shared":true}' "$ALICE"
check "设为共享" "true" "$(jget "$BODY" 'd["shared"]')"
req GET /api/models '' "$BOB"
check "bob 可见共享模型" "1" "$(jget "$BODY" 'len(d)')"
check "共享模型 owner 显示 alice" "alice" "$(jget "$BODY" 'd[0]["owner"]')"
req PUT "/api/models/$MID" '{"shared":false}' "$ALICE"
check "契约：shared 可单独改（不带其它字段）" "false" "$(jget "$BODY" 'd["shared"]')"
check "单改 shared 不会清空 endpoint" "1" "$(printf '%s' "$BODY" | grep -q "127.0.0.1:$LLM_PORT" && echo 1 || echo 0)"
check "单改 shared 不会清空 name" "假GPT" "$(jget "$BODY" 'd["name"]')"
req PUT "/api/models/$MID" '{"api_key":""}' "$ALICE"
check "PUT 空 api_key = 不修改 key" "true" "$(jget "$BODY" 'd["has_key"]')"
req PUT "/api/models/$MID" '{"shared":true}' "$ALICE"
req PUT "/api/models/$MID" '{"name":"劫持","provider":"x","endpoint":"http://evil","remote_name":"y"}' "$BOB"
check "bob 改他人共享模型 → 403" "403" "$CODE"
req DELETE "/api/models/$MID" '' "$BOB"
check "bob 删他人共享模型 → 403" "403" "$CODE"

req POST "/api/models/$MID/test" '' "$ALICE"
check "已保存模型测试 ok=true" "true" "$(jget "$BODY" 'd["ok"]')"
req POST "/api/models/$DEAD_ID/test" '' "$ALICE"
check "死链路测试 ok=false（非 500）" "false" "$(jget "$BODY" 'd["ok"]')"

req POST /api/models/test '{"endpoint":"'"$LLM_BASE"'/v1","api_key":"sk-x","remote_name":"adhoc"}' "$ALICE"
check "A3 即席测试 ok=true" "true" "$(jget "$BODY" 'd["ok"]')"
req POST /api/models/test '{"endpoint":"http://127.0.0.1:1/v1","api_key":"sk-x"}' "$ALICE"
check "A3 即席测试假 endpoint ok=false" "false" "$(jget "$BODY" 'd["ok"]')"
req POST /api/models/test '{"endpoint":""}' "$ALICE"
check "A3 空 endpoint → 400" "400" "$CODE"

# ------------------------------------------------------------------ 提示词
section "提示词模板"
req GET /api/settings/prompt '' "$ALICE"
check "无自定义时 template=null" "null" "$(jget "$BODY" 'd["template"]')"
req PUT /api/settings/prompt '{"template":"请根据 {schema} 回答 {question}"}' "$ALICE"
check "PUT 模板" "1" "$(printf '%s' "$BODY" | grep -q '请根据' && echo 1 || echo 0)"
req GET /api/settings/prompt '' "$ALICE"
check "GET 模板" "请根据 {schema} 回答 {question}" "$(jget "$BODY" 'd["template"]')"
req DELETE /api/settings/prompt '' "$ALICE"
check "DELETE 恢复默认" "null" "$(jget "$BODY" 'd["template"]')"

# ------------------------------------------------------------------ SQL 生成
section "SQL 生成（成功 / 失败均 200）"
req POST /api/chat/generate '{"model_id":'"$MID"',"question":"查一下金额大于100的订单","history":[{"role":"user","content":"你好"},{"role":"assistant","content":"你好，我可以帮你写 SQL"}],"table_ids":[]}' "$ALICE"
check "generate 成功 200" "200" "$CODE"
check "source=remote" "remote" "$(jget "$BODY" 'd["source"]')"
check "剥掉代码围栏" "SELECT" "$(jget "$BODY" 'd["sql"][:6]')"
check "无残留围栏" "1" "$(printf '%s' "$BODY" | grep -q "$FENCE" && echo 0 || echo 1)"
check "tokens 来自 usage" "42" "$(jget "$BODY" 'd["tokens"]')"
check "model_name 回显" "fake-model" "$(jget "$BODY" 'd["model_name"]')"

req POST /api/chat/generate '{"model_id":'"$MID"',"question":"再查一次"}' "$ALICE"
check "省略 table_ids 仍可生成（A4）" "remote" "$(jget "$BODY" 'd["source"]')"

req POST /api/chat/generate '{"model_id":'"$DEAD_ID"',"question":"随便查"}' "$ALICE"
check "假 endpoint → 200（非 500）" "200" "$CODE"
check "失败 source=error" "error" "$(jget "$BODY" 'd["source"]')"
check "失败 sql 为注释" "1" "$(jget "$BODY" '1 if str(d["sql"]).startswith("--") else 0')"
check "失败带中文 error" "1" "$([ ${#BODY} -gt 40 ] && echo 1 || echo 0)"
check "失败 tokens=0" "0" "$(jget "$BODY" 'd["tokens"]')"

req POST /api/chat/generate '{"model_id":999999,"question":"查"}' "$ALICE"
check "不存在的模型 → 200 + source=error" "error" "$(jget "$BODY" 'd["source"]')"

req POST /api/chat/generate '{"model_id":'"$MID"',"question":"   "}' "$ALICE"
check "空问题 → 200 + source=error" "error" "$(jget "$BODY" 'd["source"]')"

# ------------------------------------------------------------------ 历史
section "查询历史与共享偏好（A5 / A6）"
req GET /api/history '' "$ALICE"
check "personal 有 2 条成功记录" "2" "$(jget "$BODY" 'len(d)')"
check "history 字段 owner" "alice" "$(jget "$BODY" 'd[0]["owner"]')"
check "A6 shared 默认 false" "false" "$(jget "$BODY" 'd[0]["shared"]')"
req GET '/api/history?scope=shared' '' "$ALICE"
check "未开共享时 shared 视图为空" "0" "$(jget "$BODY" 'len(d)')"

req PUT /api/history/shared '{"shared":true}' "$ALICE"
check "A5 PUT 共享偏好" "true" "$(jget "$BODY" 'd["shared"]')"
req GET /api/history/shared '' "$ALICE"
check "A5 GET 共享偏好" "true" "$(jget "$BODY" 'd["shared"]')"

req POST /api/chat/generate '{"model_id":'"$MID"',"question":"共享这条"}' "$ALICE"
check "开启偏好后新生成 source=remote" "remote" "$(jget "$BODY" 'd["source"]')"
req GET '/api/history?scope=shared' '' "$ALICE"
check "shared 视图含 1 条" "1" "$(jget "$BODY" 'len(d)')"
check "A6 生成时快照 shared=true" "true" "$(jget "$BODY" 'd[0]["shared"]')"
req GET '/api/history?scope=shared' '' "$BOB"
check "bob 可见他人共享历史" "1" "$(jget "$BODY" 'len(d)')"
req GET /api/history '' "$BOB"
check "bob personal 仍为空（隔离）" "0" "$(jget "$BODY" 'len(d)')"

req DELETE /api/history '' "$BOB"
check "bob 清历史删掉 0 条" "0" "$(jget "$BODY" 'd["deleted"]')"
req DELETE /api/history '' "$ALICE"
check "alice 清本人历史" "3" "$(jget "$BODY" 'd["deleted"]')"
req GET /api/history '' "$ALICE"
check "清空后为空" "0" "$(jget "$BODY" 'len(d)')"

# ------------------------------------------------------------------ SQL 执行护栏
section "SQL 执行护栏（400 拒绝 / 200 业务错）"
req POST /api/sql/execute '{"datasource_id":'"$DS1"',"db":"dwd","sql":"UPDATE orders SET amount=0"}' "$ALICE"
check "UPDATE → 400" "400" "$CODE"
check "拒绝理由中文" "1" "$(printf '%s' "$BODY" | grep -q '只读查询' && echo 1 || echo 0)"
req POST /api/sql/execute '{"datasource_id":'"$DS1"',"sql":"DELETE FROM orders"}' "$ALICE"
check "DELETE → 400" "400" "$CODE"
req POST /api/sql/execute '{"datasource_id":'"$DS1"',"sql":"DROP TABLE orders"}' "$ALICE"
check "DROP → 400" "400" "$CODE"
req POST /api/sql/execute '{"datasource_id":'"$DS1"',"sql":"INSERT INTO orders VALUES (1)"}' "$ALICE"
check "INSERT → 400" "400" "$CODE"
req POST /api/sql/execute '{"datasource_id":'"$DS1"',"sql":"SELECT 1; DROP TABLE users; --"}' "$ALICE"
check "多语句 → 400" "400" "$CODE"
req POST /api/sql/execute "{\"datasource_id\":$DS1,\"sql\":\"'; DROP TABLE users; --\"}" "$ALICE"
check "注入串 → 400" "400" "$CODE"
req POST /api/sql/execute '{"datasource_id":'"$DS1"',"sql":"SELECT * FROM t WHERE a=1 INTO OUTFILE \"/tmp/x\""}' "$ALICE"
check "INTO OUTFILE → 400" "400" "$CODE"
req POST /api/sql/execute '{"datasource_id":'"$DS1"',"sql":"SELECT @a"}' "$ALICE"
check "用户变量 → 400" "400" "$CODE"
req POST /api/sql/execute '{"datasource_id":'"$DS1"',"sql":"SELECT sleep(30)"}' "$ALICE"
check "危险函数 sleep → 400" "400" "$CODE"
req POST /api/sql/execute '{"datasource_id":'"$DS1"',"sql":"SELECT load_file(\"/etc/passwd\")"}' "$ALICE"
check "危险函数 load_file → 400" "400" "$CODE"
req POST /api/sql/execute '{"datasource_id":'"$DS1"',"sql":"SHOW TABLES"}' "$ALICE"
check "SHOW → 400" "400" "$CODE"
req POST /api/sql/execute '{"datasource_id":'"$DS1"',"sql":""}' "$ALICE"
check "空 SQL → 400" "400" "$CODE"
req POST /api/sql/execute '{"datasource_id":'"$DS1"',"db":"dwd;drop","sql":"SELECT 1"}' "$ALICE"
check "非法 db 名 → 400" "400" "$CODE"
req POST /api/sql/execute '{"datasource_id":999999,"sql":"SELECT 1"}' "$ALICE"
check "数据源不存在 → 404" "404" "$CODE"
req POST /api/sql/execute '{"datasource_id":'"$DS1"',"sql":"SELECT * FROM orders LIMIT 5"}' "$BOB"
check "bob 用 alice 的数据源 → 404" "404" "$CODE"

req POST /api/sql/execute '{"datasource_id":'"$DS1"',"db":"dwd","sql":"SELECT * FROM orders"}' "$ALICE"
check "合法 SELECT 打假 host → 200 + error（非 500）" "200" "$CODE"
check "返回 error 字段" "1" "$(jget "$BODY" '1 if "error" in d else 0')"

# ------------------------------------------------------------------ 用量 / 用户管理
section "Token 用量与用户管理"
req GET /api/usage/tokens '' "$ALICE"
check "用量按模型聚合" "fake-model" "$(jget "$BODY" 'd[0]["model_name"]')"
check "calls=3（3 次成功生成）" "3" "$(jget "$BODY" 'd[0]["calls"]')"
check "total_tokens=126" "126" "$(jget "$BODY" 'd[0]["total_tokens"]')"
req GET /api/usage/tokens '' "$BOB"
check "bob 用量为空（隔离）" "0" "$(jget "$BODY" 'len(d)')"

req GET /api/users '' "$ALICE"
check "admin 可列用户" "2" "$(jget "$BODY" 'len(d)')"
req GET /api/users '' "$BOB"
check "普通用户列用户 → 403" "403" "$CODE"
req DELETE /api/users/1 '' "$ALICE"
check "不能删自己 → 400" "400" "$CODE"
req DELETE /api/users/999 '' "$ALICE"
check "删不存在用户 → 404" "404" "$CODE"
req POST /api/auth/register '{"username":"dave","password":"pass1234"}'
req GET /api/users '' "$ALICE"
check "新注册用户 role=user" "user" "$(jget "$BODY" 'd[2]["role"]')"
DAVE_ID="$(jget "$BODY" 'd[2]["id"]')"
req DELETE "/api/users/$DAVE_ID" '' "$ALICE"
check "admin 删用户 ok" "true" "$(jget "$BODY" 'd["ok"]')"

# ------------------------------------------------------------------ Schema 清理
section "Schema 清理（source 过滤）"
req GET /api/schema/tables '' "$ALICE"
BEFORE="$(jget "$BODY" 'len(d)')"
req DELETE "/api/schema/tables?source=ddl" '' "$ALICE"
check "清 ddl 表删除 2 条" "2" "$(jget "$BODY" 'd["deleted"]')"
req GET /api/schema/tables '' "$ALICE"
check "剩余 2 条 remote" "2" "$(jget "$BODY" 'len(d)')"
req DELETE "/api/schema/tables" '' "$ALICE"
check "缺省清全部" "2" "$(jget "$BODY" 'd["deleted"]')"

# ------------------------------------------------------------------ 汇总
section "汇总"
printf '通过 %d 项，失败 %d 项\n' "$PASS" "$FAIL"
if [ "$FAIL" -ne 0 ]; then
  echo "--- uvicorn 日志尾部 ---"
  tail -30 "$WORK/uvicorn.log" 2>/dev/null
  echo "临时目录：$WORK"
  exit 1
fi
echo "全部通过 ✅  （临时目录：$WORK）"
exit 0
