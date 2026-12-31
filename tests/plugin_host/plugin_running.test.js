// MVP1 验收：Electron 插件 sidecar 控制器可拉起真实 Zig sidecar、完成能力目录握手并在停止后清理进程。
const { test, expect } = require("bun:test");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { PluginRunning } = require("../../desktop/plugin-running.js");

const binary = process.env.FREEHAND_PLUGIN_RUNNING || path.join(__dirname, "..", "..", "..", "FreeHand-Plugin-Running", "zig-out", "bin", "freehand-plugin-running");

// 创建一次性测试数据目录，测试结束后删除。
function makeHome() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "freehand-plugin-running-"));
}

test("拉起真实 sidecar 并以状态快照握手，停止后不再存活", async () => {
  const home = makeHome();
  const sidecar = new PluginRunning({ home, version: "0.2.0", binary });
  try {
    const status = await sidecar.start();
    expect(status.available).toBe(true);
    expect(status.state).toBe("running");
    expect(status.catalogVersion).toBe("fh-cap:1");
    expect(status.capabilities).toBe(18);
    expect(sidecar.status()).toMatchObject({ available: true, catalogVersion: "fh-cap:1" });

    const plugins = await sidecar.call("plugin.list", {});
    expect(plugins).toEqual([]);

    const pid = sidecar.child.pid;
    await sidecar.stop();
    expect(sidecar.status()).toEqual({ available: false, state: "stopped" });
    expect(() => process.kill(pid, 0)).toThrow();
    expect(fs.existsSync(path.join(home, "marketplace", "state.json"))).toBe(false);
  } finally {
    await sidecar.stop();
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test("sidecar 可重复启停且旧进程退出不覆盖新状态", async () => {
  const home = makeHome();
  const sidecar = new PluginRunning({ home, version: "0.2.0", binary });
  try {
    expect((await sidecar.start()).available).toBe(true);
    const firstPid = sidecar.child.pid;
    await sidecar.stop();
    const second = await sidecar.start();
    expect(second.available).toBe(true);
    expect(sidecar.child.pid).not.toBe(firstPid);
    expect(() => process.kill(firstPid, 0)).toThrow();
  } finally {
    await sidecar.stop();
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test("缺少 sidecar 二进制时优雅降级并给出错误", async () => {
  const home = makeHome();
  const sidecar = new PluginRunning({ home, version: "0.2.0", binary: "/nonexistent/freehand-plugin-running" });
  try {
    const status = await sidecar.start();
    expect(status.available).toBe(false);
    expect(status.state).toBe("unavailable");
    expect(status.error).toContain("ENOENT");
    await sidecar.stop();
    expect(sidecar.status().state).toBe("stopped");
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});
