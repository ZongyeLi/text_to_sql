"""OpenAI 兼容 LLM 调用（同步；由路由经 anyio.to_thread 调用）。"""
from typing import Any

import httpx

from .config import settings


class LLMError(Exception):
    """LLM 调用失败（中文消息，调用方转 source:"error"）。"""


def chat_url(endpoint: str) -> str:
    e = (endpoint or "").strip().rstrip("/")
    if not e:
        raise LLMError("模型服务地址（endpoint）未配置")
    if not e.lower().startswith(("http://", "https://")):
        e = "https://" + e
    low = e.lower()
    if low.endswith("/chat/completions"):
        return e
    path = e.split("://", 1)[1]
    # 只到主机（如 https://api.xxx.com）时补 /v1
    if "/" not in path:
        return e + "/v1/chat/completions"
    if low.endswith("/v1"):
        return e + "/chat/completions"
    return e + "/chat/completions"


def chat_completion(
    *,
    endpoint: str,
    api_key: str = "",
    remote_name: str = "",
    messages: list[dict],
    temperature: float = 0.2,
    max_tokens: int | None = None,
    timeout: int | None = None,
) -> dict[str, Any]:
    """返回 {"content": str, "tokens": int}；失败抛 LLMError。"""
    url = chat_url(endpoint)
    payload: dict[str, Any] = {
        "model": remote_name or "gpt-3.5-turbo",
        "messages": messages,
        "temperature": temperature,
        "stream": False,
    }
    if max_tokens:
        payload["max_tokens"] = max_tokens

    headers = {"Content-Type": "application/json"}
    if api_key:
        headers["Authorization"] = f"Bearer {api_key}"

    sec = int(timeout if timeout else settings.llm_timeout)
    client_timeout = httpx.Timeout(sec, connect=min(15, sec))
    try:
        with httpx.Client(timeout=client_timeout, follow_redirects=True) as client:
            resp = client.post(url, json=payload, headers=headers)
    except httpx.TimeoutException as e:
        raise LLMError(f"模型服务请求超时（{sec}s），请稍后重试或换个小点的模型") from e
    except httpx.HTTPError as e:
        raise LLMError(f"无法连接模型服务：{str(e)[:160] or e.__class__.__name__}") from e

    if resp.status_code >= 400:
        body = ""
        try:
            body = resp.text[:200]
        except Exception:  # pragma: no cover
            pass
        raise LLMError(f"模型服务返回 HTTP {resp.status_code}：{body}")

    try:
        data = resp.json()
    except Exception as e:
        raise LLMError("模型服务返回内容不是合法 JSON") from e

    if not isinstance(data, dict):
        raise LLMError("模型服务返回格式不正确")
    if data.get("error"):
        err = data["error"]
        msg = err.get("message") if isinstance(err, dict) else str(err)
        raise LLMError(f"模型服务报错：{str(msg)[:200]}")

    choices = data.get("choices") or []
    if not choices:
        raise LLMError("模型服务未返回生成内容")
    first = choices[0] if isinstance(choices[0], dict) else {}
    msg = first.get("message") or {}
    content = msg.get("content")
    if content is None:
        content = first.get("text")
    if content is None:
        raise LLMError("模型服务返回内容为空")

    tokens = 0
    usage = data.get("usage") or {}
    if isinstance(usage, dict):
        for k in ("total_tokens", "completion_tokens"):
            v = usage.get(k)
            if isinstance(v, (int, float)) and v:
                tokens = int(v)
                break
    return {"content": str(content), "tokens": tokens}


def test_model_config(endpoint: str, api_key: str = "", remote_name: str = "") -> tuple[bool, str]:
    """真实调用一次（messages=[{"role":"user","content":"hi"}], max_tokens=5）。"""
    try:
        res = chat_completion(
            endpoint=endpoint,
            api_key=api_key,
            remote_name=remote_name,
            messages=[{"role": "user", "content": "hi"}],
            temperature=0.0,
            max_tokens=5,
        )
        preview = (res.get("content") or "").strip().replace("\n", " ")[:40]
        return True, f"连接成功{('，模型回复：' + preview) if preview else ''}"
    except LLMError as e:
        return False, str(e)
