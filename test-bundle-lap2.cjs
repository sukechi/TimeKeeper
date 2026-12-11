// TimeKeeper LAP2 GPS-off segment-display verification (staging)
// 1) JSX transform + syntax check of the text/babel block
// 2) jsdom behavioral tests: GPS off manual segments / GPS <1km fallback / GPS >=1km km splits / mid-run toggle / reset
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

ok(/v13\+GPS(・|\\u30FB)LAP2 v11"/.test(html), "version label is production v11");
// label truncation must be gone from source (digits keep their own truncate, labels must not)
ok(!html.includes("text-ellipsis"), "source has no text-ellipsis (label truncation removed)");
ok(!html.includes("max-w-[80px]") && !html.includes("max-w-[140px]"), "source has no label max-width caps");

// --- fake clock (app reads Date.now for elapsed) ---
let fakeNow = 1700000000000;
Date.now = () => fakeNow;

// --- jsdom run ---
const dom = new JSDOM(`<!DOCTYPE html><html><body><div id="root"></div></body></html>`, {
  url: "https://sukechi.github.io/timekeeper-staging/",
  runScripts: "outside-only",
  pretendToBeVisual: true,
});
const { window } = dom;
for (const k of ["window", "document", "navigator", "localStorage", "sessionStorage", "HTMLElement", "Element", "Node", "Event", "MouseEvent", "CustomEvent", "getComputedStyle", "requestAnimationFrame", "cancelAnimationFrame", "MutationObserver", "URL", "Blob", "File", "FileReader", "Audio", "Image", "Worker", "location", "history", "screen", "devicePixelRatio", "innerWidth", "innerHeight", "addEventListener", "removeEventListener", "dispatchEvent"]) {
  try { if (window[k] !== undefined) global[k] = window[k]; } catch (_) {}
}
global.window = window;
global.self = window;
// Node's built-in navigator is getter-only; force the jsdom one so the app sees our geolocation mock
Object.defineProperty(global, "navigator", { value: window.navigator, configurable: true, writable: true });
const _fs2 = require("fs"); const _path2 = require("path");
const _vendorDir = _path2.join(_path2.dirname(process.argv[2]), "vendor");
window.eval(_fs2.readFileSync(_path2.join(_vendorDir, "react.production.min.js"), "utf8"));
window.eval(_fs2.readFileSync(_path2.join(_vendorDir, "react-dom.production.min.js"), "utf8"));
global.React = window.React;
global.ReactDOM = window.ReactDOM;
window.Sortable = { create: () => ({ destroy() {} }) };
global.Sortable = window.Sortable;
window.matchMedia = window.matchMedia || (() => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
window.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
window.scrollTo = () => {};
if (!window.navigator.wakeLock) { try { Object.defineProperty(window.navigator, "wakeLock", { value: { request: async () => ({ release: async () => {} }) } }); } catch (_) {} }
window.AudioContext = window.AudioContext || class { constructor() { this.state = "running"; } createOscillator() { return { connect() {}, start() {}, stop() {}, frequency: { value: 0 }, type: "" }; } createGain() { return { connect() {}, gain: { value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {} } }; } get destination() { return {}; } get currentTime() { return 0; } resume() { return Promise.resolve(); } };

// --- mock geolocation (capture watch callback) ---
let gpsOk = null;
Object.defineProperty(window.navigator, "geolocation", {
  value: {
    watchPosition: (okCb, errCb) => { gpsOk = okCb; return 1; },
    clearWatch: () => {},
  },
  configurable: true,
});
const M_PER_DEG = 6371000 * Math.PI / 180; // at lat 0
const sendPos = async (totalM) => {
  gpsOk({ coords: { latitude: 0, longitude: totalM / M_PER_DEG, accuracy: 5 }, timestamp: fakeNow });
  await tick();
};

const tick = () => new Promise(r => setTimeout(r, 30));

const LONG_CD_LABEL = "本番直前チェックと出演者への最終連絡事項の確認";
const LONG_TM_LABEL = "VTR明けのコメントフォローと次のコーナーへのつなぎ";
window.localStorage.setItem("tk_app_state_v1", JSON.stringify({
  countdownTargets: [{ id: 101, target: fakeNow + 3600000, label: LONG_CD_LABEL }],
  timers: [{ id: 202, label: LONG_TM_LABEL, totalMs: 180000, remaining: 180000, running: false, done: false, endAt: null, scheduledAt: fakeNow + 3600000 }],
  stopwatchState: { running: false, accumulated: 0, startedAt: null, laps: [] },
  cdSteal: 0, tmSteal: 0, timeOffset: 0,
}));

(async () => {
  let bootError = null;
  try { (0, eval)(code); } catch (e) { bootError = e; }
  ok(!bootError, "app boots without error" + (bootError ? ": " + bootError.message : ""));
  await tick(); await tick();

  const doc = window.document;
  const click = async (el) => { el.dispatchEvent(new window.MouseEvent("click", { bubbles: true, cancelable: true })); await tick(); };
  const tabBtn = (label) => [...doc.querySelectorAll("button.tk-tab-btn")].find(b => b.textContent.includes(label));
  const btnByText = (t) => [...doc.querySelectorAll("button")].find(b => b.textContent.includes(t));
  // scope SW queries to the StopwatchManager subtree (other tabs also have start-like buttons)
  const gpsBtnAny = () => [...doc.querySelectorAll("button")].find(b => b.textContent.includes("GPS"));
  const swRoot = (() => {
    let el = gpsBtnAny();
    while (el && ![...el.querySelectorAll("button")].some(b => b.textContent.includes("LAP2") && b.textContent.includes("累積"))) el = el.parentElement;
    return el;
  })();
  const swBtn = (pred) => [...swRoot.querySelectorAll("button")].find(pred);
  const lap2Btn = () => swBtn(b => b.textContent.includes("LAP2") && b.textContent.includes("累積"));
  const startBtn = () => swBtn(b => /スタート|再開|停止/.test(b.textContent));
  const gpsBtn = () => swBtn(b => b.textContent.includes("GPS"));
  const bodyText = () => doc.body.textContent;
  // advance fake clock and let rAF re-render so click handlers see fresh elapsed
  const advance = async (ms) => { fakeNow += ms; await tick(); await tick(); };

  // ===== Long-label full display (CD/TM) =====
  const findLabelEl = (text) => [...doc.querySelectorAll("div, span")].find(el => el.textContent.includes(text) && el.className.includes("break-words"));
  const truncFree = (el) => !!el && !/truncate|text-ellipsis|whitespace-nowrap|max-w-/.test(el.className);
  // CD card (default tab)
  const cdLabelEl = findLabelEl(LONG_CD_LABEL);
  ok(!!cdLabelEl && cdLabelEl.textContent.trim() === LONG_CD_LABEL, "CD: long label fully present in DOM");
  ok(truncFree(cdLabelEl), "CD: label element has no truncation classes");
  const cdCard = cdLabelEl && cdLabelEl.closest("[data-swipe-card]");
  ok(!!cdCard && cdCard.textContent.includes("まで"), "CD: target time (まで) coexists with label");
  const cdTimeEl = cdCard && [...cdCard.querySelectorAll("span")].find(s => s.textContent.includes("まで"));
  ok(!!cdLabelEl && !!cdTimeEl && (cdLabelEl.compareDocumentPosition(cdTimeEl) & window.Node.DOCUMENT_POSITION_FOLLOWING) !== 0, "CD: label above target time (label priority layout)");
  ok(!!cdCard && cdCard.style.minHeight === "78px" && cdCard.style.height === "", "CD: card height grows (minHeight, no fixed height)");
  const cdDigits = cdCard && cdCard.querySelector(".font-cd-digits");
  ok(!!cdDigits && cdDigits.style.fontSize.includes("clamp(28px, 9vw, 36px)"), "CD: digit size unchanged");
  // TM card
  await click(tabBtn("TM"));
  const tmLabelEl = findLabelEl(LONG_TM_LABEL);
  ok(!!tmLabelEl && tmLabelEl.textContent.includes(LONG_TM_LABEL) && tmLabelEl.textContent.includes("[03:00]"), "TM: long label fully present in DOM");
  ok(truncFree(tmLabelEl), "TM: label element has no truncation classes");
  const tmCard = tmLabelEl && tmLabelEl.closest("[data-swipe-card]");
  const tmChip = tmCard && [...tmCard.querySelectorAll("button")].find(b => b.textContent.includes("⏰"));
  ok(!!tmChip, "TM: scheduled-time chip (⏰) coexists with label");
  ok(!!tmLabelEl && !!tmChip && (tmLabelEl.compareDocumentPosition(tmChip) & window.Node.DOCUMENT_POSITION_FOLLOWING) !== 0, "TM: label above time chip (label priority layout)");
  ok(!!tmCard && tmCard.style.minHeight === "80px" && tmCard.style.height === "", "TM: card height grows (minHeight, no fixed height)");
  const tmDigits = tmCard && tmCard.querySelector(".font-tm-digits");
  ok(!!tmDigits && tmDigits.style.fontSize.includes("clamp(30px, 9vw, 42px)"), "TM: digit size unchanged");
  await click(tabBtn("CD"));

  // panel-toggle regression (v6 feature must stay intact)
  const panelBar = (tab) => [...doc.querySelectorAll("button")].find(b => b.textContent.includes("作成パネル非表示中") && b.textContent.includes(tab + "タブ"));
  await click(tabBtn("CD")); await click(tabBtn("CD"));
  ok(!!panelBar("CD"), "panel toggle still works (CD double-tap hides panel)");
  await click(panelBar("CD"));

  await click(tabBtn("SW"));
  ok(!!lap2Btn() && !!startBtn(), "SW controls render");

  // ===== Scenario A: GPS OFF, 3 manual LAP2 laps =====
  ok(gpsBtn().textContent.includes("OFF"), "GPS is OFF at start");
  await click(startBtn()); // start
  await advance(10000); await click(lap2Btn()); // lap1 @10s
  await advance(15000); await click(lap2Btn()); // lap2 @25s (split 15s)
  await advance(20000); await click(lap2Btn()); // lap3 @45s (split 20s)
  const tA = bodyText();
  ok(tA.includes("1→2") && tA.includes("2→3") && tA.includes("3→4"), "GPS off: LAP2 shows lap segment labels 1→2 / 2→3 / 3→4");
  ok(tA.includes("00:10.00") && tA.includes("00:15.00") && tA.includes("00:20.00"), "GPS off: LAP2 segment durations 10s/15s/20s correct");
  ok(swBtn(b => b.textContent.includes("ラップ区間表示")) && swBtn(b => b.textContent.includes("ラップ区間表示")).textContent.includes("ON"), "GPS off: toggle reads ラップ区間表示 ON");
  ok(!tA.includes("km区間表示"), "GPS off: no km区間表示 label");
  // toggle hides / shows manual labels
  await click(swBtn(b => b.textContent.includes("ラップ区間表示")));
  ok(!bodyText().includes("1→2"), "manual segment toggle OFF hides labels");
  await click(swBtn(b => b.textContent.includes("ラップ区間表示")));
  ok(bodyText().includes("1→2"), "manual segment toggle ON shows labels again");

  // reset clears
  await click(swBtn(b => b.textContent.trim() === "RST"));
  ok(!bodyText().includes("1→2") && bodyText().includes("記録なし"), "reset clears LAP2 segments");

  // ===== Scenario B: GPS ON but <1km -> manual fallback =====
  await click(startBtn()); // start again
  await click(gpsBtn()); // GPS ON
  ok(gpsBtn().textContent.includes("ON"), "GPS toggled ON");
  ok(typeof gpsOk === "function", "geolocation watch started");
  await sendPos(0); // anchor
  fakeNow += 10000; await sendPos(100);
  fakeNow += 10000; await sendPos(200);
  await click(lap2Btn()); // manual lap @20s, distM=200
  const tB = bodyText();
  ok(tB.includes("1→2"), "GPS <1km: manual segment label 1→2 shown");
  ok(!tB.includes("0–0.2km"), "GPS <1km: km label not shown yet");
  ok(swBtn(b => b.textContent.includes("ラップ区間表示")) !== undefined, "GPS <1km: toggle still ラップ区間表示");

  // ===== Scenario C: GPS reaches >=1km -> km splits take over =====
  for (let d = 300; d <= 1200; d += 100) { fakeNow += 10000; await sendPos(d); }
  const tC0 = bodyText();
  ok(tC0.includes("GPS自動"), "GPS >=1km: auto LAP2 entry recorded");
  ok(swBtn(b => b.textContent.includes("km区間表示")) !== undefined, "GPS >=1km: toggle switches to km区間表示");
  ok(swBtn(b => b.textContent.includes("km区間表示")).textContent.includes("OFF"), "GPS >=1km: km display default OFF (unchanged GPS behavior)");
  await click(swBtn(b => b.textContent.includes("km区間表示"))); // ON
  const tC = bodyText();
  ok(tC.includes("0–0.2km"), "GPS >=1km: first row km label 0–0.2km");
  ok(tC.includes("0.2–1.2km"), "GPS >=1km: auto row km label 0.2–1.2km");
  ok(!tC.includes("1→2"), "GPS >=1km: manual labels replaced by km labels");

  // mid-run GPS toggle OFF: recorded km splits stay preferred
  await click(gpsBtn());
  ok(gpsBtn().textContent.includes("OFF"), "GPS toggled OFF mid-run");
  ok(bodyText().includes("0.2–1.2km"), "GPS off after 1km: recorded km labels remain");
  // manual lap after GPS off (distM null) falls back to manual label within km mode
  await advance(5000); await click(lap2Btn());
  ok(bodyText().includes("3→4"), "manual lap after GPS off: fallback label 3→4 shown alongside km labels");

  // reset clears everything
  await click(swBtn(b => b.textContent.trim() === "RST"));
  const tD = bodyText();
  ok(!tD.includes("0.2–1.2km") && !tD.includes("3→4") && tD.includes("記録なし"), "reset clears km and manual segments");

  // storage keys: no new keys introduced by this fix
  const keys = Object.keys(window.localStorage).sort();
  console.log("localStorage keys:", keys.join(", "));
  ok(!keys.some(k => /manual|segShow|lap2seg/i.test(k)), "no new localStorage keys (session-only state)");
  ok(keys.includes("tk_sw_laps2") && keys.includes("tk_sw_gps"), "existing SW storage keys intact");

  console.log(`\nRESULT: ${pass} PASS / ${fail} FAIL`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error("HARNESS ERROR", e); process.exit(2); });
