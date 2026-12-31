#!/usr/bin/env python3
"""检查 FreeHand 本地分支的插件钩子是否完整（上游合并后运行）。

用法：python3 scripts/check_hooks.py [FreeHand 仓库路径，默认 ../FreeHand]
"""
from __future__ import annotations

import re
import sys
from pathlib import Path

MARKER = "freehand-plugins hook"

# 官方文件中必须存在的钩子行（正则匹配）。
REQUIRED = {
    "desktop/main.js": [
        r'require\("\./plugin-host"\)\.install\(',
        r"pluginHost\.augmentSmoke\(win, report\)",
        r"pluginHost\.shutdown\(\)",
        r"pluginHost\.killNow\(\)",
        r"pluginHost\.start\(\)",
        r'require\("\./plugin-performance"\)\.install\(app\)',
        r'require\("\./plugin-performance"\)\.windowPreferences\(\)',
        r'FREEHAND_PERF_PROFILE',
    ],
    "desktop/notice.js": [r'require\("\./plugin-performance"\)\.releaseNotice\(win\)'],
    "src/freehand/web/index.html": [r"/plugins\.css", r"/plugins\.js", r"/plugins-i18n\.js", r"/plugin-code-highlight\.js", r"/plugin-lazy-markdown\.js", r"/plugin-memory-release\.js", r"/plugin-model-picker\.js"],
    "src/freehand/web/md.js": [r"window\.FreeHandCodeHighlight\?\.render\(code, lang\)"],
    "src/freehand/web/app.js": [
        r"FreeHandPlugins\?\.extendSettings\(",
        r"FreeHandPlugins\?\.install\(",
        r"FreeHandPlugins\?\.isPluginTab\(",
        r"FreeHandPlugins\?\.attachSettings\(",
        r"pluginsUi\?\.extendPanes\(panes\)",
        r"pluginsUi\?\.head\(tab\)",
        r"pluginsUi\?\.handleTab\(tab, pane\)",
        r"pluginsUi\?\.refreshTabs\(\)",
        r"window\.FreeHandLazyMarkdown\?\.defer\(node, text\)",
        r"window\.FreeHandLazyMarkdown\?\.materializeAll\(scope\)",
        r"window\.FreeHandLifecycle\?\.onDrawerClosed\?\.\(\)",
        r"window\.FreeHandModelPicker\?\.attach\(",
        r"window\.FreeHandModelPicker\?\.takeoverPicker\?\.",
        r"window\.FreeHandModelPicker\?\.extendPicker\(",
        r"window\.FreeHandModelPicker\?\.filterList\(",
        r"window\.FreeHandModelPicker\?\.applyModel\(",
        r"window\.FreeHandModelPicker\?\.rememberEffort\(",
        r"window\.FreeHandModelPicker\?\.reconcile\?\.",
        r'"context_window"\]\)',
    ],
    "src/freehand/web/i18n.js": [r"window\.freehandPluginsI18n"],
    "src/freehand/web/workbench.js": [r"window\.FreeHandPlugins\?\.renderWorkbenchPanel\?\.\("],
    "src/freehand/runtime/agent.py": [
        r"from freehand\.pricing_bridge import external_pricing, published_currency",
        r"reported_cost_info\(u\)", r"remember_reported_cost\(m, gateway_cost\)",
        r"reported_cost_fields\(gateway_cost\)", r"explicit_local_pricing\(self\.cfg\)",
        r"published_currency\(m\)", r"published_currency\(self\.meta\)",
    ],
    "src/freehand/runtime/providers.py": [r"attach_reported_cost\(u, out\)", r"from freehand\.pricing_bridge import attach_reported_cost"],
    "src/freehand/ui.py": [r"from freehand\.pricing_bridge import published_currency", r"published_currency\(m\)", r"model_context_windows\(models\)"],
    "src/freehand/control.py": [r"context_window", r"\[freehand-plugins hook\]"],
    "src/freehand/session.py": [r"from freehand\.pricing_bridge import published_currency", r'"pricing_per_token"', r"published_currency\(m\)"],
    "src/freehand/export.py": [r"from freehand\.pricing_bridge import published_currency", r"published_currency\(meta\)"],
    "src/freehand/server.py": [r"from freehand import pricing_bridge", r"pricing_bridge\.serve_plugin_asset\(", r"pricing_bridge\.ticket_scope_allowed\(", r"pricing_bridge\.history_page_limits\(query\)"],
}

# 必须存在的新增文件（相对 FreeHand 仓库）。
NEW_FILES = [
    "desktop/plugin-sidecar.js", "desktop/plugin-host.js", "desktop/plugin-preload.js", "desktop/plugin-performance.js",
    "src/freehand/pricing_bridge.py",
    "src/freehand/web/plugins.js", "src/freehand/web/plugins.css", "src/freehand/web/plugins-i18n.js",
    "src/freehand/web/plugin-code-highlight.js", "src/freehand/web/plugin-lazy-markdown.js",
    "src/freehand/web/plugin-lifecycle.js",
    "src/freehand/web/plugin-memory-release.js",
    "src/freehand/web/plugin-model-picker.js",
]


def main() -> int:
    repo = Path(sys.argv[1] if len(sys.argv) > 1 else Path(__file__).resolve().parent.parent)
    if not repo.is_dir():
        print(f"FreeHand 仓库不存在：{repo}")
        return 2
    problems: list[str] = []
    for rel in NEW_FILES:
        if not (repo / rel).is_file():
            problems.append(f"缺少新增文件：{rel}")
    for rel, patterns in REQUIRED.items():
        path = repo / rel
        if not path.is_file():
            problems.append(f"缺少官方文件：{rel}")
            continue
        text = path.read_text(encoding="utf-8", errors="ignore")
        for pattern in patterns:
            if not re.search(pattern, text):
                problems.append(f"钩子缺失：{rel} 中找不到 /{pattern}/")
    marked = 0
    for directory in ("desktop", "src/freehand"):
        for path in sorted((repo / directory).rglob("*")):
            if path.is_file() and path.suffix in (".js", ".py", ".css", ".html") and MARKER in path.read_text(encoding="utf-8", errors="ignore"):
                marked += 1
    if marked == 0:
        problems.append(f"没有任何文件包含哨兵标记 [{MARKER}]")
    if problems:
        print("钩子检查失败：")
        for item in problems:
            print(" -", item)
        return 1
    print(f"钩子检查通过：{len(REQUIRED)} 个官方文件、{len(NEW_FILES)} 个新增文件，哨兵命中 {marked} 处。")
    return 0


if __name__ == "__main__":
    sys.exit(main())
