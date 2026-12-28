// Freehand's desktop app: a window around `freehand web`.
//
// The shell has no agent logic. It asks the bundled (or development) CLI for the browser interface's server running
// in the background (`freehand web --background`, which starts one when there is none), and shows its page. The
// server outlives the app: quitting it, or closing its window, leaves running turns running, and opening it again
// shows them. The server ends by itself once idle. Sessions, settings and credentials are the terminal's, in
// ~/.freehand.
const { app, BrowserWindow, Menu, dialog, ipcMain, shell, nativeImage, nativeTheme, screen } = require("electron");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const ICON = path.join(__dirname, "build", "icon.png");
// macOS draws an icon as it is given, so the Dock's has the margin every Mac icon has; the full one would look large
const DOCK_ICON = path.join(__dirname, "build", "icon-mac.png");
const DEVELOPMENT = !app.isPackaged || Boolean(require("./package.json").freehandDevelopment);
const SMOKE = process.env.FREEHAND_DESKTOP_SMOKE === "1";   // load the page, report, quit: for checking a build
const recovery = require("./recovery");
const { createNotices } = require("./notice");
const { PluginSidecar } = require("./plugin-sidecar");
const SCRIPTS = "https://raw.githubusercontent.com/microsoft/FreeHand/main";
const INSTALL = process.platform === "win32" ? ".\\install.ps1 (in the Windows Beta source folder)"
  : `curl -LsSf ${SCRIPTS}/install.sh | sh`;
let win = null;
let unseenTurns = 0, taskbarArt;
let serviceBin = null, restarting = null, serviceStale = false;
let pluginSidecar = null;                             // 插件 sidecar，随应用启动并随退出清理
let address = null;                                   // the page's address, token included
let allowedOrigin = null;                             // updated whenever keepServer starts a server on a new port

// An app started from the Finder or a launcher does not get the shell's PATH, so the usual install locations are
// looked at too. FREEHAND_BIN names the command outright.
function findFreehand() {
  if (process.env.FREEHAND_BIN) return process.env.FREEHAND_BIN;
  const windows = process.platform === "win32", cli = windows ? "freehand.exe" : "freehand";
  if (!app.isPackaged) {
    const local = path.join(__dirname, "..", ".venv", windows ? "Scripts" : "bin", cli);
    try { fs.accessSync(local, fs.constants.X_OK); return local; } catch { /* use the installed CLI */ }
  }
  const bundled = path.join(process.resourcesPath || __dirname, "freehand", cli);
  try { fs.accessSync(bundled, fs.constants.X_OK); return bundled; } catch { /* development checkout */ }
  const chosen = readState().cli;
  if (chosen) { try { fs.accessSync(chosen, fs.constants.X_OK); return chosen; } catch { /* moved */ } }
  const dirs = [...(process.env.PATH || "").split(path.delimiter), path.join(os.homedir(), ".local", "bin"),
                "/opt/homebrew/bin", "/usr/local/bin"];
  for (const dir of dirs) {
    const candidate = path.join(dir, cli);
    try {
      fs.accessSync(candidate, fs.constants.X_OK);
      return candidate;
    } catch {
      // not here
    }
  }
  return null;
}

const statePath = () => path.join(app.getPath("userData"), "state.json");

// What the app keeps between starts: the folder last worked in, and where the window was.
function readState() {
  try {
    const state = JSON.parse(fs.readFileSync(statePath(), "utf8"));
    return state && typeof state === "object" ? state : {};
  } catch {
    return {};                                        // first start
  }
}

function remember(changes) {
  try {
    fs.mkdirSync(path.dirname(statePath()), { recursive: true });
    fs.writeFileSync(statePath(), JSON.stringify({ ...readState(), ...changes }) + "\n");
  } catch {
    // not worth stopping for
  }
}

const isFolder = (folder) => {
  try {
    return typeof folder === "string" && fs.statSync(folder).isDirectory();
  } catch {
    return false;
  }
};
const selectedFolder = () => {
  const { folder } = readState();
  return isFolder(folder) ? folder : null;
};
const lastFolder = () => selectedFolder() || os.homedir();
const rememberFolder = (folder) => { if (folder === null || isFolder(folder)) remember({ folder }); };

// Resolves to the page's address and whether a busy older build is still serving it.
function startServer(bin) {
  return new Promise((resolve, reject) => {
    let out = "", err = "";
    // windowsHide: the CLI is a console program, and Windows would otherwise open a console window for it.
    const run = spawn(bin, ["web", "--background"],
      { cwd: lastFolder(), stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
    const timer = setTimeout(() => { run.kill();
      reject(new Error("Local service startup timed out (45 seconds).")); }, 45000);
    run.on("error", (error) => { clearTimeout(timer); reject(error); });
    run.stdout.on("data", (chunk) => { out += chunk; });
    run.stderr.on("data", (chunk) => { err = (err + chunk).slice(-4000); });
    run.on("exit", (code) => {
      clearTimeout(timer);
      try {
        const server = JSON.parse(out.split("\n")[0]);
        const url = new URL(server.url);
        if (url.protocol !== "http:" || url.hostname !== "127.0.0.1" || !url.searchParams.get("token"))
          throw new Error("The CLI returned an invalid local service address.");
        resolve({ url: url.href, stale: server.stale === true });
      } catch {
        reject(new Error(err.trim() || `freehand web --background exited with status ${code}`));
      }
    });
  });
}

// While the app is open it keeps the server alive and recovers it if it stops answering. A busy older build is
// replaced once idle; ensure() checks again before stopping it, since another window may have started a task.
function keepServer(bin) {
  let misses = 0, checking = false;
  setInterval(async () => {
    if (!address || !win || restarting || checking) return;
    checking = true;
    try {
      let replace = false;
      const url = new URL(address);
      try {
        const reply = await fetch(`${url.origin}/api/ping`,
          { headers: { Authorization: `Bearer ${url.searchParams.get("token")}` }, signal: AbortSignal.timeout(5000) });
        misses = reply.ok ? 0 : misses + 1;
        if (reply.ok && serviceStale) replace = (await reply.json()).busy === false;
      } catch {
        misses += 1;
      }
      if (replace || misses >= 2) {
        misses = 0;
        try {
          await restartService(false, bin);
        } catch {
          // tried again in a minute
        }
      }
    } finally { checking = false; }
  }, 60_000);
}

function showServiceUpdate() {
  if (!win || !serviceStale) return;
  win.webContents.executeJavaScript("notice(document.documentElement.lang === 'zh-CN' ? " +
    "'应用已更新，本地服务将在当前任务结束后自动切换到新版。' : " +
    "'The app was updated. The local service will switch to the new version when running tasks finish.');")
    .catch(() => {});
}

// Asks the page to do something its own keys also do: "new", "settings", "find" (sessions), "findtext", "findnext",
// "findprev" (the conversation), "sidebar", or "folder" with a path.
const tell = (name, value) => { if (win) win.webContents.send("command", name, value); };

async function pickFolder() {
  const picked = await dialog.showOpenDialog(win, { properties: ["openDirectory", "createDirectory"] });
  if (picked.canceled || !picked.filePaths.length) return null;
  rememberFolder(picked.filePaths[0]);
  return picked.filePaths[0];
}

// The window's own top edge. macOS: no title bar, the window's buttons sit in the sidebar. Windows: no title bar and
// no menu bar (its shortcuts still work), only the three window buttons over the page's top strip: the system's light
// title bar and a white menu bar sat on a dark page. Linux keeps what its desktop draws.
// The buttons have no background of their own, so the page shows behind them, dimmed with it under a dialog; a
// colour of theirs stayed a bright block in the corner.
const TITLE_BAR_HEIGHT = 32, TITLE_BAR_CLEAR = "#00000000";
function titleBarColors(dark) {
  return { color: TITLE_BAR_CLEAR, symbolColor: dark ? "#ededef" : "#18181b" };
}
function windowChrome(platform, dark) {
  if (platform === "darwin") return { titleBarStyle: "hiddenInset" };
  if (platform !== "win32") return {};
  return { titleBarStyle: "hidden", titleBarOverlay: { ...titleBarColors(dark), height: TITLE_BAR_HEIGHT } };
}

function buildMenu() {
  const mac = process.platform === "darwin";
  // Electron's zoomIn answers to Ctrl+Plus, which a keyboard types as Ctrl+Shift+=: zooming out worked and zooming in
  // did not. Ctrl+= zooms in as it does in a browser, and so do the number pad's keys.
  const zoomKeys = mac ? [] : [["zoomIn", "CmdOrCtrl+="], ["zoomIn", "CmdOrCtrl+numadd"],
    ["zoomOut", "CmdOrCtrl+numsub"]].map(([role, accelerator]) => ({ role, accelerator, visible: false }));
  const shortcuts = readState().shortcuts || {};
  const accelerator = (name, fallback) => (shortcuts[name] || fallback).replace("Mod", "CmdOrCtrl");
  const settings = { label: "Settings…", accelerator: accelerator("settings", "Mod+,"), click: () => tell("settings") };
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    ...(mac ? [{ role: "appMenu", submenu: [{ role: "about" }, { type: "separator" }, settings,
                                             { type: "separator" }, { role: "hide" }, { role: "hideOthers" },
                                             { role: "unhide" }, { type: "separator" }, { role: "quit" }] }] : []),
    { label: "File", submenu: [
      { label: "New Session", accelerator: accelerator("new", "Mod+N"), click: () => tell("new") },
      { label: "Open Folder…", accelerator: "CmdOrCtrl+O",
        click: async () => { const folder = await pickFolder(); if (folder) tell("folder", folder); } },
      { label: "Go Anywhere…", accelerator: accelerator("switcher", "Mod+K"), click: () => tell("find") },
      ...(mac ? [] : [{ type: "separator" }, settings, { type: "separator" }, { role: "quit" }]),
    ] },
    { label: "Edit", submenu: [
      { role: "undo" }, { role: "redo" }, { type: "separator" }, { role: "cut" }, { role: "copy" },
      { role: "paste" }, { role: "selectAll" }, { type: "separator" },
      // Electron has no find of its own: the page's looks through the conversation, folded work included
      { label: "Find…", accelerator: "CmdOrCtrl+F", click: () => tell("findtext") },
      { label: "Find Next", accelerator: "CmdOrCtrl+G", click: () => tell("findnext") },
      { label: "Find Previous", accelerator: "CmdOrCtrl+Shift+G", click: () => tell("findprev") },
    ] },
    { label: "View", submenu: [
      ...[["files", "Files", "Alt+1"], ["git", "Git", "Alt+2"], ["terminal", "Terminal", "Alt+3"],
        ["tasks", "Inbox", "Alt+4"], ["health", "Service Health", "Alt+5"]].map(([key, label, fallback]) => ({
          label, accelerator: accelerator(key, fallback), click: () => tell("workbench", key),
        })),
      { type: "separator" }, { label: "Toggle Sidebar", accelerator: accelerator("sidebar", "Mod+B"),
        click: () => tell("sidebar") },
                               { type: "separator" }, { role: "reload" }, { role: "toggleDevTools" },
                               { type: "separator" },
                               { role: "resetZoom" }, { role: "zoomIn" }, { role: "zoomOut" }, ...zoomKeys,
                               { type: "separator" }, { role: "togglefullscreen" }] },
    { role: "windowMenu" },
    { label: "Help", submenu: [
      { label: "Service Health & Recovery", click: () => tell("workbench", "health") },
      { label: "Check for Updates…", click: async () => {
        const result = await checkUpdates();
        dialog.showMessageBox(win, { type: "info", message: result.message });
      } },
    ] },
  ]));
}

// A hidden Electron window may have a ready DOM while the compositor still shows only backgroundColor.
async function smokeFrame(contents) {
  let waiting;
  for (let attempt = 0; attempt < 120; attempt++) {
    waiting = await contents.executeJavaScript(`
      document.getElementById('splash') ? 'opening animation' :
      (typeof iconsAsking !== 'undefined' && iconsAsking) || document.querySelector('.setup-tile .initial')
        ? 'service icons' : ''`);
    if (!waiting) {
      // A hidden window's last painted frame can still contain the initials the DOM just replaced.
      await contents.executeJavaScript(`new Promise((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error('No paint')), 3000);
        requestAnimationFrame(() => requestAnimationFrame(() => { clearTimeout(timeout); resolve(); }));
      })`);
      const image = await contents.capturePage();
      const pixels = image.resize({ width: 96, height: 64 }).toBitmap();
      if (pixels.some((value, i) => Math.abs(value - pixels[i % 4]) > 12)) return image;
    }
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw new Error(waiting ? `Still waiting for ${waiting}` : 'The desktop window stayed blank');
}

function createWindow(url) {
  allowedOrigin = new URL(url).origin;
  const bounds = readState().bounds || {};
  win = new BrowserWindow({
    width: bounds.width || 1280, height: bounds.height || 860, x: bounds.x, y: bounds.y, minWidth: 420,
    // shown once the page has drawn its first frame, never as an empty window first; until then, and while it is
    // resized, the window is the colour of the system's appearance
    minHeight: 480, show: false, title: "Freehand", icon: ICON,
    backgroundColor: nativeTheme?.shouldUseDarkColors ? "#0f0f11" : "#ffffff",
    ...windowChrome(process.platform, nativeTheme?.shouldUseDarkColors),
    webPreferences: { preload: path.join(__dirname, "preload.js"), contextIsolation: true, nodeIntegration: false,
                      sandbox: true, backgroundThrottling: !SMOKE },
  });
  if (!app.isPackaged) {
    require("./development").install(win.webContents.session,
      path.join(__dirname, "..", "src", "freehand", "web"), () => allowedOrigin);
  }
  win.on("close", () => { if (!SMOKE && !win.isFullScreen()) remember({ bounds: win.getNormalBounds() }); });
  win.on("focus", () => {
    notices.clear();
    if (app.dock) app.dock.setBadge("");
    else if (process.platform === "win32") {
      if (unseenTurns) win.setIcon(ICON);
    } else win.flashFrame(false);
    unseenTurns = 0;
  });
  win.webContents.on("context-menu", (_, { isEditable, selectionText, editFlags }) => {
    if (isEditable) {
      Menu.buildFromTemplate([
        { role: "undo", enabled: editFlags.canUndo }, { role: "redo", enabled: editFlags.canRedo },
        { type: "separator" },
        { role: "cut", enabled: editFlags.canCut }, { role: "copy", enabled: editFlags.canCopy },
        { role: "paste", enabled: editFlags.canPaste },
        { type: "separator" }, { role: "selectAll", enabled: editFlags.canSelectAll },
      ]).popup({ window: win });
    } else if (selectionText && editFlags.canCopy) {
      Menu.buildFromTemplate([{ role: "copy" }]).popup({ window: win });
    }
  });
  // The window shows Freehand's own page and nothing else: links the model writes open in the browser.
  win.webContents.setWindowOpenHandler(({ url: target }) => {
    if (/^https?:\/\//.test(target)) shell.openExternal(target);
    return { action: "deny" };
  });
  win.webContents.on("will-navigate", (event, target) => {
    let targetOrigin = "";
    try { targetOrigin = new URL(target).origin; } catch { targetOrigin = ""; }
    if (targetOrigin !== allowedOrigin) {
      event.preventDefault();
      if (/^https?:\/\//.test(target)) shell.openExternal(target);
    }
  });
  if (SMOKE) {
    win.webContents.once("did-finish-load", async () => {
      let passed = false;
      try {
        await win.webContents.executeJavaScript("new Promise(resolve => {const started = Date.now(); " +
          "const check = () => typeof view !== 'undefined' && view.overview || Date.now() - started > 10000 " +
          "? resolve() : setTimeout(check, 100); check();})");
        const report = await win.webContents.executeJavaScript(
          "(async () => ({title: document.title, page: Boolean(document.getElementById('app')), " +
          "bridge: typeof window.freehandDesktop?.pickFolder, about: document.getElementById('about')?.textContent, " +
          "headerButtons: document.querySelectorAll('.head-tools > button').length, " +
          "workspaceOverview: Boolean(document.querySelector('.workspace-menu.icon')), " +
          "ready: typeof view !== 'undefined' && Boolean(view.overview), " +
          "signedIn: !location.search.includes('token='), " +
          "pluginsBridge: typeof window.freehand?.plugins?.status, " +
          "pluginSidecar: await window.freehand?.plugins?.status?.()}))()");
        // 插件能力目录页：只读加载 sidecar 发布的目录后关闭设置窗口。
        report.pluginsPane = await win.webContents.executeJavaScript(
          "(async () => { void openSettings('plugins'); const wait = (ms) => new Promise(r => setTimeout(r, ms)); " +
          "const pane = () => document.querySelector('dialog.settings .pane'); " +
          "for (let i = 0; i < 50 && !(pane()?.dataset.tab === 'plugins' && pane().querySelectorAll('.card').length); " +
          "i++) await wait(100); " +
          "const view = pane(); " +
          "const summary = {tab: view?.dataset.tab, heading: view?.querySelector('.page-head h2')?.textContent, " +
          "cards: view?.querySelectorAll('.card').length, lede: view?.querySelector('.lede')?.textContent, " +
          "names: [...(view?.querySelectorAll('.card .what b') || [])].map(n => n.textContent)}; " +
          "document.querySelector('dialog.settings .settings-close')?.click(); return summary; })()");
        // 插件市场与计价器冒烟：设置 FREEHAND_PLUGIN_SMOKE_PACKAGE 时验证权限表、权限模式、计价器页签、发布与卸载。
        if (process.env.FREEHAND_PLUGIN_SMOKE_PACKAGE) {
          report.pluginsFlow = await win.webContents.executeJavaScript(
            "(async (pkg) => { const wait = (ms) => new Promise(r => setTimeout(r, ms)); " +
            "const until = async (fn) => { for (let i = 0; i < 160; i++) { const v = fn(); if (v) return v; " +
            "await wait(50); } return null; }; " +
            "const pane = () => document.querySelector('dialog.settings .pane'); " +
            "const cardFor = (title) => [...document.querySelectorAll('dialog.settings .card')] " +
            ".find(c => c.querySelector('.what b')?.textContent === title); " +
            "const button = (root, text) => [...(root?.querySelectorAll('button') || [])] " +
            ".find(b => b.textContent === text); " +
            "const close = () => document.querySelector('dialog.settings .settings-close')?.click(); " +
            "const call = (method, params) => window.freehand.plugins.call('price-manager', method, params || {}); " +
            "const installed = await window.freehand.plugins.install(pkg); " +
            "if (!installed.ok) return {step: 'install', error: installed.error}; " +
            "void openSettings('permissions'); " +
            "const table = await until(() => document.querySelector('dialog.settings .perm-table tbody')); " +
            "if (!table) return {step: 'permissions'}; " +
            "const rows = [...table.querySelectorAll('tr')]; " +
            "const pricing = rows.find(tr => tr.querySelector('small.mono')?.textContent === 'config.bridge.pricing'); " +
            "const permissionTable = {rows: rows.length, title: pricing?.querySelector('b')?.textContent, " +
            "users: pricing?.querySelectorAll('.linklike').length, switches: table.querySelectorAll('.switch').length}; " +
            "close(); await wait(100); " +
            "void openSettings('plugins'); " +
            "const card = await until(() => cardFor('计价器')); if (!card) return {step: 'list'}; " +
            "card.querySelector('.what').click(); " +
            "const permCard = () => [...document.querySelectorAll('dialog.settings .card')] " +
            ".find(c => c.querySelector('.what .mono')?.textContent === 'config.bridge.pricing'); " +
            "if (!await until(permCard)) return {step: 'detail'}; " +
            "button(permCard(), 'Always allowed').click(); " +
            "const allowed = await until(() => button(permCard(), 'Always allowed')?.classList.contains('on') ? true : null); " +
            "if (!allowed) return {step: 'mode'}; " +
            "const switchFor = (title) => cardFor(title)?.querySelector('.switch'); " +
            "switchFor('Enabled').click(); " +
            "if (!await until(() => switchFor('Enabled')?.getAttribute('aria-checked') === 'true')) return {step: 'enable'}; " +
            "const afterEnable = await window.freehand.plugins.list(); " +
            "close(); await wait(100); " +
            "void openSettings('pricing'); " +
            "if (!await until(() => document.querySelector('dialog.settings .pricer-tabs'))) return {step: 'pricing-tab'}; " +
            "const rate = await call('pricing.upsertRate', {name: '标准价', inputMiss: 2, inputHit: 0.2, cacheWrite: 2, output: 8}); " +
            "if (!rate.ok) return {step: 'rate', error: rate.error}; " +
            "const rateId = rate.result.rates[0]._id; " +
            "const rule = await call('pricing.upsertRule', {name: '标准规则', rateId}); " +
            "if (!rule.ok) return {step: 'rule', error: rule.error}; " +
            "const ruleId = rule.result.rules[0]._id; " +
            "const plan = await call('pricing.upsertPlan', {name: 'DeepSeek 方案', alias: '默认', ruleIds: [ruleId]}); " +
            "if (!plan.ok) return {step: 'plan', error: plan.error}; " +
            "const planId = plan.result.plans[0]._id; " +
            "const model = await call('pricing.upsertModel', {model: 'deepseek-flash', provider: 'conn-smoke', planId, enabled: true}); " +
            "if (!model.ok) return {step: 'model', error: model.error}; " +
            "close(); await wait(100); " +
            "void openSettings('pricing'); " +
            "const bound = await until(() => cardFor('deepseek-flash @ conn-smoke')); " +
            "if (!bound) return {step: 'pricing-list'}; " +
            "const pricingList = bound.querySelector('.what span')?.textContent || ''; " +
            "close(); await wait(100); " +
            "const record = afterEnable.result?.[0]; " +
            "return {installed: installed.result?.status, permissionTable, " +
            "mode: record?.permissions?.find(p => p.name === 'config.bridge.pricing')?.mode, " +
            "enabled: record?.status, grants: record?.grants, pricingList, pricingTab: true}; })(" +
            JSON.stringify(process.env.FREEHAND_PLUGIN_SMOKE_PACKAGE) + ")");
          const publishedPath = path.join(process.env.FREEHAND_PRICING_PUBLISH_DIR || "", "pricing.json");
          report.pricingPublished = fs.existsSync(publishedPath);
          if (report.pricingPublished) {
            try {
              const file = JSON.parse(fs.readFileSync(publishedPath, "utf8"));
              const entry = (file.entries || [])[0] || {};
              report.pricingPublished = { schema: file.schema, entries: (file.entries || []).length,
                provider: entry.provider, model: entry.model, input: entry.pricing?.input, output: entry.pricing?.output };
            } catch (error) { report.pricingPublished = String(error); }
          }
          const cleanup = await win.webContents.executeJavaScript(
            "(async () => { const wait = (ms) => new Promise(r => setTimeout(r, ms)); " +
            "const until = async (fn) => { for (let i = 0; i < 160; i++) { const v = fn(); if (v) return v; " +
            "await wait(50); } return null; }; " +
            "const pane = () => document.querySelector('dialog.settings .pane'); " +
            "const cardFor = (title) => [...document.querySelectorAll('dialog.settings .card')] " +
            ".find(c => c.querySelector('.what b')?.textContent === title); " +
            "const button = (root, text) => [...(root?.querySelectorAll('button') || [])] " +
            ".find(b => b.textContent === text); " +
            "const switchFor = (title) => cardFor(title)?.querySelector('.switch'); " +
            "void openSettings('plugins'); " +
            "const card2 = await until(() => cardFor('计价器')); if (!card2) return {step: 'list2'}; " +
            "card2.querySelector('.what').click(); " +
            "if (!await until(() => switchFor('Enabled'))) return {step: 'detail2'}; " +
            "switchFor('Enabled').click(); " +
            "if (!await until(() => switchFor('Enabled')?.getAttribute('aria-checked') === 'false')) return {step: 'disable'}; " +
            "const afterDisable = await window.freehand.plugins.list(); " +
            "button(pane(), 'Uninstall').click(); " +
            "const ask = await until(() => [...document.querySelectorAll('dialog')] " +
            ".find(d => !d.classList.contains('settings') && button(d, 'Uninstall'))); " +
            "if (!ask) return {step: 'confirm'}; button(ask, 'Uninstall').click(); " +
            "const empty = await until(() => pane()?.querySelector('.card.empty')); " +
            "const afterUninstall = await window.freehand.plugins.list(); " +
            "document.querySelector('dialog.settings .settings-close')?.click(); await wait(100); " +
            "return {disabled: afterDisable.result?.[0]?.status, empty: Boolean(empty), " +
            "remaining: afterUninstall.result?.length}; })()");
          report.pluginsFlow = { ...report.pluginsFlow, ...cleanup };
          report.pricingPublishedAfterUninstall = fs.existsSync(publishedPath);
        }
        const frame = await smokeFrame(win.webContents);
        if (process.env.FREEHAND_DESKTOP_SHOT) fs.writeFileSync(process.env.FREEHAND_DESKTOP_SHOT, frame.toPNG());
        console.log(JSON.stringify(report));
        passed = report.page && report.ready && report.bridge === "function";
      } catch (error) {
        console.error("The desktop smoke check could not capture a rendered page.");
        if (error.message === "Still waiting for service icons") console.error("Service icons still show initials.");
      }
      // Only this smoke profile owns the service. Release its installed executable before uninstalling.
      try {
        await callService("/api/shutdown", {});
        app.exit(passed ? 0 : 1);
      } catch {
        app.exit(1);
      }
    });
  }
  if (!SMOKE) {
    let shown = false;
    const reveal = () => {
      if (shown || !win || win.isDestroyed()) return;
      shown = true;
      win.show();
    };
    win.once("ready-to-show", reveal);
    // a page that failed to load, or never drew, still gets its window
    win.webContents.once("did-finish-load", reveal);
    win.webContents.once("did-fail-load", reveal);
  }
  win.webContents.on("did-finish-load", showServiceUpdate);
  win.loadURL(url);
  win.webContents.on("did-navigate-in-page", (_event, target, isMainFrame) => {
    if (isMainFrame) {
      const url = new URL(target);
      if (url.origin === allowedOrigin) remember({ session: url.hash });
    }
  });
  win.on("closed", () => { win = null; notices.close(); });
}

// 插件 sidecar 状态：渲染层只读，不暴露端口与令牌。
ipcMain.handle("plugins-status", (event) => {
  assertTrusted(event);
  return pluginSidecar ? pluginSidecar.status() : { available: false, state: "stopped" };
});
// 插件窄桥统一入口：只转发固定方法，令牌与端口不下发到渲染层。
async function callPluginSidecar(method, params = {}) {
  const state = pluginSidecar ? pluginSidecar.status() : { available: false, error: "Plugin runtime is not started." };
  if (!state.available) return { ok: false, error: state.error || "Plugin runtime is not available." };
  try {
    return { ok: true, result: await pluginSidecar.call(method, params) };
  } catch (error) {
    return { ok: false, error: error.message };
  }
}
// 插件权限询问：sidecar 返回 permissionRequest 时交给渲染层弹 Android 式授权框，等待用户选择（60 秒超时按拒绝）。
const pendingPermissionRequests = new Map();
function requestRendererPermission(request) {
  return new Promise((resolve) => {
    if (!win || win.isDestroyed()) { resolve("deny"); return; }
    const requestId = String(request?.requestId || `permission-${Date.now()}`);
    const timer = setTimeout(() => { pendingPermissionRequests.delete(requestId); resolve("deny"); }, 60000);
    pendingPermissionRequests.set(requestId, (decision) => {
      clearTimeout(timer);
      resolve(["once", "always"].includes(decision) ? decision : "deny");
    });
    win.webContents.send("plugin-permission-request", { ...request, requestId });
  });
}
ipcMain.on("plugins-permission-response", (event, message) => {
  if (!trusted(event)) return;
  const resolver = pendingPermissionRequests.get(message?.requestId);
  if (!resolver) return;
  pendingPermissionRequests.delete(message.requestId);
  resolver(message?.decision);
});
// 执行插件调用；遇到权限询问时先弹框，再按结果拒绝、总是允许（写回权限）或仅本次允许后重试。
async function runPluginCall(id, method, params) {
  const reply = await callPluginSidecar("plugin.call", { id, method, params });
  const request = reply.ok ? reply.result?.permissionRequest : null;
  if (!request) return reply;
  const decision = await requestRendererPermission(request);
  if (decision === "deny") return { ok: false, error: "PermissionDenied" };
  if (decision === "always") {
    const granted = await callPluginSidecar("plugin.setPermission", { id, capability: request.capability, mode: "allow" });
    if (!granted.ok) return granted;
  }
  const retryParams = decision === "once" ? { ...params, approval: "once" } : params;
  return callPluginSidecar("plugin.call", { id, method, params: retryParams });
}
// 共享状态：sidecar 内存事件日志由主进程轮询，变更经 IPC 推给渲染层的 PluginStateClient（渲染层无轮询）。
let stateWatchTimer = null;
let stateEventSeq = 0;
function startPluginStateWatch() {
  if (stateWatchTimer) return;
  stateWatchTimer = setInterval(async () => {
    if (!pluginSidecar || !win || win.isDestroyed()) return;
    try {
      const payload = await pluginSidecar.call("state.events", { since: stateEventSeq });
      const seq = Number(payload?.seq ?? 0);
      const events = Array.isArray(payload?.events) ? payload.events : [];
      if (seq > stateEventSeq) stateEventSeq = seq;
      for (const value of events) win.webContents.send("plugin-state-changed", value);
    } catch { /* sidecar 重启或未就绪时下个周期再试 */ }
  }, 300);
  if (stateWatchTimer.unref) stateWatchTimer.unref();
}
ipcMain.handle("plugins-state-get", async (event, request) => {
  assertTrusted(event);
  const id = typeof request?.id === "string" ? request.id : "";
  const namespace = typeof request?.namespace === "string" ? request.namespace : "";
  if (!id || !namespace) return { ok: false, error: "InvalidRequest" };
  return callPluginSidecar("state.get", { plugin_id: id, namespace });
});
ipcMain.handle("plugins-state-list", async (event, request) => {
  assertTrusted(event);
  const id = typeof request?.id === "string" ? request.id : "";
  if (!id) return { ok: false, error: "InvalidRequest" };
  return callPluginSidecar("state.list", { plugin_id: id });
});
ipcMain.handle("plugins-state-set", async (event, request) => {
  assertTrusted(event);
  const id = typeof request?.id === "string" ? request.id : "";
  const namespace = typeof request?.namespace === "string" ? request.namespace : "";
  if (!id || !namespace) return { ok: false, error: "InvalidRequest" };
  const params = { plugin_id: id, namespace, value: request?.value ?? null };
  if (Number.isInteger(request?.expectedRevision)) params.expectedRevision = request.expectedRevision;
  const reply = await callPluginSidecar("state.set", params);
  const prompt = reply.ok ? reply.result?.permissionRequest : null;
  if (!prompt) return reply;
  const decision = await requestRendererPermission(prompt);
  if (decision === "deny") return { ok: false, error: "PermissionDenied" };
  if (decision === "always") {
    const granted = await callPluginSidecar("plugin.setPermission", { id, capability: prompt.capability, mode: "allow" });
    if (!granted.ok) return granted;
  }
  return callPluginSidecar("state.set", decision === "once" ? { ...params, approval: "once" } : params);
});
// 只读能力目录。
ipcMain.handle("plugins-capabilities", async (event) => {
  assertTrusted(event);
  const reply = await callPluginSidecar("capabilities.get");
  return reply.ok ? { ok: true, ...reply.result } : reply;
});
ipcMain.handle("plugins-list", async (event) => {
  assertTrusted(event);
  return callPluginSidecar("plugin.list");
});
// 安装包目录选择：不写入工作目录记忆，避免影响新会话的默认文件夹。
ipcMain.handle("plugins-pick-folder", async (event) => {
  assertTrusted(event);
  const picked = await dialog.showOpenDialog(win, { title: "Choose a plugin folder", properties: ["openDirectory"] });
  return picked.canceled || !picked.filePaths.length ? null : picked.filePaths[0];
});
ipcMain.handle("plugins-install", async (event, sourceDir) => {
  assertTrusted(event);
  if (typeof sourceDir !== "string" || !sourceDir || sourceDir.includes("\0")) {
    return { ok: false, error: "InvalidSource" };
  }
  return callPluginSidecar("plugin.install", { source_dir: sourceDir });
});
ipcMain.handle("plugins-enable", async (event, request) => {
  assertTrusted(event);
  const id = typeof request?.id === "string" ? request.id : "";
  const grants = Array.isArray(request?.grants) ? request.grants.filter((item) => typeof item === "string") : [];
  if (!id) return { ok: false, error: "InvalidRequest" };
  return callPluginSidecar("plugin.enable", { id, grants });
});
// 单个权限模式：allow 总是允许、ask 使用时提示、deny 关闭；只影响行为，不改变启用状态。
ipcMain.handle("plugins-set-permission", async (event, request) => {
  assertTrusted(event);
  const id = typeof request?.id === "string" ? request.id : "";
  const capability = typeof request?.capability === "string" ? request.capability : "";
  const mode = ["allow", "ask", "deny"].includes(request?.mode) ? request.mode : "";
  if (!id || !capability || !mode) return { ok: false, error: "InvalidRequest" };
  return callPluginSidecar("plugin.setPermission", { id, capability, mode });
});
// 插件作用域 RPC：当前承载计价器（pricing.*）的数据读写与连接列表。
ipcMain.handle("plugins-call", async (event, request) => {
  assertTrusted(event);
  const id = typeof request?.id === "string" ? request.id : "";
  const method = typeof request?.method === "string" ? request.method : "";
  const params = request?.params && typeof request.params === "object" && !Array.isArray(request.params) ? request.params : {};
  if (!id || !method) return { ok: false, error: "InvalidRequest" };
  return runPluginCall(id, method, params);
});
ipcMain.handle("plugins-disable", async (event, id) => {
  assertTrusted(event);
  if (typeof id !== "string" || !id) return { ok: false, error: "InvalidRequest" };
  return callPluginSidecar("plugin.disable", { id });
});
// 重新加载插件（热替换）：从插件源目录重新复制、原子切换并重载已激活插件。
ipcMain.handle("plugins-reload", async (event, id) => {
  assertTrusted(event);
  const params = typeof id === "string" && id ? { id } : {};
  return callPluginSidecar("plugin.reload", params);
});
ipcMain.handle("plugins-uninstall", async (event, id) => {
  assertTrusted(event);
  if (typeof id !== "string" || !id) return { ok: false, error: "InvalidRequest" };
  return callPluginSidecar("plugin.uninstall", { id });
});
ipcMain.handle("pick-folder", (event) => { assertTrusted(event); return pickFolder(); });
ipcMain.handle("last-folder", (event) => { assertTrusted(event); return selectedFolder(); });
ipcMain.on("folder", (event, folder) => { if (trusted(event)) rememberFolder(folder); });
ipcMain.on("focus", (event) => {                     // a notification of the page was clicked
  if (!trusted(event) || !win) return;
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
});
// A turn ended out of sight, with notifications on: Freehand's own card (notice.js), which needs no signature.
const notices = createNotices({ BrowserWindow, screen, platform: process.platform, onOpen(id) {
  if (!win) return;
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
  if (id) tell("session", id);
} });
ipcMain.on("notify", (event, title, body, id, look) => {
  if (!trusted(event) || !win || win.isFocused()) return;
  look = look && typeof look === "object" ? look : {};
  void notices.show({ title: String(title || "Freehand").slice(0, 200), body: String(body || "").slice(0, 500),
                      id: String(id || ""), ok: Boolean(look.ok), dark: Boolean(look.dark),
                      lang: String(look.lang || "en").slice(0, 16) });
});
ipcMain.on("notice-resize", (event, height) => notices.resized(event.sender, height));
ipcMain.on("notice-open", (event, id) => notices.clicked(event.sender, id));
ipcMain.on("notice-pointer", (event, over) => notices.pointer(event.sender, over));
ipcMain.on("attention", (event) => {                 // a turn ended while the person was looking elsewhere
  if (!trusted(event) || !win || win.isFocused()) return;
  unseenTurns += 1;
  if (app.dock) app.dock.setBadge(String(unseenTurns));
  else if (process.platform === "win32") {
    // Windows fixes native overlays at the lower right. Compose the window icon for an upper-right count.
    taskbarArt ??= nativeImage.createFromPath(ICON).resize({ width: 128 }).toDataURL();
    win.webContents.send("taskbar-badge", unseenTurns, taskbarArt);
  } else win.flashFrame(true);
});
ipcMain.on("taskbar-badge", (event, count, png) => {
  // Drawing in the renderer takes a round trip. A focus change or another turn can supersede it.
  if (process.platform !== "win32" || !trusted(event) || !win || win.isFocused() || !unseenTurns) return;
  if (count !== unseenTurns || typeof png !== "string" || !png.startsWith("data:image/png;base64,")) return;
  win.setIcon(nativeImage.createFromDataURL(png));
});

// A check of a build is an app of its own: with the app's folder it would find the open app's lock and quit at once,
// reporting nothing, as if it had passed (and bring the open app's window forward).
if (SMOKE) {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "freehand-smoke-"));
  app.setPath("userData", profile);
  process.env.FREEHAND_HOME = path.join(profile, "home");
  process.env.FREEHAND_PRICING_PUBLISH_DIR = path.join(profile, "publish");
  process.env.FREEHAND_SMOKE_PROFILE = profile;
}
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
  app.on("before-quit", () => {
    app.isQuitting = true;                           // the server and its running turns carry on
    if (stateWatchTimer) { clearInterval(stateWatchTimer); stateWatchTimer = null; }
    if (pluginSidecar) void pluginSidecar.stop();
  });
  app.on("window-all-closed", () => app.quit());
  process.on("exit", () => { if (pluginSidecar) pluginSidecar.killNow(); });
  app.whenReady().then(async () => {
    if (app.dock && !app.isPackaged) app.dock.setIcon(DOCK_ICON);   // run from source, the Dock would show Electron's
    buildMenu();
    // sidecar 启动失败不影响主界面，状态由 preload 窄桥按需查询。
    pluginSidecar = new PluginSidecar({
      home: process.env.FREEHAND_HOME || path.join(os.homedir(), ".freehand"),
      version: app.getVersion(),
    });
    void pluginSidecar.start();
    startPluginStateWatch();
    await launchWithRecovery();
  });
}

const recoveryPath = () => path.join(app.getPath("userData"), "draft-recovery.json");
function trusted(event) {
  const source = event?.senderFrame?.url || "";
  try { return event.sender === win?.webContents && new URL(source).origin === allowedOrigin; } catch { return false; }
}
function assertTrusted(event) {
  if (!trusted(event)) throw new Error("Untrusted window");
}
async function callService(route, body, url = address) {
  const base = new URL(url);
  const result = await fetch(base.origin + route, { method: body === undefined ? "GET" : "POST",
    headers: { Authorization: `Bearer ${base.searchParams.get("token")}`, "Content-Type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }), signal: AbortSignal.timeout(10000) });
  const data = await result.json();
  if (!result.ok) throw new Error(data.error || "The local service refused this operation.");
  return data;
}
async function replayRecovery() {
  const changes = recovery.read(recoveryPath());
  if (Object.keys(changes).length) {
    await callService("/api/workbench/state", { changes });
    recovery.ack(recoveryPath(), changes);
  }
}
async function restartService(stop = true, bin = serviceBin) {
  if (restarting) return restarting;
  restarting = (async () => {
    const hash = win ? new URL(win.webContents.getURL()).hash : readState().session || "";
    if (win) await win.webContents.executeJavaScript(
      "keepDraft(); saveDrafts(); document.body.inert = true; notice('Reconnecting to the local service…'); " +
      "window.freehandStorage?.flush()");
    if (stop && address) {
      await callService("/api/shutdown", {});
      await new Promise((resolve) => setTimeout(resolve, 750));
    }
    const server = await startServer(bin);
    serviceStale = server.stale;
    if (server.stale && server.url === address) {
      showServiceUpdate();
      return;                                         // it became busy again: leave its page and stream in place
    }
    address = server.url;
    allowedOrigin = new URL(address).origin;
    await replayRecovery();
    if (win) await win.loadURL(address + hash);
  })();
  try { await restarting; } finally {
    restarting = null;
    if (win) win.webContents.executeJavaScript("document.body.inert = false").catch(() => {});
  }
}
async function launchWithRecovery() {
  let error = "";
  while (true) {
    serviceBin = findFreehand();
    if (serviceBin) {
      try {
        const server = await startServer(serviceBin);
        address = server.url;
        serviceStale = server.stale;
        await replayRecovery();
        createWindow(address + (readState().session || ""));
        keepServer(serviceBin);
        if (!DEVELOPMENT && !SMOKE) setTimeout(() => checkUpdates(), 15000);
        return;
      } catch (failure) { error = failure.message; }
    } else error = "The bundled CLI is missing. Reinstall Freehand, or choose an existing CLI for development.";
    if (SMOKE) { app.exit(1); return; }
    const answer = await dialog.showMessageBox({ type: "error", title: "Freehand recovery",
      message: "The local service could not start",
      detail: error + "\n\nConversations and credentials were not removed.",
      buttons: ["Retry", "Choose CLI…", "Open data folder", "Installation help", "Quit"], defaultId: 0, cancelId: 4 });
    if (answer.response === 4) { app.quit(); return; }
    if (answer.response === 1) {
      const chosen = await dialog.showOpenDialog({ title: "Choose the freehand executable", properties: ["openFile"] });
      if (!chosen.canceled && chosen.filePaths[0]) remember({ cli: chosen.filePaths[0] });
    }
    if (answer.response === 2) await shell.openPath(process.env.FREEHAND_HOME || path.join(os.homedir(), ".freehand"));
    if (answer.response === 3) await dialog.showMessageBox({ type: "info", message: "Development installation",
      detail: "To install from a source checkout, run:\n\n" + INSTALL });
  }
}
ipcMain.handle("file-thumbnail", async (event, file) => {
  if (!trusted(event)) throw new Error("Untrusted window");
  // Ask the OS for a thumbnail, never launch the file or a document application. Unsupported types stay as icons.
  if (!["darwin", "win32"].includes(process.platform) || typeof file !== "string" || file.includes("\0")
    || !path.isAbsolute(file) || /^(?:\\\\|\/\/)/.test(file)
    || !/\.(pdf|xlsx?|ods|docx?|odt|pptx?|odp|pages|numbers|key)$/i.test(file)) return "";
  try {
    const stat = await fs.promises.stat(file);
    if (!stat.isFile() || stat.size > 64_000_000) return "";
    const image = await nativeImage.createThumbnailFromPath(file, { width: 320, height: 180 });
    return image.isEmpty() ? "" : image.toDataURL();
  } catch { return ""; }
});
ipcMain.handle("save-as", async (event, name) => {
  if (!trusted(event)) throw new Error("Untrusted window");
  const result = await dialog.showSaveDialog(win, { defaultPath: path.basename(String(name || "artifact")) });
  return result.canceled ? null : result.filePath;
});
ipcMain.handle("restart-service", async (event) => {
  if (!trusted(event)) throw new Error("Untrusted window");
  await restartService(true);
  return { ok: true };
});
ipcMain.handle("save-ui-state", (event, changes) => {
  if (!trusted(event)) throw new Error("Untrusted window");
  recovery.save(recoveryPath(), changes);
});
ipcMain.handle("ack-ui-state", (event, changes) => {
  if (!trusted(event)) throw new Error("Untrusted window");
  recovery.ack(recoveryPath(), changes);
});
let installedUpdates = null;
async function checkUpdates() {
  if (DEVELOPMENT) return { message: "Updates are available in installed releases, not development builds." };
  if (!installedUpdates) {
    const metadata = require("./package.json");
    let packageType = process.env.APPIMAGE ? "AppImage" : "";
    if (process.platform === "linux" && !packageType) {
      try { packageType = fs.readFileSync(path.join(process.resourcesPath, "package-type"), "utf8").trim(); }
      catch { /* unpacked Linux builds use manual downloads */ }
    }
    const { createUpdates, prepareMacInstall } = require("./updates");
    installedUpdates = createUpdates({ currentVersion: app.getVersion(),
      channel: metadata.freehandUpdateChannel, macSigned: metadata.freehandMacSigned === true,
      platform: process.platform, arch: app.runningUnderARM64Translation ? "arm64" : process.arch, packageType,
      getUpdater: () => require("electron-updater").autoUpdater,
      showDialog: (options) => dialog.showMessageBox(win, options), openExternal: (url) => shell.openExternal(url),
      callService, prepareInstall: () => prepareMacInstall(require("electron").autoUpdater),
      recoverService: () => restartService(false), saveDrafts: async () => {
        if (!win || win.isDestroyed()) throw new Error("No window to save");
        await win.webContents.executeJavaScript("keepDraft(); saveDrafts(); window.freehandStorage?.flush()");
      },
    });
  }
  return installedUpdates();
}
ipcMain.handle("check-updates", (event) => {
  if (!trusted(event)) throw new Error("Untrusted window");
  return checkUpdates();
});

// The page's theme can differ from the system's: the window's buttons on Windows are drawn in the page's ink.
ipcMain.on("title-bar", (event, symbolColor) => {
  if (!trusted(event) || process.platform !== "win32" || typeof symbolColor !== "string"
    || !/^#[0-9a-f]{6}$/i.test(symbolColor)) return;
  win.setTitleBarOverlay({ color: TITLE_BAR_CLEAR, symbolColor, height: TITLE_BAR_HEIGHT });
});

ipcMain.handle("set-shortcuts", (event, keys) => {
  if (!trusted(event) || !keys || typeof keys !== "object") throw new Error("Untrusted shortcut request");
  const allowed = new Set(["new", "switcher", "settings", "sidebar", "files", "git", "terminal", "tasks", "health",
    "panel"]);
  const values = Object.values(keys);
  if (new Set(values).size !== values.length || Object.entries(keys).some(([key, value]) => !allowed.has(key)
    || typeof value !== "string" || !/^(?:Mod\+)?(?:Alt\+)?(?:Shift\+)?[A-Z0-9,./;`=-]$/.test(value)
    || !value.includes("+") || ["Mod+Q", "Mod+W", "Mod+R", "Mod+L", "Mod+T", "Mod+C", "Mod+V", "Mod+X",
      "Mod+Z", "Mod+A"].includes(value))) throw new Error("Invalid or conflicting shortcut");
  remember({ shortcuts: keys });
  buildMenu();
});
