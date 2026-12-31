# FreeHand 插件发行版与上游合并指南

本仓库 `Titor-Z/FreeHand` 是官方 FreeHand 的 fork，只承担一件事：**在官方宿主中嵌入 FreeHand-Plugin-Running 插件运行时**。具体插件功能全部放在 `Titor-Z/FreeHand-Plugins`，不进入本仓库。

## 仓库分工

| 仓库 | 职责 |
|---|---|
| `Titor-Z/FreeHand` | 官方源码 + 插件宿主壳（Electron 注入、Python 接缝、单行哨兵） |
| `Titor-Z/FreeHand-Plugin-Running` | Zig sidecar 运行时、能力目录、协议契约与冒烟测试 |
| `Titor-Z/FreeHand-Plugins` | 官方插件集合，每个一级目录一个独立插件 |
| `Titor-Z/FreeHand-Dev-Workspace` | 全局进度看板、讨论记录与发布记录入口 |

## 本地开发布局

```text
/Users/titor/harness/
  FreeHand/                    # 本仓库
  FreeHand-Plugin-Running/     # 运行时源码与 zig-out/bin/freehand-plugin-running
  FreeHand-Plugins/            # 插件目录
  FreeHand-Dev-Workspace/      # 文档入口
```

开发态 sidecar 二进制解析顺序：`FREEHAND_PLUGIN_RUNNING` → `../FreeHand-Plugin-Running/zig-out/bin/` → 打包态 `resources/freehand/`。

## 分支策略

- `main`：镜像上游 `microsoft/FreeHand`，不直接开发。
- `local/plugins`：插件宿主分支，基于 `origin/main` rebase 维护。

## 同步上游

```sh
scripts/sync_upstream.sh
```

脚本会 fetch、rebase、运行 `scripts/check_hooks.py`，并在 `../FreeHand-Plugin-Running` 运行 Zig 与 bun 测试。

## 钩子与宿主适配层

官方文件只允许出现带 `[freehand-plugins hook]` 哨兵的单行调用；宿主适配层源码统一放在 `FreeHand-Plugin-Running/host/`：

- `host/desktop/`：`plugin-host.js`、`plugin-running.js`、`plugin-preload.js`、`plugin-performance.js`
- `host/python/`：`pricing_bridge.py`
- `host/web/`：`plugins.js`、`plugins.css`、`plugins-i18n.js`、`plugin-model-picker.js`（渲染层性能增强已迁入 `FreeHand-Plugins/performance` 插件）

本仓库不跟踪这些文件（已加入 `.gitignore`）。克隆后、构建或验证前运行：

```sh
scripts/sync_host_adapters.sh
```

`python3 scripts/check_hooks.py` 校验全部哨兵与同步到位的适配文件。

## 已知遗留

官方源码中仍存在少量非插件运行时改动（性能优化四项、网关回传费用、模型选框适配），它们的去留由全局进度看板中的迁移任务跟踪；后续应沉入插件能力或提交上游。
