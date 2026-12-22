#!/usr/bin/env python3
"""最小 OpenAI 兼容假服务：供 smoke_test 验证 /api/chat/generate 成功路径。

用法：python fake_llm.py <port>
返回固定 SQL（带 ```sql 围栏）与 usage.total_tokens，用于校验剥围栏、tokens 与历史记录。
"""
import json
import sys
from http.server import BaseHTTPRequestHandler, HTTPServer

REPLY = "```sql\nSELECT order_id, amount FROM dwd.orders WHERE amount > 100 ORDER BY amount DESC;\n```"


class Handler(BaseHTTPRequestHandler):
    def do_POST(self):  # noqa: N802
        length = int(self.headers.get("Content-Length") or 0)
        raw = self.rfile.read(length) if length else b"{}"
        try:
            body = json.loads(raw.decode("utf-8") or "{}")
        except Exception:
            body = {}
        if body.get("model") == "boom":  # 特殊模型名：模拟模型报错
            payload = {"error": {"message": "model boom"}}
            code = 400
        else:
            payload = {
                "id": "chatcmpl-fake",
                "object": "chat.completion",
                "model": body.get("model", "fake"),
                "choices": [
                    {
                        "index": 0,
                        "message": {"role": "assistant", "content": REPLY},
                        "finish_reason": "stop",
                    }
                ],
                "usage": {"prompt_tokens": 22, "completion_tokens": 20, "total_tokens": 42},
            }
            code = 200
        data = json.dumps(payload).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def log_message(self, *args):  # 静音
        pass


def main() -> None:
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 0
    HTTPServer(("127.0.0.1", port), Handler).serve_forever()


if __name__ == "__main__":
    main()
