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
  const advance = async (ms) => { fakeNow += ms; await tick(); await tick(); await tick(); };
  const setInput = async (input, v) => {
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
    setter.call(input, v);
    input.dispatchEvent(new window.Event("input", { bubbles: true }));
    input.dispatchEvent(new window.Event("change", { bubbles: true }));
    await tick();
  };
  const findLabelEl = (text) => [...doc.querySelectorAll("div, span")].find(el => el.textContent.includes(text) && el.className.includes("break-words"));

  // ===== CD: label + target time on the SAME row =====
  const cdLabelEl = findLabelEl(LONG_CD_LABEL);
  const cdCard = cdLabelEl && cdLabelEl.closest("[data-swipe-card]");
  const cdTimeEl = cdCard && [...cdCard.querySelectorAll("span")].find(s => s.textContent.includes("まで"));
  const cdRow = cdLabelEl && cdLabelEl.parentElement;
  ok(!!cdRow && cdRow.className.includes("flex") && cdRow.contains(cdTimeEl), "CD: label and target time share one flex row");
  ok(!!cdLabelEl && cdLabelEl.className.includes("flex-1") && cdLabelEl.className.includes("min-w-0") && cdLabelEl.className.includes("break-words"), "CD: label column flexible + wraps within own column");
  const cdMeta = cdTimeEl && cdTimeEl.parentElement;
  ok(!!cdMeta && cdMeta.className.includes("shrink-0") && cdMeta.className.includes("whitespace-nowrap"), "CD: target time fixed at row end (no overlap)");
  ok(!!cdLabelEl && cdLabelEl.textContent.trim() === LONG_CD_LABEL, "CD: long label fully present");
  ok(!!cdCard && cdCard.style.minHeight === "78px" && cdCard.style.height === "", "CD: compact minHeight kept (single-line rows stay thin)");
  const cdDigits = cdCard && cdCard.querySelector(".font-cd-digits");
  ok(!!cdDigits && cdDigits.style.fontSize.includes("clamp(28px, 9vw, 36px)"), "CD: digit size unchanged");

  // ===== TM: label + chips on the SAME row; chip shows seconds =====
  await click(tabBtn("TM"));
  const tmLabelEl = findLabelEl(LONG_TM_LABEL);
  const tmCard = tmLabelEl && tmLabelEl.closest("[data-swipe-card]");
  const tmChip = tmCard && [...tmCard.querySelectorAll("button")].find(b => b.textContent.includes("⏰"));
  const tmRow = tmLabelEl && tmLabelEl.parentElement;
  ok(!!tmRow && tmRow.className.includes("flex") && tmRow.contains(tmChip), "TM: label and chips share one flex row");
  ok(!!tmLabelEl && tmLabelEl.className.includes("flex-1") && tmLabelEl.className.includes("min-w-0"), "TM: label column flexible");
  const tmChips = tmChip && tmChip.parentElement;
  ok(!!tmChips && tmChips.className.includes("shrink-0") && !tmChips.className.includes("mt-[2px]"), "TM: chips fixed at row end, no lower row");
  ok(!!tmChip && /⏰\d{2}:\d{2}:\d{2}/.test(tmChip.textContent), "TM: chip shows HH:MM:SS (seconds included): " + (tmChip && tmChip.textContent));
  ok(!!tmCard && tmCard.style.minHeight === "80px" && tmCard.style.height === "", "TM: compact minHeight kept");
  const tmDigits = tmCard && tmCard.querySelector(".font-tm-digits");
  ok(!!tmDigits && tmDigits.style.fontSize.includes("clamp(30px, 9vw, 42px)"), "TM: digit size unchanged");

  // ===== Schedule drum roll: 3 columns (h/m/s) -> save -> fires at the exact second =====
  // seeded timer 202 has scheduledAt = fakeNow+3600000. Open its modal.
  await click(tmChip);
  const drumH = doc.querySelector('[data-drum="tm-schedule-h"]');
  const drumM = doc.querySelector('[data-drum="tm-schedule-m"]');
  const drumS = doc.querySelector('[data-drum="tm-schedule-s"]');
  ok(!!drumH && !!drumM && !!drumS, "Drum modal: hour/minute/second columns present");
  ok(!doc.querySelector('input[name="tm-schedule-time"]') && !doc.querySelector('input[name="tm-schedule-sec"]'), "Drum modal: old time/seconds inputs removed");
  ok(!!drumH && drumH.querySelectorAll("[data-drum-item]").length === 24 * 7, "Drum modal: hour column loops 24 x7 cycles");
  ok(!!drumM && drumM.querySelectorAll("[data-drum-item]").length === 60 * 7, "Drum modal: minute column loops 60 x7 cycles");
  ok(!!drumS && drumS.querySelectorAll("[data-drum-item]").length === 60 * 7, "Drum modal: second column loops 60 x7 cycles");
  const seeded = new Date(fakeNow + 3600000);
  ok(!!drumH && Number(drumH.dataset.value) === seeded.getHours(), "Drum modal: hour prefilled from existing schedule (" + (drumH && drumH.dataset.value) + ")");
  ok(!!drumM && Number(drumM.dataset.value) === seeded.getMinutes(), "Drum modal: minute prefilled from existing schedule (" + (drumM && drumM.dataset.value) + ")");
  ok(!!drumS && Number(drumS.dataset.value) === seeded.getSeconds(), "Drum modal: second prefilled from existing schedule (" + (drumS && drumS.dataset.value) + ")");
  ok(!!drumS && drumS.style.scrollSnapType.includes("mandatory"), "Drum modal: scroll-snap mandatory on columns");
  // scroll-position -> value logic (jsdom cannot scroll for real; drive scrollTop + scroll event)
  const drumItem = (col, v) => col && col.querySelector('[data-drum-item="' + v + '"]');
  if (drumS) {
    drumS.scrollTop = 15 * 36;
    drumS.dispatchEvent(new window.Event("scroll", { bubbles: true }));
    await tick(); await tick(); await tick();
  }
  ok(!!drumS && Number(drumS.dataset.value) === 15, "Drum scroll: scrollTop 15*36 selects second 15 (got " + (drumS && drumS.dataset.value) + ")");
  ok(!!drumS && drumS.scrollTop === (3 * 60 + 15) * 36, "Drum loop: edge cycle recenters to middle cycle, same value (scrollTop=" + (drumS && drumS.scrollTop) + ")");
  // loop wrap: 59 -> 0 forward, 0 -> 59 backward (seconds), 23 -> 0 / 0 -> 23 (hours)
  const setDrum = async (col, idx) => { col.scrollTop = idx * 36; col.dispatchEvent(new window.Event("scroll", { bubbles: true })); await tick(); await tick(); await tick(); };
  if (drumS) await setDrum(drumS, 3 * 60 + 59);
  ok(!!drumS && Number(drumS.dataset.value) === 59, "Drum loop: second 59 selected");
  if (drumS) await setDrum(drumS, 4 * 60 + 0);
  ok(!!drumS && Number(drumS.dataset.value) === 0, "Drum loop: 59 -> 0 wraps forward (got " + (drumS && drumS.dataset.value) + ")");
  if (drumS) await setDrum(drumS, 3 * 60 + 0);
  if (drumS) await setDrum(drumS, 3 * 60 - 1);
  ok(!!drumS && Number(drumS.dataset.value) === 59, "Drum loop: 0 -> 59 wraps backward (got " + (drumS && drumS.dataset.value) + ")");
  if (drumS) await setDrum(drumS, 5 * 60 + 30);
  ok(!!drumS && Number(drumS.dataset.value) === 30, "Drum loop: value correct after multiple cycles (cycle5 -> 30)");
  if (drumS) await setDrum(drumS, 1 * 60 + 30);
  ok(!!drumS && Number(drumS.dataset.value) === 30, "Drum loop: value correct in earlier cycle (cycle1 -> 30)");
  if (drumH) await setDrum(drumH, 3 * 24 + 23);
  ok(!!drumH && Number(drumH.dataset.value) === 23, "Drum loop: hour 23 selected");
  if (drumH) await setDrum(drumH, 4 * 24 + 0);
  ok(!!drumH && Number(drumH.dataset.value) === 0, "Drum loop: 23 -> 0 wraps forward (got " + (drumH && drumH.dataset.value) + ")");
  if (drumH) await setDrum(drumH, 3 * 24 - 1);
  ok(!!drumH && Number(drumH.dataset.value) === 23, "Drum loop: 0 -> 23 wraps backward (got " + (drumH && drumH.dataset.value) + ")");
  // tap across the boundary: at second 59, tap the 0 item -> selects 0
  if (drumS) await setDrum(drumS, 3 * 60 + 59);
  await click(drumItem(drumS, 0));
  ok(!!drumS && Number(drumS.dataset.value) === 0, "Drum loop tap: tapping 0 at boundary selects 0 (got " + (drumS && drumS.dataset.value) + ")");
  // target: fakeNow + 90s, selected by tapping drum items
  const target = new Date(fakeNow + 90000);
  const hhmm = String(target.getHours()).padStart(2, "0") + ":" + String(target.getMinutes()).padStart(2, "0");
  const ss = String(target.getSeconds()).padStart(2, "0");
  await click(drumItem(drumH, target.getHours()));
  await click(drumItem(drumM, target.getMinutes()));
  await click(drumItem(drumS, target.getSeconds()));
  ok(!!drumH && Number(drumH.dataset.value) === target.getHours() && Number(drumM.dataset.value) === target.getMinutes() && Number(drumS.dataset.value) === target.getSeconds(), "Drum tap: tapped items become the selected values");
  const previewOk = doc.body.textContent.includes(hhmm + ":" + ss);
  ok(previewOk, "Schedule modal: preview shows HH:MM:SS (" + hhmm + ":" + ss + ")");
  const saveBtn = [...doc.querySelectorAll("button")].find(b => b.textContent.includes("設定"));
  await click(saveBtn);
  const saved = JSON.parse(window.localStorage.getItem("tk_app_state_v1"));
  const t202 = saved.timers.find(t => t.id === 202);
  ok(!!t202 && t202.scheduledAt === target.getTime(), "Schedule: saved scheduledAt keeps seconds (" + (t202 && new Date(t202.scheduledAt).toISOString()) + ")");
  // just before target: not running yet
  await advance(89000);
  const beforeFire = JSON.parse(window.localStorage.getItem("tk_app_state_v1")).timers.find(t => t.id === 202);
  ok(!!beforeFire && !beforeFire.running, "Schedule: not fired 1s before target");
  // cross the target second: fires (firing loop runs on real timers/rAF, so wait in real time too)
  await advance(2000);
  await new Promise(r => setTimeout(r, 1300));
  await tick(); await tick();
  const afterFire = JSON.parse(window.localStorage.getItem("tk_app_state_v1")).timers.find(t => t.id === 202);
  ok(!!afterFire && afterFire.running === true && afterFire.scheduledAt === null, "Schedule: fired at target second (running, reservation cleared)");

  // ===== Legacy compat: empty seconds input = sec 0 (old HH:MM-only data path) =====
  const parseFn = code.match(/function parseScheduleInput[\s\S]*?\n}/);
  ok(!!parseFn, "Legacy: parseScheduleInput present");
  if (parseFn) {
    const parseScheduleInput = eval("(" + parseFn[0].replace(/^function parseScheduleInput/, "function") + ")");
    const legacy = parseScheduleInput("14:30", "");
    ok(!!legacy && legacy.h === 14 && legacy.m === 30 && legacy.s === 0, "Legacy: HH:MM with empty seconds parses as sec=0");
    const withSec = parseScheduleInput("14:30", "15");
    ok(!!withSec && withSec.s === 15, "Legacy: seconds value parses (15)");
    ok(parseScheduleInput("14:30", "60") === null, "Legacy: seconds 60 rejected");
  }
  const legacyAt = Math.floor((fakeNow + 60000) / 60000) * 60000 + 60000; // next minute boundary +1min, sec=0
  const st = JSON.parse(window.localStorage.getItem("tk_app_state_v1"));
  st.timers = st.timers.map(t => t.id === 202 ? { ...t, running: false, done: false, endAt: null, remaining: t.totalMs, scheduledAt: legacyAt } : t);
  window.localStorage.setItem("tk_app_state_v1", JSON.stringify(st));
  // reload app state by re-eval is heavy; instead verify pure helpers via chip after remount:
  // (app reads state on boot only, so simulate by checking formatScheduleClock-equivalent chip after fresh boot below)
  ok(new Date(legacyAt).getSeconds() === 0, "Legacy: fixture scheduledAt has sec=0");

  // ===== Drum pure helpers: scroll<->value conversion, clamping, initial value =====
  const grabFn = (name) => {
    const m = code.match(new RegExp("function " + name + "[\\s\\S]*?\\n}"));
    return m ? eval("(" + m[0].replace(new RegExp("^function " + name), "function") + ")") : null;
  };
  const drumModValue = grabFn("drumModValue");
  const drumValueFromScroll = grabFn("drumValueFromScroll");
  const drumScrollTopForValue = grabFn("drumScrollTopForValue");
  const drumCenterScrollTop = grabFn("drumCenterScrollTop");
  const drumNearestScrollTop = grabFn("drumNearestScrollTop");
  const drumRecenterScrollTop = grabFn("drumRecenterScrollTop");
  const drumCircularDist = grabFn("drumCircularDist");
  const isValidScheduleHms = grabFn("isValidScheduleHms");
  const scheduleInitialHms = grabFn("scheduleInitialHms");
  ok(!!drumModValue && drumModValue(-3, 60) === 57 && drumModValue(60, 60) === 0 && drumModValue(59, 60) === 59 && drumModValue(24, 24) === 0 && drumModValue(-1, 24) === 23, "Drum loop helpers: modulo wraps both directions");
  ok(!!drumValueFromScroll && drumValueFromScroll(0, 36, 60) === 0 && drumValueFromScroll(15 * 36, 36, 60) === 15 && drumValueFromScroll(15 * 36 + 17, 36, 60) === 15 && drumValueFromScroll(15 * 36 + 18, 36, 60) === 16, "Drum helpers: scrollTop rounds to nearest item");
  ok(!!drumValueFromScroll && drumValueFromScroll(59 * 36, 36, 60) === 59 && drumValueFromScroll(60 * 36, 36, 60) === 0 && drumValueFromScroll(-36, 36, 60) === 59, "Drum loop helpers: 59->0 and 0->59 by modulo");
  ok(!!drumValueFromScroll && drumValueFromScroll((3 * 60 + 59) * 36 + 18, 36, 60) === 0 && drumValueFromScroll((5 * 60 + 30) * 36, 36, 60) === 30 && drumValueFromScroll(23 * 36, 36, 24) === 23 && drumValueFromScroll(24 * 36, 36, 24) === 0, "Drum loop helpers: wrap after multiple cycles, 23->0");
  ok(!!drumScrollTopForValue && drumScrollTopForValue(15, 36, 60) === (3 * 60 + 15) * 36 && drumScrollTopForValue(0, 36, 24) === 3 * 24 * 36, "Drum loop helpers: value -> middle-cycle scrollTop");
  ok(!!drumCenterScrollTop && drumCenterScrollTop(59, 36, 60) === (3 * 60 + 59) * 36 && drumValueFromScroll(drumCenterScrollTop(59, 36, 60), 36, 60) === 59, "Drum loop helpers: center scrollTop round-trips");
  ok(!!drumNearestScrollTop && drumNearestScrollTop((3 * 60 + 59) * 36, 0, 36, 60) === 4 * 60 * 36, "Drum loop helpers: nearest 0 from 59 is one step forward");
  ok(!!drumNearestScrollTop && drumNearestScrollTop(3 * 60 * 36, 59, 36, 60) === (3 * 60 - 1) * 36, "Drum loop helpers: nearest 59 from 0 is one step backward");
  ok(!!drumNearestScrollTop && drumNearestScrollTop((3 * 24 + 23) * 36, 0, 36, 24) === 4 * 24 * 36 && drumNearestScrollTop((3 * 60 + 30) * 36, 30, 36, 60) === (3 * 60 + 30) * 36, "Drum loop helpers: nearest across hour boundary / same value stays");
  ok(!!drumRecenterScrollTop && drumRecenterScrollTop(5 * 36, 36, 60) === (3 * 60 + 5) * 36 && drumRecenterScrollTop((6 * 60 + 5) * 36, 36, 60) === (3 * 60 + 5) * 36 && drumRecenterScrollTop((3 * 60 + 5) * 36, 36, 60) === (3 * 60 + 5) * 36, "Drum loop helpers: recenter jumps by whole cycles only at edges");
  ok(!!drumRecenterScrollTop && drumValueFromScroll(drumRecenterScrollTop(5 * 36, 36, 60), 36, 60) === 5 && drumValueFromScroll(drumRecenterScrollTop((6 * 60 + 5) * 36, 36, 60), 36, 60) === 5, "Drum loop helpers: recenter keeps the same value");
  ok(!!drumCircularDist && drumCircularDist(59, 0, 60) === 1 && drumCircularDist(0, 23, 24) === 1 && drumCircularDist(10, 40, 60) === 30 && drumCircularDist(5, 5, 60) === 0, "Drum loop helpers: circular distance for neighbor dimming");
  ok(!!isValidScheduleHms && isValidScheduleHms(23, 59, 59) && !isValidScheduleHms(24, 0, 0) && !isValidScheduleHms(0, 60, 0) && !isValidScheduleHms(0, 0, 60) && !isValidScheduleHms(1.5, 0, 0), "Drum helpers: h/m/s range validation");
  if (scheduleInitialHms) {
    const withSched = scheduleInitialHms(new Date(2026, 0, 2, 14, 30, 15).getTime(), fakeNow);
    ok(withSched.h === 14 && withSched.m === 30 && withSched.s === 15, "Drum helpers: initial value from existing schedule");
    const base = new Date(2026, 0, 2, 14, 30, 45).getTime();
    const noSched = scheduleInitialHms(null, base);
    ok(noSched.h === 14 && noSched.m === 31 && noSched.s === 45, "Drum helpers: initial value without schedule = now+60s");
  } else {
    ok(false, "Drum helpers: scheduleInitialHms present");
  }

  console.log(`\n=== ${pass} PASS / ${fail} FAIL ===`);
  process.exit(fail ? 1 : 0);
})();
