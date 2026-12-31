#!/bin/sh
# 同步 FreeHand 官方上游并检查插件钩子（在 FreeHand-Plugin-Running 下运行）。
# 用法：scripts/sync_upstream.sh [FreeHand 仓库路径，默认 ../FreeHand]
set -e
HERE=$(cd "$(dirname "$0")/.." && pwd)
REPO=${1:-"$HERE"}
RUNTIME="$HERE/../FreeHand-Plugin-Running"
cd "$REPO"
if ! git diff --quiet || ! git diff --cached --quiet; then
  echo "工作区有未提交改动，请先提交或暂存后再同步。" >&2
  exit 1
fi
git config rerere.enabled true
BEFORE=$(git rev-parse --short HEAD)
git fetch origin
echo "== 上游更新概览 =="
git log --oneline "$BEFORE..origin/main" | head -20
echo "== 上游对钩子文件的改动（需重点核对）=="
git diff --stat "$BEFORE..origin/main" -- desktop/main.js desktop/preload.js src/freehand/server.py src/freehand/session.py \
  src/freehand/ui.py src/freehand/export.py src/freehand/runtime/agent.py src/freehand/web/app.js src/freehand/web/i18n.js src/freehand/web/index.html desktop/plugin-host.js desktop/plugin-running.js || true
git rebase origin/main
sh "$HERE/scripts/sync_host_adapters.sh" "$RUNTIME"
echo "== 钩子检查 =="
python3 "$HERE/scripts/check_hooks.py" "$REPO"
echo "== 本地回归 =="
(cd "$RUNTIME" && zig build test && bun test)
cd "$REPO"
.venv/bin/python -m py_compile src/freehand/pricing_bridge.py src/freehand/runtime/agent.py src/freehand/ui.py \
  src/freehand/session.py src/freehand/export.py src/freehand/server.py
echo "同步完成。若改了 web/ 资源，请同步 desktop/dist/mac/Freehand.app/Contents/Resources/src/freehand/web/ 并重启 Freehand。"
