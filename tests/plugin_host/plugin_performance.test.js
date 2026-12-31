// 性能调优模块单测：启动开关合并、低内存判定、通知窗口空闲回收与再次显示取消。
const { test, expect } = require("bun:test");
const { EventEmitter } = require("node:events");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const PerformanceTuner = require("../../desktop/plugin-performance.js");

// 写入性能优化插件的共享状态，模拟插件启用与开关；返回临时 FREEHAND_HOME。
function usePerformance(enabled) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "freehand-perf-"));
  fs.mkdirSync(path.join(home, "marketplace", "state"), { recursive: true });
  fs.writeFileSync(path.join(home, "marketplace", "state.json"), JSON.stringify({
    version: 1, catalog_version: "fh-cap:1",
    installed: { performance: { enabled: true, status: "active", modes: {} } },
  }));
  fs.writeFileSync(path.join(home, "marketplace", "state", "performance.settings.json"), JSON.stringify({
    namespace: "performance.settings", owner: "performance", revision: 1, value: { enabled },
  }));
  process.env.FREEHAND_HOME = home;
  return home;
}

// 构造只记录开关值的 Electron app 替身。
function fakeApp() {
  const switches = new Map();
  return {
    switches,
    commandLine: {
      getSwitchValue: (name) => switches.get(name) || "",
      appendSwitch: (name, value) => switches.set(name, value),
    },
  };
}

// 构造通知窗口替身：可模拟显示/隐藏/销毁。
function fakeNoticeWindow() {
  const win = new EventEmitter();
  win.visible = false;
  win.destroyed = false;
  win.isDestroyed = () => win.destroyed;
  win.isVisible = () => win.visible;
  win.destroy = () => { win.destroyed = true; win.emit("closed"); };
  win.show = () => { win.visible = true; win.emit("show"); };
  win.hide = () => { win.visible = false; };
  return win;
}

test("install 合并已有 js-flags/disable-features，低端模式仅在开关开启时启用", () => {
  const saved = process.env.FREEHAND_LOW_END;
  delete process.env.FREEHAND_LOW_END;
  const home = usePerformance({ startupTuning: true, lowEndMode: false, noticeRecycle: true });
  const app = fakeApp();
  app.commandLine.appendSwitch("js-flags", "--no-expose-wasm");
  app.commandLine.appendSwitch("disable-features", "ExistingFeature");
  PerformanceTuner.install(app);
  const flags = app.commandLine.getSwitchValue("js-flags");
  expect(flags).toContain("--expose-gc");   // 空闲释放器依赖 window.gc()
  expect(flags).toContain("--no-expose-wasm");
  expect(flags).toContain("--optimize-for-size");
  expect(flags).toContain("--max-old-space-size=256");
  expect(app.commandLine.getSwitchValue("disable-features")).toContain("ExistingFeature");
  expect(app.commandLine.getSwitchValue("disable-features")).toContain("Translate");
  expect(app.switches.has("enable-low-end-device-mode")).toBe(false);
  fs.rmSync(home, { recursive: true, force: true });
  usePerformance({ startupTuning: true, lowEndMode: true });
  const lowEnd = fakeApp();
  PerformanceTuner.install(lowEnd);
  expect(lowEnd.switches.has("enable-low-end-device-mode")).toBe(true);
  if (saved === undefined) delete process.env.FREEHAND_LOW_END; else process.env.FREEHAND_LOW_END = saved;
});

test("windowPreferences 关闭拼写检查与 WebSQL；未启用插件时返回官方默认", () => {
  const home = usePerformance({ startupTuning: true });
  expect(PerformanceTuner.windowPreferences()).toEqual({ spellcheck: false, enableWebSQL: false });
  fs.rmSync(home, { recursive: true, force: true });
  process.env.FREEHAND_HOME = fs.mkdtempSync(path.join(os.tmpdir(), "freehand-perf-empty-"));
  expect(PerformanceTuner.windowPreferences()).toEqual({});
});

test("通知窗口隐藏后空闲销毁，再次显示可取消销毁", async () => {
  usePerformance({ noticeRecycle: true });
  const hidden = fakeNoticeWindow();
  PerformanceTuner.releaseNotice(hidden, 20);
  await new Promise((resolve) => setTimeout(resolve, 60));
  expect(hidden.destroyed).toBe(true);

  const shown = fakeNoticeWindow();
  PerformanceTuner.releaseNotice(shown, 30);
  shown.show();
  await new Promise((resolve) => setTimeout(resolve, 60));
  expect(shown.destroyed).toBe(false);
});
