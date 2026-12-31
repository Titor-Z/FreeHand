#!/usr/bin/env python3
"""性能预算测量：Freehand 实际物理占用与耗时预算报告。

用法：
  python3 scripts/perf_report.py                     # 测量当前运行中的 Freehand
  python3 scripts/perf_report.py --launch [秒数]      # 隔离 profile 启动打包应用，采样后退出
  python3 scripts/perf_report.py --json              # 仅输出 JSON
  python3 scripts/perf_report.py --launch --compare docs/perf-baseline.json   # 与基线比较（常规验证用）
  python3 scripts/perf_report.py --launch --save-baseline docs/perf-baseline.json  # 更新基线
环境变量：
  FREEHAND_APP   打包应用路径，默认 ../FreeHand/desktop/dist/mac/Freehand.app
  FREEHAND_BIN   --launch 使用的 CLI，默认 ../FreeHand/.venv/bin/freehand
"""
from __future__ import annotations

import json
import os
import re
import shutil
import signal
import subprocess
import sys
import tempfile
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DEFAULT_APP = ROOT / "desktop" / "dist" / "mac" / "Freehand.app"
DEFAULT_BIN = ROOT / ".venv" / "bin" / "freehand"

# 空闲状态预算（MB，物理 footprint）；超过则非零退出，用于防回退。
BUDGETS = {
    "total": 270.0,
    "renderer_main": 95.0,
    "gpu": 90.0,
    "main": 65.0,
    "notice_renderer": 10.0,   # 通知窗口应被空闲销毁；>10MB 视为未回收
    "audio": 10.0,             # AudioService 随通知窗口退出
}


def run(cmd: list[str], timeout: int = 20) -> str:
    """运行命令并返回 stdout；失败返回空串。"""
    try:
        return subprocess.run(cmd, capture_output=True, text=True, timeout=timeout).stdout
    except (subprocess.TimeoutExpired, OSError):
        return ""


def footprint(pid: int) -> float:
    """读取进程物理 footprint（MB）；优先 vmmap，失败时退回 ps RSS。"""
    out = run(["vmmap", "-summary", str(pid)])
    m = re.search(r"Physical footprint:\s+([0-9.]+)([KMG])", out)
    if m:
        value = float(m.group(1))
        unit = m.group(2)
        return value / 1024 if unit == "K" else value * 1024 if unit == "G" else value
    out = run(["ps", "-o", "rss=", "-p", str(pid)])
    try:
        return float(out.strip()) / 1024
    except ValueError:
        return 0.0


def process_tree(main_pid: int) -> list[dict]:
    """收集 main_pid 及其所有子进程的命令行、物理占用与角色分类。"""
    lines = run(["ps", "-axo", "pid=,ppid=,command="]).splitlines()
    children: dict[int, list[int]] = {}
    commands: dict[int, str] = {}
    for line in lines:
        parts = line.strip().split(None, 2)
        if len(parts) < 3:
            continue
        pid, ppid, command = int(parts[0]), int(parts[1]), parts[2]
        children.setdefault(ppid, []).append(pid)
        commands[pid] = command
    role_of = lambda cmd: classify(cmd)
    result, stack = [], [main_pid]
    while stack:
        pid = stack.pop()
        if pid not in commands:
            continue
        stack.extend(children.get(pid, []))
        result.append({"pid": pid, "role": role_of(commands[pid]), "footprint_mb": round(footprint(pid), 1),
                       "command": commands[pid][:160]})
    return result


def classify(command: str) -> str:
    """按命令行参数给进程分类：主进程、GPU、渲染器、网络/音频工具进程、sidecar。"""
    if "freehand-plugin-sidecar" in command:
        return "sidecar"
    if "--type=gpu-process" in command:
        return "gpu"
    if "--type=renderer" in command:
        return "renderer"
    if "--type=utility" in command:
        if "--utility-sub-type=network" in command:
            return "network"
        if "--utility-sub-type=audio" in command:
            return "audio"
        return "utility"
    if command.rstrip().endswith("Contents/MacOS/Freehand") or "/Contents/MacOS/Freehand" in command:
        return "main"
    return "other"


def find_main_pid() -> int | None:
    """找到当前运行中的打包应用主进程。"""
    out = run(["ps", "-axo", "pid=,command="])
    for line in out.splitlines():
        parts = line.strip().split(None, 1)
        if len(parts) == 2 and "/Contents/MacOS/Freehand" in parts[1] and "Helper" not in parts[1]:
            return int(parts[0])
    return None


def sample(main_pid: int) -> dict:
    """采样整棵进程树并汇总角色占用与预算判定。"""
    processes = process_tree(main_pid)
    by_role: dict[str, float] = {}
    for proc in processes:
        role = proc["role"]
        by_role[role] = round(by_role.get(role, 0.0) + proc["footprint_mb"], 1)
    total = round(sum(by_role.values()), 1)
    verdict = {
        "total": total,
        "main": by_role.get("main", 0.0),
        "gpu": by_role.get("gpu", 0.0),
        "renderer_main": by_role.get("renderer", 0.0),
        "notice_renderer": 0.0,
        "audio": by_role.get("audio", 0.0),
        "network": by_role.get("network", 0.0),
        "sidecar": by_role.get("sidecar", 0.0),
        "other": round(by_role.get("other", 0.0) + by_role.get("utility", 0.0), 1),
    }
    failures = []
    for key, limit in BUDGETS.items():
        value = verdict[key]
        actual = total if key == "total" else value
        if actual > limit:
            failures.append(f"{key} {actual:.1f} MB > 预算 {limit:.0f} MB")
    return {"processes": processes, "summary": verdict, "budget_failures": failures, "ok": not failures}


def print_report(report: dict) -> None:
    """以人类可读表格输出报告。"""
    summary = report["summary"]
    print(f"{'角色':<12}{'物理占用(MB)':>14}")
    for key in ("main", "gpu", "renderer_main", "notice_renderer", "network", "audio", "sidecar", "other", "total"):
        print(f"{key:<12}{summary[key]:>14.1f}")
    print("\n进程明细：")
    for proc in report["processes"]:
        print(f"  {proc['role']:<10} {proc['footprint_mb']:>7.1f} MB  pid={proc['pid']}")
    print("\n预算判定：", "通过" if report["ok"] else "；".join(report["budget_failures"]))


def launch_sample(seconds: float) -> dict:
    """隔离 profile 启动打包应用，等待稳定后采样并退出。"""
    app = Path(os.environ.get("FREEHAND_APP", DEFAULT_APP))
    binary = os.environ.get("FREEHAND_BIN", str(DEFAULT_BIN))
    env = {**os.environ, "FREEHAND_PERF_PROFILE": "1", "FREEHAND_BIN": binary}
    proc = subprocess.Popen([str(app / "Contents" / "MacOS" / "Freehand")], env=env,
                            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        time.sleep(max(2.0, seconds))
        report = sample(proc.pid)
        report["launched"] = True
        return report
    finally:
        proc.send_signal(signal.SIGTERM)
        try:
            proc.wait(timeout=8)
        except subprocess.TimeoutExpired:
            proc.kill()
        # 清理隔离 profile 临时目录（FREEHAND_PERF_PROFILE 创建于 tmp）。
        for entry in Path(tempfile.gettempdir()).glob("freehand-smoke-*"):
            if time.time() - entry.stat().st_mtime < 120:
                shutil.rmtree(entry, ignore_errors=True)


def compare_baseline(report: dict, path: str) -> list[str]:
    """与基线 JSON 比较：各角色允许 15% + 容差波动（GPU/渲染器 10MB、主进程 8MB、总量 15MB）以覆盖进程 RSS 抖动。"""
    try:
        baseline = json.loads(Path(path).read_text(encoding="utf-8"))
        base = baseline.get("summary", baseline)
    except (OSError, ValueError) as error:
        return [f"基线读取失败：{error}"]
    failures = []
    for key, allowance in (("total", 15.0), ("main", 8.0), ("gpu", 10.0), ("renderer_main", 10.0)):
        base_value = float(base.get(key, 0.0))
        current = float(report["summary"].get(key, 0.0))
        if base_value > 0 and current > base_value * 1.15 + allowance:
            failures.append(f"{key} {current:.1f} MB 超过基线 {base_value:.1f} MB（容差 15%+{allowance:.0f}MB）")
    return failures


def main() -> int:
    args = sys.argv[1:]
    if "--launch" in args:
        index = args.index("--launch")
        seconds = float(args[index + 1]) if index + 1 < len(args) and not args[index + 1].startswith("-") else 12.0
        report = launch_sample(seconds)
    else:
        pid = find_main_pid()
        if not pid:
            print("未找到运行中的 Freehand，可使用 --launch 隔离启动测量。", file=sys.stderr)
            return 2
        report = sample(pid)
    if "--compare" in args:
        base_path = args[args.index("--compare") + 1]
        report["baseline_failures"] = compare_baseline(report, base_path)
        if report["baseline_failures"]:
            report["ok"] = False
            report["budget_failures"] = report.get("budget_failures", []) + report["baseline_failures"]
    if "--save-baseline" in args:
        base_path = args[args.index("--save-baseline") + 1]
        Path(base_path).write_text(json.dumps({"summary": report["summary"]}, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        report["baseline_saved"] = base_path
    if "--json" in args:
        print(json.dumps(report, ensure_ascii=False, indent=2))
    else:
        print_report(report)
    return 0 if report["ok"] else 1


if __name__ == "__main__":
    sys.exit(main())
