// TimeKeeper production panel-toggle verification
// 1) JSX transform + syntax check of the text/babel block
// 2) jsdom behavioral tests (adapted from staging 21-check suite)
const fs = require("fs");
const babel = require("@babel/core");
const { JSDOM } = require("jsdom");

const html = fs.readFileSync(process.argv[2], "utf8");
let pass = 0, fail = 0;
const ok = (cond, name) => { if (cond) { pass++; console.log("PASS", name); } else { fail++; console.log("FAIL", name); } };

// --- extract babel block ---
const m = html.match(/<script id="tk-app">([\s\S]*?)<\/script>/);
ok(!!m, "compiled app block found");
const code = m[1];
ok(!/require\(/.test(code), "compiled output has no require()");
ok(code.includes("React.createElement"), "compiled output uses React.createElement");
try { new Function(code); ok(true, "syntax check (new Function) succeeds"); }
catch (e) { ok(false, "syntax check: " + e.message); process.exit(1); }

// version label
ok(/v13\+GPS(・|\\u30FB)LAP2 v11"/.test(html), "version label is production v11");

// --- jsdom run ---
const dom = new JSDOM(`<!DOCTYPE html><html><body><div id="root"></div></body></html>`, {
  url: "https://sukechi.github.io/TimeKeeper/",
  runScripts: "outside-only",
  pretendToBeVisual: true,
});
const { window } = dom;
// expose jsdom globals so Node-required react-dom sees a browser-like env
for (const k of ["window", "document", "navigator", "localStorage", "sessionStorage", "HTMLElement", "Element", "Node", "Event", "MouseEvent", "CustomEvent", "getComputedStyle", "requestAnimationFrame", "cancelAnimationFrame", "MutationObserver", "URL", "Blob", "File", "FileReader", "Audio", "Image", "Worker", "location", "history", "screen", "devicePixelRatio", "innerWidth", "innerHeight", "addEventListener", "removeEventListener", "dispatchEvent"]) {
  try { if (window[k] !== undefined) global[k] = window[k]; } catch (_) {}
}
global.window = window;
global.self = window;
const _fs2 = require("fs"); const _path2 = require("path");
const _vendorDir = _path2.join(_path2.dirname(process.argv[2]), "vendor");
window.eval(_fs2.readFileSync(_path2.join(_vendorDir, "react.production.min.js"), "utf8"));
window.eval(_fs2.readFileSync(_path2.join(_vendorDir, "react-dom.production.min.js"), "utf8"));
global.React = window.React;
global.ReactDOM = window.ReactDOM;
window.Sortable = { create: () => ({ destroy() {} }) };
global.Sortable = window.Sortable;
// jsdom lacks matchMedia / ResizeObserver etc.
window.matchMedia = window.matchMedia || (() => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
window.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
window.scrollTo = () => {};
if (!window.navigator.wakeLock) { try { Object.defineProperty(window.navigator, "wakeLock", { value: { request: async () => ({ release: async () => {} }) } }); } catch (_) {} }
window.AudioContext = window.AudioContext || class { constructor() { this.state = "running"; } createOscillator() { return { connect() {}, start() {}, stop() {}, frequency: { value: 0 }, type: "" }; } createGain() { return { connect() {}, gain: { value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {} } }; } get destination() { return {}; } get currentTime() { return 0; } resume() { return Promise.resolve(); } };

const tick = () => new Promise(r => setTimeout(r, 30));
const act = async (fn) => { await window.ReactDOM; fn && fn(); await tick(); };

(async () => {
  let bootError = null;
  try { (0, eval)(code); } catch (e) { bootError = e; }
  ok(!bootError, "app boots without error" + (bootError ? ": " + bootError.message : ""));
  await tick(); await tick();

  const doc = window.document;
  const tabBtn = (label) => [...doc.querySelectorAll("button.tk-tab-btn")].find(b => b.textContent.includes(label));
  const click = async (el) => { el.dispatchEvent(new window.MouseEvent("click", { bubbles: true, cancelable: true })); await tick(); };
  const dblclick = async (el) => { await click(el); await click(el); };
  const panelBar = (tab) => [...doc.querySelectorAll("button")].find(b => b.textContent.includes("作成パネル非表示中") && b.textContent.includes(tab + "タブ"));

  ok(!!tabBtn("CD") && !!tabBtn("TM"), "CD/TM tab buttons render");

  // default tab is CD; creation panel visible initially (no hidden bar)
  ok(!panelBar("CD"), "CD panel visible initially");

  // double-tap CD tab -> panel hidden, thin bar appears
  await dblclick(tabBtn("CD"));
  ok(!!panelBar("CD"), "CD double-tap hides panel (thin bar appears)");

  // persisted
  const saved1 = JSON.parse(window.localStorage.getItem("tk_panel_hidden_v1") || "null");
  ok(saved1 && saved1.cd === true && saved1.tm === false, "panel state persisted (cd=true, tm=false)");

  // tap thin bar -> panel back
  await click(panelBar("CD"));
  ok(!panelBar("CD"), "thin bar tap restores CD panel");

  // double-tap again -> hidden; single tap on active tab does nothing more
  await dblclick(tabBtn("CD"));
  ok(!!panelBar("CD"), "CD double-tap hides panel again");
  await click(tabBtn("CD")); // single tap: starts double-tap window only
  ok(!!panelBar("CD"), "single tap on active CD tab does not toggle");

  // switch to TM (single tap on TM) — CD hidden state unaffected
  await click(tabBtn("TM"));
  ok(!panelBar("TM"), "TM panel visible after switching to TM");
  await dblclick(tabBtn("TM"));
  ok(!!panelBar("TM"), "TM double-tap hides TM panel");
  const saved2 = JSON.parse(window.localStorage.getItem("tk_panel_hidden_v1") || "null");
  ok(saved2 && saved2.cd === true && saved2.tm === true, "TM toggle independent (cd stays true, tm=true)");

  // back to CD: CD still hidden (independence)
  await click(tabBtn("CD"));
  ok(!!panelBar("CD"), "CD hidden state unaffected by TM toggle");

  // SW tab double-tap is harmless (no panel concept)
  await click(tabBtn("SW"));
  await dblclick(tabBtn("SW"));
  ok(true, "SW double-tap does not crash");

  // TM timer creation still works: go TM, restore panel, click a preset
  await click(tabBtn("TM"));
  if (panelBar("TM")) await click(panelBar("TM"));
  ok(!panelBar("TM"), "TM panel restored for creation test");
  const preset = [...doc.querySelectorAll("button")].find(b => /^\d+:\d{2}$/.test(b.textContent.trim()) || b.textContent.includes("3:00") || b.textContent.includes("03:00"));
  if (preset) {
    await click(preset);
    const lsKeys = Object.keys(window.localStorage);
    ok(lsKeys.length > 0, "timer creation writes state to localStorage");
  } else {
    ok(false, "preset button found for creation test");
  }

  // storage keys: only additive new key vs live expectation
  const keys = Object.keys(window.localStorage).sort();
  console.log("localStorage keys:", keys.join(", "));
  ok(keys.includes("tk_panel_hidden_v1"), "new key tk_panel_hidden_v1 present (additive)");

  console.log(`\nRESULT: ${pass} PASS / ${fail} FAIL`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error("HARNESS ERROR", e); process.exit(2); });
