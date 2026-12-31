// 渲染器空闲内存释放单测：隐藏/空闲触发 GC 与清理、回合进行中不释放、重复释放间隔。
const { test, expect } = require("bun:test");
const fs = require("node:fs");
const path = require("node:path");

const source = fs.readFileSync(
  path.join(__dirname, "..", "..", "src", "freehand", "web", "plugin-memory-release.js"), "utf8");

/** 在可控时钟与最小 window/document 桩里加载释放器脚本。 */
function makeEnv({ view } = {}) {
  let now = 1_000_000;
  const listeners = {};
  const timers = [];
  let gcCalls = 0, pruneCalls = 0;
  const win = {
    gc: () => { gcCalls++; },
    addEventListener: (type, fn) => { (listeners[type] ||= []).push(fn); },
    FreeHandLazyMarkdown: { prune: () => { pruneCalls++; } },
  };
  const doc = { hidden: false, addEventListener: (type, fn) => { (listeners[type] ||= []).push(fn); } };
  const FakeDate = { now: () => now };
  const load = new Function("window", "document", "setInterval", "view", "Date", source);
  load(win, doc, (cb) => { timers.push(cb); return timers.length; }, view, FakeDate);
  const fire = (type) => { for (const fn of listeners[type] || []) fn(); };
  return {
    win, doc, fire,
    advance(ms) { now += ms; for (const cb of timers) cb(); },
    setHidden(value) { doc.hidden = value; fire("visibilitychange"); },
    get gcCalls() { return gcCalls; },
    get pruneCalls() { return pruneCalls; },
  };
}

test("可见且空闲 10 分钟后释放，之后按 5 分钟间隔重复", () => {
  const env = makeEnv();
  env.advance(9 * 60_000);
  expect(env.gcCalls).toBe(0);
  env.advance(2 * 60_000);
  expect(env.gcCalls).toBe(2);
  expect(env.pruneCalls).toBe(1);
  env.advance(60_000);
  expect(env.gcCalls).toBe(2);
  env.advance(5 * 60_000);
  expect(env.gcCalls).toBe(4);
});

test("回合进行中不释放", () => {
  const env = makeEnv({ view: { turnStart: 1 } });
  env.advance(30 * 60_000);
  expect(env.gcCalls).toBe(0);
  expect(env.pruneCalls).toBe(0);
});

test("页面隐藏 60 秒后释放，重新可见时重置空闲计时", () => {
  const env = makeEnv();
  env.setHidden(true);
  env.advance(30_000);
  expect(env.gcCalls).toBe(0);
  env.advance(30_000);
  expect(env.gcCalls).toBe(2);
  env.setHidden(false);
  env.advance(9 * 60_000);
  expect(env.gcCalls).toBe(2);
  env.advance(2 * 60_000);
  expect(env.gcCalls).toBe(4);
});

test("用户输入会推迟可见状态下的空闲释放", () => {
  const env = makeEnv();
  env.advance(8 * 60_000);
  env.fire("pointerdown");
  env.advance(9 * 60_000);
  expect(env.gcCalls).toBe(0);
  env.advance(2 * 60_000);
  expect(env.gcCalls).toBe(2);
});
