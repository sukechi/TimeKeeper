// TimeKeeper v10 iPad split-view CSS verification
// 1) >=500px media block raises digit caps + shell width
// 2) iPhone widths keep the original inline clamp values (media block must not apply)
// 3) <=400px GPS note padding tightened
// 4) swipe strip / storage keys / version / cache invariants
const fs = require("fs");
const path = require("path");

const DIR = process.argv[2] || __dirname;
let pass = 0, fail = 0;
const ok = (c, n) => { if (c) { pass++; console.log("PASS", n); } else { fail++; console.log("FAIL", n); } };

const html = fs.readFileSync(path.join(DIR, "index.html"), "utf8");
const sw = fs.readFileSync(path.join(DIR, "sw.js"), "utf8");

// --- extract the >=500px block ---
const wideStart = html.indexOf("@media (min-width: 500px)");
ok(wideStart >= 0, "wide media block exists");
const wideEnd = html.indexOf("@media (max-width: 400px)", wideStart);
const wide = html.slice(wideStart, wideEnd > wideStart ? wideEnd : wideStart + 2000);
ok(wide.includes(".tk-app-shell") && wide.includes("max-width: 640px"), "wide: shell max-width 640px");
ok(wide.includes("clamp(36px, 11vw, 72px)"), "wide: CD digits cap 72px");
ok(wide.includes("clamp(42px, 11.5vw, 84px)"), "wide: TM digits cap 84px");
ok(wide.includes("clamp(50px, 12vw, 84px)"), "wide: header clock cap 84px");
ok(wide.includes("clamp(70px, 14vw, 96px)"), "wide: SW main digits cap 96px");
ok(wide.includes("clamp(88px, 18vw, 140px)"), "wide: lap1big digits cap 140px");
ok(wide.includes(".cd-card-h") && wide.includes("min-height: 114px"), "wide: CD card min-height 114px");
ok(wide.includes(".tm-card-h") && wide.includes("min-height: 124px"), "wide: TM card min-height 124px");
ok(!wide.includes(".tk-strip") && !wide.includes(".tk-tab-btn") && !wide.includes(".tk-tab-pill"), "wide: strip/tab heights untouched");

// --- narrow block ---
const narrow = html.slice(wideEnd, wideEnd + 400);
ok(narrow.includes(".tk-gps-note") && narrow.includes("padding-left: 12px") && narrow.includes("padding-right: 12px"), "narrow: GPS note padding 12px");
ok((html.match(/tk-gps-note/g) || []).length >= 3, "narrow: tk-gps-note class on both GPS notes + CSS");

// --- class hooks ---
ok(html.includes("tk-app-shell"), "hook: tk-app-shell on root");
ok(html.includes("tk-sw-main-digits"), "hook: tk-sw-main-digits on SW main");
ok(html.includes("tk-lap1big-digits"), "hook: tk-lap1big-digits on LAP1 big digits");

// --- iPhone widths unchanged: original inline clamps still present ---
ok(html.includes("clamp(28px, 9vw, 36px)"), "iphone: CD inline clamp unchanged (36px cap)");
ok(html.includes("clamp(30px, 9vw, 42px)"), "iphone: TM inline clamp unchanged (42px cap)");
ok(html.includes("clamp(38px, 10.8vw, 50px)"), "iphone: clock inline clamp unchanged (50px cap)");
ok(html.includes("max-w-[440px]"), "iphone: shell base max-w 440px unchanged");
ok(html.includes("px-[70px]"), "iphone: GPS note base padding unchanged");

// --- clamp math: wide values beat iPhone caps at half-screen widths, never shrink ---
const clamp = (min, vw, max, w) => Math.min(max, Math.max(min, (vw * w) / 100));
for (const w of [507, 683]) {
  ok(clamp(36, 11, 72, w) > 36, `math ${w}px: CD ${clamp(36, 11, 72, w).toFixed(1)}px > 36px`);
  ok(clamp(42, 11.5, 84, w) > 42, `math ${w}px: TM ${clamp(42, 11.5, 84, w).toFixed(1)}px > 42px`);
  ok(clamp(50, 12, 84, w) > 50, `math ${w}px: clock ${clamp(50, 12, 84, w).toFixed(1)}px > 50px`);
  ok(clamp(70, 14, 96, w) >= Math.min(56, (14 * w) / 100) || clamp(70, 14, 96, w) >= 56, `math ${w}px: SW main not smaller than before`);
}
// SW main before: 14vw below 640, 56px at >=640. Wide clamp must be >= both.
ok(clamp(70, 14, 96, 507) >= (14 * 507) / 100 - 0.01, "math 507px: SW main >= old 14vw");
ok(clamp(70, 14, 96, 683) >= 56, "math 683px: SW main >= old sm 56px");
// digit fit: 9 mono chars (0.602em advance) at cap must fit 640px shell inner width (~466px TM / ~520px CD)
ok(9 * 0.552 * 84 < 466, "fit: TM 9 chars at 84px fit shell");
ok(9 * 0.602 * 72 + 4 < 520, "fit: CD 9 chars at 72px fit shell");
ok(8 * 0.602 * 84 + 4 < 440, "fit: clock 8 chars at 84px fit header");

// --- invariants ---
ok(html.includes("calc(40px + max(0px"), "strip: 40px swipe strip unchanged");
// "tk_monitor_" is a pre-existing key prefix fragment (v9), not a storage key itself
const keys = [...new Set([...html.matchAll(/"tk_[a-z0-9_]+"/g)].map((m) => m[0].slice(1, -1)))].filter((k) => !k.endsWith("_")).sort();
const expect = ["tk_app_state_v1", "tk_cd_presets", "tk_panel_hidden_v1", "tk_quick_label_words", "tk_sw_gps", "tk_sw_laps2", "tk_tm_presets_v4", "tk_tm_sets"].sort();
ok(JSON.stringify(keys) === JSON.stringify(expect), "storage keys (8, race key code removed): " + keys.join(","));
ok(/v13\+GPS(・|\\u30FB)LAP2 v11"/.test(html), "version label is production v11");
ok(sw.includes('CACHE_VERSION = "tk-v13gps-v8"'), "sw.js: production cache tk-v13gps-v8");

console.log(`\n${pass} PASS / ${fail} FAIL`);
process.exit(fail ? 1 : 0);
