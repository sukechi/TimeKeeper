// Offline verification for bundled staging build
// 1) static scan: no external resource references in app files
// 2) SW precache lists: every listed file exists on disk
// 3) jsdom load via local HTTP server with a recording ResourceLoader: all requests local, app boots
const fs = require("fs");
const path = require("path");
const http = require("http");
const { JSDOM, requestInterceptor } = require("jsdom");

const DIR = process.argv[2];
let pass = 0, fail = 0;
const ok = (c, n) => { if (c) { pass++; console.log("PASS", n); } else { fail++; console.log("FAIL", n); } };

// --- static scan ---
for (const f of ["index.html", "sw.js", "vendor/tailwind.css", "vendor/fonts.css"]) {
  const s = fs.readFileSync(path.join(DIR, f), "utf8");
  const hits = s.match(/(src|href)\s*=\s*"https?:\/\/|url\(\s*"?https?:\/\/|@import\s+"https?:\/\//g);
  ok(!hits, `${f}: no external resource references`);
}
const idx = fs.readFileSync(path.join(DIR, "index.html"), "utf8");
ok(!idx.includes("cdn.tailwindcss.com") && !idx.includes("unpkg.com") && !idx.includes("jsdelivr") && !idx.includes("fonts.googleapis"), "index.html: no CDN hosts remain");
ok(!idx.includes("text/babel"), "index.html: no runtime Babel");
ok(idx.includes('src="./vendor/react.production.min.js"') && idx.includes('href="./vendor/tailwind.css"') && idx.includes('href="./vendor/fonts.css"'), "index.html: local vendor references present");

// --- SW precache existence ---
const sw = fs.readFileSync(path.join(DIR, "sw.js"), "utf8");
const urls = [...sw.matchAll(/"(\.\/[^"]*)"/g)].map((m) => m[1]).filter((u) => u !== "./" && u !== "./index.html");
const missing = urls.filter((u) => !fs.existsSync(path.join(DIR, u.replace("./", ""))));
ok(missing.length === 0, `sw.js: all ${urls.length} precache files exist on disk` + (missing.length ? " (missing: " + missing.join(",") + ")" : ""));
ok(sw.includes('CACHE_PREFIX = "tk-"'), "sw.js: production cache prefix tk-");
ok(sw.includes('CACHE_VERSION = "tk-v13gps-v8"'), "sw.js: production cache tk-v13gps-v8");

// --- live load with recording loader ---
const MIME = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".webmanifest": "application/manifest+json", ".png": "image/png", ".woff2": "font/woff2", ".gz": "application/gzip", ".wasm": "application/wasm", ".txt": "text/plain" };
const server = http.createServer((req, res) => {
  const p = decodeURIComponent(req.url.split("?")[0]);
  const fp = path.join(DIR, p === "/" ? "index.html" : p);
  fs.readFile(fp, (e, data) => {
    if (e) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { "Content-Type": MIME[path.extname(fp)] || "application/octet-stream" });
    res.end(data);
  });
});

const recordedRequests = [];
const recordingInterceptor = requestInterceptor(async (request) => {
  recordedRequests.push(request.url);
  return undefined; // proceed with default fetching
});

server.listen(0, "127.0.0.1", async () => {
  const port = server.address().port;
  const virtualConsole = new (require("jsdom").VirtualConsole)();
  const errors = [];
  virtualConsole.on("jsdomError", (e) => errors.push(String(e.detail && e.detail.message || e.message || e)));
  try {
    const dom = await JSDOM.fromURL(`http://127.0.0.1:${port}/index.html`, {
      resources: { interceptors: [recordingInterceptor] },
      runScripts: "dangerously",
      pretendToBeVisual: true,
      virtualConsole,
    });
    await new Promise((r) => setTimeout(r, 2500));
    const doc = dom.window.document;
    const tabBtns = [...doc.querySelectorAll("button.tk-tab-btn")].map((b) => b.textContent.trim());
    ok(tabBtns.some((t) => t.includes("CD")) && tabBtns.some((t) => t.includes("TM")), "app boots offline: CD/TM tabs render (" + tabBtns.join("/") + ")");
    ok(doc.body.textContent.includes("v13+GPS・LAP2 v11"), "v11 label rendered");
    const external = recordedRequests.filter((u) => !u.startsWith(`http://127.0.0.1:${port}/`));
    ok(external.length === 0, `all ${recordedRequests.length} resource requests are local` + (external.length ? " (external: " + external.join(", ") + ")" : ""));
    const fatal = errors.filter((e) => !/serviceWorker|Could not load|not implemented/i.test(e));
    ok(fatal.length === 0, "no fatal page errors" + (fatal.length ? ": " + fatal.slice(0, 2).join(" | ") : ""));
    dom.window.close();
  } catch (e) {
    ok(false, "jsdom load: " + e.message);
  }
  server.close();
  console.log(`\nRESULT: ${pass} PASS / ${fail} FAIL`);
  process.exit(fail ? 1 : 0);
});
