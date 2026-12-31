#!/bin/sh
# 从 FreeHand-Plugin-Running 同步宿主适配层到本仓库。
# 运行时仓库拥有适配层源码（Electron 主进程、Python 宿主桥、Web 界面适配），
# 本仓库只保留官方源码与单行哨兵钩子；构建与验证前先运行本脚本。
set -e
HERE=$(cd "$(dirname "$0")/.." && pwd)
RUNTIME=${1:-"$HERE/../FreeHand-Plugin-Running"}
if [ ! -d "$RUNTIME/host" ]; then
  echo "找不到运行时宿主适配层：$RUNTIME/host" >&2
  exit 1
fi
cp "$RUNTIME"/host/desktop/*.js "$HERE/desktop/"
cp "$RUNTIME"/host/python/*.py "$HERE/src/freehand/"
cp "$RUNTIME"/host/web/* "$HERE/src/freehand/web/"
echo "已同步宿主适配层：$RUNTIME/host -> $HERE"
