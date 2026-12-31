// 性能调优模块单测：启动开关合并、低内存判定、通知窗口空闲回收与再次显示取消。
const { test, expect } = require("bun:test");
const { EventEmitter } = require("node:events");
const PerformanceTuner = require("../../desktop/plugin-performance.js");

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

test("install 合并已有 js-flags/disable-features，低端模式仅在 FREEHAND_LOW_END=1 时开启", () => {
  const saved = process.env.FREEHAND_LOW_END;
  delete process.env.FREEHAND_LOW_END;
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
  process.env.FREEHAND_LOW_END = "1";
  const lowEnd = fakeApp();
  PerformanceTuner.install(lowEnd);
  expect(lowEnd.switches.has("enable-low-end-device-mode")).toBe(true);
  process.env.FREEHAND_LOW_END = saved;
});

test("windowPreferences 关闭拼写检查与 WebSQL", () => {
  expect(PerformanceTuner.windowPreferences()).toEqual({ spellcheck: false, enableWebSQL: false });
});

test("通知窗口隐藏后空闲销毁，再次显示可取消销毁", async () => {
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
