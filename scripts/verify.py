#!/usr/bin/env python3
"""发行版仓库验证入口：钩子检查 + 插件宿主测试 + 网关费用冒烟（可选性能预算）。

用法：python3 scripts/verify.py [--skip-perf]
"""
from __future__ import annotations

import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
BASELINE = ROOT / "docs" / "perf-baseline.json"


def run(name: str, command: list[str]) -> bool:
    """运行一个验证步骤并输出结果行；返回是否通过。"""
    print(f"==> {name}: {' '.join(command)}", flush=True)
    result = subprocess.run(command, cwd=ROOT)
    print(f"<== {name}: {'通过' if result.returncode == 0 else '失败'}", flush=True)
    return result.returncode == 0


def main() -> int:
    args = sys.argv[1:]
    steps: list[tuple[str, list[str]]] = [
        ("同步宿主适配层", ["sh", "scripts/sync_host_adapters.sh"]),
        ("钩子检查", [sys.executable, "scripts/check_hooks.py"]),
        ("插件宿主测试", ["bun", "test", "tests/plugin_host"]),
    ]
    if (ROOT / ".venv" / "bin" / "python").is_file():
        steps.append(("网关费用回传冒烟", [str(ROOT / ".venv" / "bin" / "python"), "scripts/check_gateway_cost.py"]))
    if "--skip-perf" not in args:
        perf = [sys.executable, "scripts/perf_report.py", "--launch", "12"]
        if BASELINE.is_file():
            perf += ["--compare", str(BASELINE)]
        steps.append(("性能预算", perf))
    failures = [name for name, command in steps if not run(name, command)]
    print()
    if failures:
        print(f"验证失败：{'、'.join(failures)}")
        return 1
    print("验证通过：钩子与插件宿主验证全部满足。")
    return 0


if __name__ == "__main__":
    sys.exit(main())
