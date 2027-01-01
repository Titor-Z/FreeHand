#!/usr/bin/env bash
# 组装「开发测试版」FreehandDev.app 到 FreeHand/desktop/dist/mac/FreehandDev.app。
# 约定：绝不修改、也不启动 /Applications 的全局安装；开发版使用独立应用标识、独立 userData 与独立
# FREEHAND_HOME（~/.freehand-dev，首次从 ~/.freehand 复制一份配置/会话/插件作为种子），因此不会与全局版
# 抢单实例锁、不会共用后台服务。首次运行自动复制种子数据。
set -euo pipefail

FH="$(cd "$(dirname "$0")/.." && pwd)"               # 官方 FreeHand 本地分支
RUNTIME="${FREEHAND_PLUGIN_RUNNING:-$FH/../FreeHand-Plugin-Running}"   # 插件运行时仓库（sidecar 与宿主适配层）
DIST_DIR="$FH/desktop/dist/mac"
DIST="$DIST_DIR/FreehandDev.app"
# 仅读取作 Electron 基座模板，不修改：优先用已解包的 dist 内 Freehand.app（含 Resources/app），
# 其次才是全局安装（新版为 app.asar 打包，无法直接拷贝 Resources/app）。
if [ -n "${FREEHAND_APP_TEMPLATE:-}" ]; then
  TEMPLATE="$FREEHAND_APP_TEMPLATE"
elif [ -d "$DIST_DIR/Freehand.app/Contents/Resources/app" ]; then
  TEMPLATE="$DIST_DIR/Freehand.app"
else
  TEMPLATE="/Applications/Freehand.app"
fi
DEV_HOME="${FREEHAND_DEV_HOME:-$HOME/.freehand-dev}"
DEV_USER_DATA="${FREEHAND_DEV_USER_DATA:-$HOME/Library/Application Support/FreehandDev}"

echo "==> 重新构建 sidecar"
(cd "$RUNTIME" && zig build)

echo "==> 准备开发数据目录 ${DEV_HOME}（首次从全局数据复制种子）"
if [ ! -f "$DEV_HOME/config.json" ]; then
  mkdir -p "$DEV_HOME"
  for item in config.json auth.json models.json history plugins marketplace sessions snapshots; do
    if [ -e "$HOME/.freehand/$item" ]; then
      cp -R "$HOME/.freehand/$item" "$DEV_HOME/" 2>/dev/null || true
    fi
  done
  chmod 700 "$DEV_HOME"
  echo "已初始化开发数据目录（独立副本，后续改动不影响全局数据）"
fi

echo "==> 组装开发版 $DIST"
rm -rf "$DIST"
cp -R "$TEMPLATE" "$DIST"
# 独立应用身份：包名 FreehandDev.app、显示名 Freehand Dev、标识 com.microsoft.freehand.dev
# 内部可执行文件保持 Freehand（Electron 的 Helper 名称必须与主可执行文件一致）
PLIST="$DIST/Contents/Info.plist"
/usr/libexec/PlistBuddy -c "Set :CFBundleName Freehand Dev" "$PLIST"
/usr/libexec/PlistBuddy -c "Set :CFBundleDisplayName Freehand Dev" "$PLIST"
/usr/libexec/PlistBuddy -c "Set :CFBundleIdentifier com.microsoft.freehand.dev" "$PLIST"
# 让 Electron 主进程及插件 sidecar 也使用开发数据目录（plugin-host 读 FREEHAND_HOME）
/usr/libexec/PlistBuddy -c "Delete :LSEnvironment:FREEHAND_HOME" "$PLIST" 2>/dev/null || true
/usr/libexec/PlistBuddy -c "Add :LSEnvironment:FREEHAND_HOME string ${DEV_HOME}" "$PLIST"
# 重命名 Helper 应用：Electron 要求 Helper 名称与 CFBundleName（Freehand Dev）一致
python3 - "$DIST/Contents/Frameworks" <<'HELPER_PY'
import os, plistlib, sys
root = sys.argv[1]
for name in sorted(os.listdir(root)):
    if not name.startswith("Freehand Helper") or not name.endswith(".app"):
        continue
    old_path = os.path.join(root, name)
    new_name = name.replace("Freehand Helper", "Freehand Dev Helper")
    new_path = os.path.join(root, new_name)
    new_stem = new_name[:-4]
    info_path = os.path.join(old_path, "Contents", "Info.plist")
    with open(info_path, "rb") as f:
        info = plistlib.load(f)
    old_exe = info.get("CFBundleExecutable", "Freehand Helper")
    macos = os.path.join(old_path, "Contents", "MacOS")
    old_bin = os.path.join(macos, old_exe)
    if os.path.exists(old_bin):
        os.rename(old_bin, os.path.join(macos, new_stem))
    info["CFBundleExecutable"] = new_stem
    info["CFBundleName"] = new_stem
    if "CFBundleDisplayName" in info:
        info["CFBundleDisplayName"] = new_stem
    ident = info.get("CFBundleIdentifier", "com.microsoft.freehand.helper")
    if ".dev" not in ident:
        info["CFBundleIdentifier"] = ident.replace("com.microsoft.freehand", "com.microsoft.freehand.dev", 1)
    with open(info_path, "wb") as f:
        plistlib.dump(info, f)
    os.rename(old_path, new_path)
HELPER_PY
# 开发版桌面脚本与独立 userData 名称
cp "$FH"/desktop/*.js "$DIST/Contents/Resources/app/"
cp "$FH"/desktop/notice.html "$DIST/Contents/Resources/app/notice.html"
python3 - "$FH/desktop/package.json" "$DIST/Contents/Resources/app/package.json" <<'PY'
import json, sys
src, dst = sys.argv[1], sys.argv[2]
data = json.load(open(src, encoding="utf-8"))
data["productName"] = "Freehand Dev"
json.dump(data, open(dst, "w", encoding="utf-8"), ensure_ascii=False, indent=2)
PY
# 前端静态资源副本
mkdir -p "$DIST/Contents/Resources/src/freehand/web" "$DIST/Contents/Resources/freehand/_internal/freehand/web"
cp -R "$FH"/src/freehand/web/. "$DIST/Contents/Resources/src/freehand/web/"
cp -R "$FH"/src/freehand/web/. "$DIST/Contents/Resources/freehand/_internal/freehand/web/"
# sidecar 二进制
cp "$RUNTIME/zig-out/bin/freehand-plugin-running" "$DIST/Contents/Resources/freehand/freehand-plugin-running"
chmod +x "$DIST/Contents/Resources/freehand/freehand-plugin-running"
# 开发态 CLI 启动器：仓库 venv 的 editable freehand + 独立 FREEHAND_HOME
printf '#!/bin/sh\nexport FREEHAND_HOME="%s"\nexec "%s/.venv/bin/freehand" "$@"\n' "$DEV_HOME" "$FH" > "$DIST/Contents/Resources/freehand/freehand"
chmod +x "$DIST/Contents/Resources/freehand/freehand"

echo "==> ad-hoc 签名"
codesign --force --deep --sign - "$DIST" >/dev/null 2>&1

echo "==> 只结束旧的开发版进程，不触碰全局安装"
for pid in $(ps ax -o pid=,command= | awk '$2 ~ /FreehandDev\.app\/Contents\/MacOS\/Freehand$/ {print $1}'); do kill -9 "$pid" 2>/dev/null || true; done
# 结束开发数据目录自己的后台服务（从 $DEV_HOME/web.json 取 pid）
if [ -f "$DEV_HOME/web.json" ]; then
  DEV_DAEMON=$(python3 - "$DEV_HOME/web.json" <<'PY'
import json, sys
try:
    print(json.load(open(sys.argv[1])).get("pid", ""))
except Exception:
    print("")
PY
)
  if [ -n "$DEV_DAEMON" ]; then kill -9 "$DEV_DAEMON" 2>/dev/null || true; fi
fi
sleep 1

echo "==> 启动开发版（独立 userData：${DEV_USER_DATA}）"
open -n -a "$DIST" --args --user-data-dir="$DEV_USER_DATA"
echo "开发版已启动：$DIST"
