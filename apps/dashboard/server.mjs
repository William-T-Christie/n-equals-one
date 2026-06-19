import fs from "node:fs/promises";
import http from "node:http";
import path from "node:path";
import { spawn } from "node:child_process";

const root = path.resolve(process.env.N1_ROOT || process.cwd());
const processedDir = path.join(root, "data", "processed");
const normalizedDir = path.join(root, "data", "normalized");
const staticDir = path.join(root, "apps", "dashboard", "src");
const port = Number(process.env.PORT || 5173);

let updateRunning = false;

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://localhost:${port}`);

    if (req.method === "POST" && url.pathname === "/api/update-now") {
      return json(res, await runUpdate());
    }

    if (req.method === "GET" && url.pathname === "/api/widgets/bodyweight-trend") {
      const widgets = await readProcessedJson("widgets.json", {});
      return json(res, widgets.bodyweightTrend || null);
    }

    if (req.method === "GET" && url.pathname === "/api/widgets/plan-vs-actual") {
      const widgets = await readProcessedJson("widgets.json", {});
      return json(res, widgets.planActual || null);
    }

    if (req.method === "GET" && url.pathname === "/api/widgets/data-freshness") {
      const widgets = await readProcessedJson("widgets.json", {});
      return json(res, widgets.dataFreshness || null);
    }

    if (req.method === "GET" && url.pathname === "/api/weekly-review") {
      return json(res, await readProcessedJson("weekly_review.json", null));
    }

    if (req.method === "GET" && url.pathname === "/api/import-runs") {
      return json(res, await readNormalizedJson("import_runs.json", []));
    }

    if (req.method === "GET" && url.pathname === "/api/source-files") {
      return json(res, await readNormalizedJson("source_files.json", []));
    }

    if (req.method === "GET" && url.pathname.startsWith("/api/tables/")) {
      const table = url.pathname.split("/").at(-1);
      const allowed = new Set(["master_daily", "training_sessions", "training_sets"]);
      if (!allowed.has(table)) return notFound(res);
      return json(res, await readProcessedJson(`${table}.json`, []));
    }

    return serveStatic(url.pathname, res);
  } catch (error) {
    res.writeHead(500, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ error: error.message }));
  }
});

server.listen(port, () => {
  console.log(`N=1 dashboard running at http://localhost:${port}`);
});

async function runUpdate() {
  if (updateRunning) return { status: "running", message: "Update already running." };
  updateRunning = true;
  try {
    await new Promise((resolve, reject) => {
      const child = spawn(process.execPath, [path.join(root, "packages", "ingestion", "src", "update.mjs")], {
        cwd: root,
        stdio: "inherit",
      });
      child.on("exit", (code) => (code === 0 ? resolve() : reject(new Error(`Update exited with ${code}`))));
      child.on("error", reject);
    });
    return { status: "succeeded", message: "Update complete." };
  } finally {
    updateRunning = false;
  }
}

async function readProcessedJson(fileName, fallback) {
  return readJson(path.join(processedDir, fileName), fallback);
}

async function readNormalizedJson(fileName, fallback) {
  return readJson(path.join(normalizedDir, fileName), fallback);
}

async function readJson(filePath, fallback) {
  try {
    return JSON.parse(await fs.readFile(filePath, "utf8"));
  } catch (error) {
    if (error.code === "ENOENT") return fallback;
    throw error;
  }
}

async function serveStatic(requestPath, res) {
  const safePath = requestPath === "/" ? "/index.html" : requestPath;
  const filePath = path.normalize(path.join(staticDir, safePath));
  if (!filePath.startsWith(staticDir)) return notFound(res);

  try {
    const content = await fs.readFile(filePath);
    res.writeHead(200, { "Content-Type": contentType(filePath) });
    res.end(content);
  } catch {
    notFound(res);
  }
}

function json(res, body) {
  res.writeHead(200, { "Content-Type": "application/json" });
  res.end(JSON.stringify(body, null, 2));
}

function notFound(res) {
  res.writeHead(404, { "Content-Type": "application/json" });
  res.end(JSON.stringify({ error: "Not found" }));
}

function contentType(filePath) {
  if (filePath.endsWith(".html")) return "text/html";
  if (filePath.endsWith(".css")) return "text/css";
  if (filePath.endsWith(".js")) return "text/javascript";
  return "text/plain";
}
