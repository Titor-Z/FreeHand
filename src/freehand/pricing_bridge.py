"""FreeHand-Custom 计价器桥接（本地加载层）。

集中放置插件体系对官方运行时的全部新增逻辑，官方文件只保留 [freehand-plugins hook] 一行调用：
- external_pricing(): 读取计价器发布的 ~/.FreeHand/pricing.json（按连接 id + 模型名命中，mtime 缓存）；
- published_currency(): 读取同一文件根上的 currency.symbol，作为全局费用显示符号（默认 $）；
- serve_plugin_asset() / ticket_scope_allowed() / ticket_allows_plugin(): 插件界面静态资源与一次性票据。

说明与上游合并流程见 FreeHand-Custom/docs/UPSTREAM.md。
"""
from __future__ import annotations

import json
import os
import re
from typing import Any

from freehand.runtime import osutil

# 计价器发布文件的固定位置（用户主目录下的 .FreeHand）。
PUBLISH_FILENAME = "pricing.json"
PUBLISH_DIRNAME = ".FreeHand"
SCHEMA = "freehand-pricing/1"
PLUGIN_ASSET_SCOPE = re.compile(r"/api/plugins/[a-z0-9][a-z0-9-]*/ui/[A-Za-z0-9_.-]+")

# 发布价格表缓存：路径、修改时间（纳秒）与 (连接 id, 模型名) 到每 token 单价的映射。
_PRICING_TABLE_CACHE: dict[str, Any] = {"path": None, "mtime_ns": None, "entries": {}}
# 发布货币缓存：路径、修改时间（纳秒）与显示符号。
_CURRENCY_CACHE: dict[str, Any] = {"path": None, "mtime_ns": None, "symbol": "$", "code": "USD"}


def publish_path() -> str:
    """计价器发布文件的绝对路径：~/.FreeHand/pricing.json。"""
    return os.path.join(os.path.expanduser("~"), PUBLISH_DIRNAME, PUBLISH_FILENAME)


def external_pricing(cfg: dict[str, Any]) -> dict[str, Any] | None:
    """Per-token pricing published by a pricing plugin at ~/.FreeHand/pricing.json, keyed by connection id and model.

    The file is global: every conversation using the same configured connection and model gets the same rate.
    It is re-read only when its modification time changes; a missing or malformed file falls back silently.
    """
    connection = str(cfg.get("connection_id") or "")
    model = str(cfg.get("model") or "")
    if not connection or not model:
        return None
    path = publish_path()
    try:
        mtime_ns = os.stat(path).st_mtime_ns
    except OSError:
        return None
    cache = _PRICING_TABLE_CACHE
    if cache["path"] != path or cache["mtime_ns"] != mtime_ns:
        entries: dict[tuple[str, str], dict[str, float]] = {}
        try:
            data = json.loads(osutil.read_text(path))
            if isinstance(data, dict) and data.get("schema") == SCHEMA:
                for entry in data.get("entries") or []:
                    if not isinstance(entry, dict):
                        continue
                    provider, name, pricing = entry.get("provider"), entry.get("model"), entry.get("pricing")
                    if not isinstance(provider, str) or not isinstance(name, str) or not isinstance(pricing, dict):
                        continue
                    try:
                        entries[(provider, name)] = {key: float(pricing[key]) for key in
                                                     ("input", "cached_input", "cache_write", "output")}
                    except (KeyError, TypeError, ValueError):
                        continue
        except (OSError, ValueError):
            entries = {}
        cache.update(path=path, mtime_ns=mtime_ns, entries=entries)
    return cache["entries"].get((connection, model))


def published_currency() -> str:
    """Cost display symbol published by the pricing plugin in ~/.FreeHand/pricing.json; defaults to $."""
    path = publish_path()
    try:
        mtime_ns = os.stat(path).st_mtime_ns
    except OSError:
        return "$"
    cache = _CURRENCY_CACHE
    if cache["path"] != path or cache["mtime_ns"] != mtime_ns:
        symbol, code = "$", "USD"
        try:
            data = json.loads(osutil.read_text(path))
            currency = data.get("currency") if isinstance(data, dict) and data.get("schema") == SCHEMA else None
            if isinstance(currency, dict) and isinstance(currency.get("symbol"), str) and currency["symbol"]:
                symbol = currency["symbol"]
                if isinstance(currency.get("code"), str) and currency["code"]:
                    code = currency["code"]
        except (OSError, ValueError):
            pass
        cache.update(path=path, mtime_ns=mtime_ns, symbol=symbol, code=code)
    return cache["symbol"]


def published_currency_code() -> str:
    """Cost display currency code published with the symbol (USD when none); defaults to USD."""
    published_currency()
    return _CURRENCY_CACHE["code"]


def _rates_for(cfg: dict[str, Any]) -> dict[str, Any] | None:
    """会话当前生效费率：与 Agent._rates() 同优先级（会话配置 → 发布价 → 内置 PRICING → models.json）。"""
    from freehand.runtime import agent as agent_mod
    model = str(cfg.get("model") or "")
    rates = (cfg.get("pricing_per_token") or external_pricing(cfg)
             or agent_mod.PRICING.get(agent_mod.base_model(model)) or agent_mod.cached_pricing(model) or None)
    return rates if isinstance(rates, dict) and rates else None


def augment_usage_row(row: dict[str, Any], cfg: dict[str, Any], meta: dict[str, Any]) -> None:
    """为用量页会话行补充费用构成：输入（命中缓存 / 未命中缓存）、缓存写、输出。

    费用按当前生效费率估算（plain = input - cached - written），再按比例缩放到该会话已记录的
    cost_usd，保证各分项之和与总费用一致；使用订阅/无费率时 costParts 为 None。
    """
    inp = int(meta.get("input_tokens") or 0)
    cached = int(meta.get("cached_tokens") or 0)
    written = int(meta.get("cache_write_tokens") or 0)
    out = int(meta.get("output_tokens") or 0)
    plain = max(inp - cached - written, 0)
    row.update({"cached": cached, "written": written, "calls": int(meta.get("model_calls") or 0)})
    rates = _rates_for(cfg) if row.get("cost_known", True) else None
    if not rates or not row.get("cost", 0):
        row["costParts"] = None
        return
    parts = {
        "inputMiss": plain * float(rates.get("input", 0)),
        "inputHit": cached * float(rates.get("cached_input", 0)),
        "cacheWrite": written * float(rates.get("cache_write", rates.get("input", 0))),
        "output": out * float(rates.get("output", 0)),
    }
    total = sum(parts.values())
    recorded = float(row.get("cost") or 0)
    if total > 0:
        scale = recorded / total if recorded > 0 else 0.0
        row["costParts"] = {key: round(value * scale, 9) for key, value in parts.items()}
    else:
        row["costParts"] = None


def ticket_allows_plugin(path: str, scope: str) -> bool:
    """插件界面资源的票据只对单个资源文件有效（防止一张票据读取整个插件目录）。"""
    return scope.startswith("/api/plugins/") and "/ui/" in scope and path == scope


def ticket_scope_allowed(scope: str) -> bool:
    """允许为插件界面资源申请一次性票据的 scope。"""
    return bool(PLUGIN_ASSET_SCOPE.fullmatch(scope))


def serve_plugin_asset(handler: Any, parts: list[str]) -> bool:
    """处理 GET /api/plugins/<id>/ui/<asset>：仅限已安装插件的 ui/ 目录内的单层文件。

    返回 True 表示已处理；路径不匹配或越权时抛 ApiError。由 server.py 的 get() 钩子调用。
    """
    if len(parts) != 5 or parts[:2] != ["api", "plugins"] or parts[3] != "ui":
        return False
    from freehand.runtime import auth
    from freehand.server import ApiError
    plugin_id, asset = parts[2], parts[4]
    if not re.fullmatch(r"[a-z0-9][a-z0-9-]*", plugin_id) or asset in (".", "..") or asset.startswith("."):
        raise ApiError(404, "No such plugin asset.")
    root = (auth.home() / "plugins" / plugin_id / "ui").resolve()
    target = (root / asset).resolve()
    if target.parent != root or not target.is_file():
        raise ApiError(404, "No such plugin asset.")
    kinds = {".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
             ".json": "application/json; charset=utf-8", ".html": "text/html; charset=utf-8",
             ".svg": "image/svg+xml"}
    handler.reply(200, target.read_bytes(), kinds.get(target.suffix, "application/octet-stream"))
    return True
