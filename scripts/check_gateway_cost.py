#!/usr/bin/env python3
"""端到端模拟：Ai-Gateway 回传 usage.cost / cost_currency / credits 时，FreeHand 优先采用网关费用并显示对应币种。

用法：/Users/titor/harness/FreeHand/.venv/bin/python scripts/check_gateway_cost.py
依赖同级 FreeHand 仓库的测试替身（FakeChat / fakes），不需要 pytest。
"""
from __future__ import annotations

import json
import os
import sys
import tempfile
from pathlib import Path

FREEHAND = Path(os.environ.get("FREEHAND_REPO") or Path(__file__).resolve().parents[2] / "FreeHand")
sys.path.insert(0, str(FREEHAND / "src"))
sys.path.insert(0, str(FREEHAND / "tests"))

GATEWAY_USAGE = {
    "prompt_tokens": 1469, "completion_tokens": 75, "total_tokens": 1544,
    "prompt_tokens_details": {"cached_tokens": 1408},
    "completion_tokens_details": {"reasoning_tokens": 46},
    "credits": 0.5723, "cost": 0.005723, "cost_currency": "CNY",
    "cost_parts": {"input_miss": 0.003, "input_hit": 0.001, "cache_write": 0.0005, "output": 0.001223},
    "credits_parts": {"input_miss": 0.3, "input_hit": 0.1, "cache_write": 0.05, "output": 0.1223},
}


def run_case(usage: dict | None, model: str, entry: dict | None = None, local_pricing: bool = False):
    """跑一个真实 Agent 会话（FakeChat 上游），返回 (agent 模块, session 路径, agent 实例)。

    默认走流式 SSE；entry 传 ("json", {"content": "done"}) 时走非流式响应体。
    local_pricing 为 False 时清掉会话 pricing_per_token（模拟计价器未配置该模型）。
    """
    from fake_providers import FakeChat
    from fakes import load_runtime, make_session

    srv = FakeChat([entry or {"content": "done"}], usage=usage)
    try:
        cfg = {"provider": "openai-chat", "model": model, "auth": "none", "api_key_env": None}
        if not local_pricing:
            cfg["pricing_per_token"] = None          # 计价器未配置该模型
        h = make_session(Path(tempfile.mkdtemp(prefix="fh-gw-")), srv.url, **cfg)
        mod = load_runtime(h)
        agent = mod.Agent(h)
        assert agent.run() == 0
        return mod, h, agent
    finally:
        srv.close()


def journal_events(h: Path, kind: str):
    lines = (h / "log" / "journal.jsonl").read_text(encoding="utf-8").splitlines()
    return [e for e in map(json.loads, lines) if e.get("kind") == kind]


def main() -> int:
    with tempfile.TemporaryDirectory(prefix="fh-gw-home-") as home:
        os.environ["HOME"] = home                       # 隔离 ~/.FreeHand，确保没有计价器发布文件
        os.environ.pop("FREEHAND_PRICING_PUBLISH_DIR", None)

        # 1) 网关连接且计价器未配置：透传网关回传的费用、币种与分项
        mod, h, agent = run_case(GATEWAY_USAGE, "glm-5.3-flash")
        meta = json.loads((h / ".state" / "meta.json").read_text(encoding="utf-8"))
        assert abs(meta["cost_usd"] - 0.005723) < 1e-9, meta["cost_usd"]
        assert meta["cost_known"] is True
        assert meta["cost_currency"] == "CNY" and meta["cost_symbol"] == "¥"
        assert abs(meta["cost_credits"] - 0.5723) < 1e-9
        assert abs(meta["cost_parts"]["input_miss"] - 0.003) < 1e-9 and abs(meta["cost_parts"]["output"] - 0.001223) < 1e-9
        events = journal_events(h, "model_call")
        assert events and events[0]["cost_currency"] == "CNY" and abs(events[0]["cost_credits"] - 0.5723) < 1e-9
        assert abs(events[0]["cost_parts"]["input_hit"] - 0.001) < 1e-9

        from freehand import ui
        assert ui.published_currency(meta) == "¥" and ui.published_currency() == "$"
        assert ui.cost_text(agent, long=False) == "¥0.01", ui.cost_text(agent, long=False)
        status = agent.status_line()
        assert "| ¥0.01" in status, status
        print("PASS 网关未配置计价器：透传网关费用/币种/分项；status =", status)

        # 2) 网关连接但计价器显式配置了本地费率：本地配置优先
        mod_ov, h_ov, agent_ov = run_case(GATEWAY_USAGE, "glm-5.3-flash", local_pricing=True)
        meta_ov = json.loads((h_ov / ".state" / "meta.json").read_text(encoding="utf-8"))
        local_expected = 61 * 1e-5 + 1408 * 1e-6 + 75 * 5e-5
        assert abs(meta_ov["cost_usd"] - local_expected) < 1e-9, meta_ov["cost_usd"]
        assert "cost_symbol" not in meta_ov and "cost_parts" not in meta_ov
        assert ui.cost_text(agent_ov, long=False) == "$0.01", ui.cost_text(agent_ov, long=False)
        print("PASS 计价器已配置：本地费率优先（cost =", meta_ov["cost_usd"], "，币种走计价器发布符号）")

        # 3) 普通上游（无 cost_currency）：仍走本地费率，不受影响
        plain = {"prompt_tokens": 1000, "completion_tokens": 30,
                 "prompt_tokens_details": {"cached_tokens": 800},
                 "completion_tokens_details": {"reasoning_tokens": 5}}
        mod2, h2, agent2 = run_case(plain, "plain-model", local_pricing=True)
        meta2 = json.loads((h2 / ".state" / "meta.json").read_text(encoding="utf-8"))
        expected = 200 * 1e-5 + 800 * 1e-6 + 30 * 5e-5
        assert abs(meta2["cost_usd"] - expected) < 1e-9, meta2["cost_usd"]
        assert "cost_symbol" not in meta2 and "cost_currency" not in meta2
        assert ui.cost_text(agent2, long=False) == "$0.00", ui.cost_text(agent2, long=False)
        events2 = journal_events(h2, "model_call")
        assert "cost_currency" not in events2[0]
        print("PASS 普通上游：本地费率不变、币种未泄漏；cost =", meta2["cost_usd"])

        # 4) 网关未设口径（cost=0、有积分）：费用按网关口径记为 0，积分照常入账
        zero = {**GATEWAY_USAGE, "cost": 0,
                "cost_parts": {"input_miss": 0, "input_hit": 0, "cache_write": 0, "output": 0}}
        mod3, h3, agent3 = run_case(zero, "glm-5.4")
        meta3 = json.loads((h3 / ".state" / "meta.json").read_text(encoding="utf-8"))
        assert meta3["cost_usd"] == 0 and meta3["cost_currency"] == "CNY"
        assert abs(meta3["cost_credits"] - 0.5723) < 1e-9
        assert "cost_parts" in meta3
        print("PASS 网关未设口径：cost=0、积分与分项照常入账")

        # 5) 非流式响应（JSON 体）同样映射网关费用与分项
        mod4, h4, agent4 = run_case(GATEWAY_USAGE, "glm-5.3-flash", ("json", {"content": "done"}))
        meta4 = json.loads((h4 / ".state" / "meta.json").read_text(encoding="utf-8"))
        assert abs(meta4["cost_usd"] - 0.005723) < 1e-9 and meta4["cost_symbol"] == "¥"
        assert abs(meta4["cost_parts"]["input_miss"] - 0.003) < 1e-9
        assert ui.cost_text(agent4, long=False) == "¥0.01"
        print("PASS 非流式响应：网关费用、币种与分项一致")
    print("全部通过")
    return 0


if __name__ == "__main__":
    sys.exit(main())
