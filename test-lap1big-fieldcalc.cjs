// TimeKeeper SW LAP1 big display + CALC field-calc verification (production v11)
const fs = require("fs");
const { JSDOM } = require("jsdom");

const html = fs.readFileSync(process.argv[2], "utf8");
let pass = 0, fail = 0;
const ok = (cond, name) => { if (cond) { pass++; console.log("PASS", name); } else { fail++; console.log("FAIL", name); } };
const near = (got, want, eps, name) => ok(Math.abs(got - want) <= (eps || 0.001), name + " (got " + got + ", want " + want + ")");

const m = html.match(/<script id="tk-app">([\s\S]*?)<\/script>/);
ok(!!m, "compiled app block found");
const code = m[1];
try { new Function(code); ok(true, "syntax check succeeds"); } catch (e) { ok(false, "syntax check: " + e.message); process.exit(1); }
ok(!html.includes("tk_sw_race_v1") && !html.includes("RaceManager"), "race mode code removed");
ok(html.includes("lap1big-root") && html.includes("FieldCalcManager"), "lap1big/fieldcalc present");

const dom = new JSDOM(`<!DOCTYPE html><html><body><div id="root"></div></body></html>`, {
  url: "https://sukechi.github.io/TimeKeeper/",
  runScripts: "outside-only",
  pretendToBeVisual: true,
});
const { window } = dom;
for (const k of ["window", "document", "navigator", "localStorage", "sessionStorage", "HTMLElement", "Element", "Node", "Event", "MouseEvent", "CustomEvent", "getComputedStyle", "requestAnimationFrame", "cancelAnimationFrame", "MutationObserver", "URL", "Blob", "File", "FileReader", "Audio", "Image", "Worker", "location", "history", "screen", "devicePixelRatio", "innerWidth", "innerHeight", "addEventListener", "removeEventListener", "dispatchEvent"]) {
  try { if (window[k] !== undefined) global[k] = window[k]; } catch (_) {}
}
global.window = window;
global.self = window;
const _path2 = require("path");
const _vendorDir = _path2.join(_path2.dirname(process.argv[2]), "vendor");
window.eval(fs.readFileSync(_path2.join(_vendorDir, "react.production.min.js"), "utf8"));
window.eval(fs.readFileSync(_path2.join(_vendorDir, "react-dom.production.min.js"), "utf8"));
global.React = window.React;
global.ReactDOM = window.ReactDOM;
window.Sortable = { create: () => ({ destroy() {} }) };
global.Sortable = window.Sortable;
window.matchMedia = window.matchMedia || (() => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
window.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
window.scrollTo = () => {};
if (!window.navigator.wakeLock) { try { Object.defineProperty(window.navigator, "wakeLock", { value: { request: async () => ({ release: async () => {} }) } }); } catch (_) {} }
window.AudioContext = window.AudioContext || class { constructor() { this.state = "running"; } createOscillator() { return { connect() {}, start() {}, stop() {}, frequency: { value: 0 }, type: "" }; } createGain() { return { connect() {}, gain: { value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {} } }; } get destination() { return {}; } get currentTime() { return 0; } resume() { return Promise.resolve(); } };
window.document.execCommand = () => true;

const tick = () => new Promise(r => setTimeout(r, 30));
const wait = (ms) => new Promise(r => setTimeout(r, ms));

(async () => {
  let bootError = null;
  try { (0, eval)(code); } catch (e) { bootError = e; }
  ok(!bootError, "app boots without error" + (bootError ? ": " + bootError.message : ""));
  await tick(); await tick();

  const doc = window.document;
  const T = window.__tkFieldCalcTest;
  ok(!!T, "test helpers exposed");

  // ---- pure helpers ----
  ok(T.lap1ValueMs({ num: 1, total: 60000, split: 60000 }) === 60000, "lap1 value: first lap uses total");
  ok(T.lap1ValueMs({ num: 2, total: 125000, split: 65000 }) === 65000, "lap1 value: later lap uses split");
  ok(T.lap1ValueMs(null) === 0, "lap1 value: null lap is 0");
  near(T.fcPaceSecPerKm(42.195, 10800), 255.96, 0.01, "pace sec/km");
  ok(T.fcFmtPace(255.96) === "4:16/km", "pace format");
  ok(T.fcParseTimeText("1:32:10") === 5530, "parse H:MM:SS");
  ok(T.fcParseTimeText("90") === 5400, "parse plain number as minutes");
  ok(T.fcParsePaceText("4:30") === 270, "parse pace M:SS");
  near(T.fcPredictFinishSec(30, 7800, 42.195, 25, 6480, false), 10970.7, 0.01, "predict avg pace");
  near(T.fcPredictFinishSec(30, 7800, 42.195, 25, 6480, true), 11019.48, 0.01, "predict recent pace");
  const gate = T.fcGateCalc(35, 16200, 30, 13200);
  ok(gate && gate.neededPace === 600 && gate.marginSec === 800, "gate needed pace + margin");
  const gateNg = T.fcGateCalc(35, 14000, 30, 13200);
  ok(gateNg && gateNg.marginSec < 0, "gate negative margin detected");

  // ---- DOM helpers ----
  const tabBtn = (label) => [...doc.querySelectorAll("button.tk-tab-btn")].find(b => b.textContent.includes(label));
  const click = async (el) => { el.dispatchEvent(new window.MouseEvent("click", { bubbles: true, cancelable: true })); await tick(); };
  const dblclick = async (el) => { await click(el); await click(el); };
  const byTestId = (id) => doc.querySelector('[data-testid="' + id + '"]');
  const setVal = async (el, v) => {
    const proto = el.tagName === "TEXTAREA" ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, "value").set.call(el, v);
    el.dispatchEvent(new window.Event("input", { bubbles: true }));
    await tick();
  };
  const visible = (el) => { let n = el; while (n) { if (n.style && n.style.display === "none") return false; n = n.parentElement; } return !!el; };

  // ---- SW LAP1 big display ----
  await click(tabBtn("SW"));
  ok(!byTestId("lap1big-root"), "LAP1 big hidden before double-tap");
  ok(doc.body.textContent.includes("LAP2"), "normal SW shows LAP2 before toggle");

  // start in normal SW, record a lap, then switch to big display: timing must continue
  const startBtn = () => [...doc.querySelectorAll("button")].find(b => b.textContent.includes("スタート"));
  await click(startBtn());
  await wait(120);
  const lap1Btn = () => [...doc.querySelectorAll("button")].find(b => b.textContent.trim().startsWith("LAP1"));
  await click(lap1Btn());
  await wait(80);

  await dblclick(tabBtn("SW"));
  ok(visible(byTestId("lap1big-root")), "SW double-tap opens LAP1 big display");
  const rootText = byTestId("lap1big-root").textContent;
  ok(!rootText.includes("LAP2") && !rootText.includes("GPS"), "big display hides LAP2/GPS");
  ok(rootText.includes("TOTAL") && rootText.includes("LAP1"), "big display shows TOTAL and LAP1");
  ok(!!byTestId("lap1big-current") && !!byTestId("lap1big-total"), "current lap + total present");
  let rows = [...doc.querySelectorAll('[data-testid="lap1big-lap-row"]')];
  ok(rows.length === 1 && rows[0].textContent.includes("#1"), "lap recorded in normal SW carries into big display");
  ok(!!byTestId("lap1big-latest"), "latest lap highlight present");

  // timing continues in big mode; record second lap with big buttons
  const t1 = byTestId("lap1big-total").textContent;
  await wait(150);
  const t2 = byTestId("lap1big-total").textContent;
  ok(t1 !== t2, "total keeps counting after mode switch (" + t1 + " -> " + t2 + ")");
  await click(byTestId("lap1big-lap-btn"));
  rows = [...doc.querySelectorAll('[data-testid="lap1big-lap-row"]')];
  ok(rows.length === 2 && rows[0].textContent.includes("#2"), "big lap button records lap 2 (latest first)");

  // stop / resume / reset via big buttons
  await click(byTestId("lap1big-toggle-btn"));
  ok(byTestId("lap1big-toggle-btn").textContent.includes("再開"), "big toggle stops (shows resume)");
  await click(byTestId("lap1big-toggle-btn"));
  ok(byTestId("lap1big-toggle-btn").textContent.includes("停止"), "big toggle resumes (shows stop)");
  await click(byTestId("lap1big-toggle-btn"));
  await click(byTestId("lap1big-reset-btn"));
  rows = [...doc.querySelectorAll('[data-testid="lap1big-lap-row"]')];
  ok(rows.length === 0 && byTestId("lap1big-total").textContent.includes("00:00"), "big reset clears laps and total");

  // back to normal SW
  await dblclick(tabBtn("SW"));
  ok(!byTestId("lap1big-root") && doc.body.textContent.includes("LAP2"), "SW double-tap returns to normal stopwatch");

  // LAP1 state persisted in shared app state key
  const appState = JSON.parse(window.localStorage.getItem("tk_app_state_v1") || "null");
  ok(appState && appState.stopwatchState && Array.isArray(appState.stopwatchState.laps), "SW state persists via tk_app_state_v1");

  // ---- CALC field calc ----
  await click(tabBtn("CALC"));
  await dblclick(tabBtn("CALC"));
  ok(visible(byTestId("fc-pace-out")), "CALC double-tap opens field calc");
  ok(byTestId("fc-pace-out").textContent.includes("4:16/km"), "pace: 42.195km 3:00:00 -> 4:16/km");

  await click(byTestId("fc-solve-time"));
  await setVal(byTestId("fc-dist"), "10");
  await setVal(byTestId("fc-pace"), "4:30");
  ok(byTestId("fc-pace-out").textContent.includes("00:45:00"), "time: 4:30/km x 10km -> 00:45:00");

  await click(byTestId("fc-solve-dist"));
  await setVal(byTestId("fc-time"), "1:00:00");
  ok(byTestId("fc-pace-out").textContent.includes("13.33 km"), "dist: 4:30/km 1h -> 13.33km");

  await click(byTestId("fc-mode-predict"));
  ok(byTestId("fc-predict-out").textContent.includes("03:02:50"), "predict avg: 30km 2:10:00 -> 03:02:50");
  await click(byTestId("fc-basis-recent"));
  ok(byTestId("fc-predict-out").textContent.includes("03:03:39"), "predict recent pace -> 03:03:39");

  await click(byTestId("fc-mode-gate"));
  const gout = byTestId("fc-gate-out").textContent;
  ok(gout.includes("10:00/km") && gout.includes("余裕"), "gate: needed pace 10:00/km with margin");

  await dblclick(tabBtn("CALC"));
  ok(!visible(byTestId("fc-pace-out")), "CALC double-tap returns to normal calc");

  console.log(fail ? ("FAILURES " + fail) : "ALL PASS (" + pass + ")");
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error("ERROR", e); process.exit(1); });
