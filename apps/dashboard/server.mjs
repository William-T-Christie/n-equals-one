import fs from "node:fs/promises";
import http from "node:http";
import path from "node:path";
import { spawn } from "node:child_process";
import { objectsToCsv, parseCsv, rowsToObjects } from "../../packages/exporter/src/csv.mjs";

const projectRoot = path.resolve(process.cwd());
const dataRoot = path.resolve(process.env.N1_ROOT || projectRoot);
const processedDir = path.join(dataRoot, "data", "processed");
const normalizedDir = path.join(dataRoot, "data", "normalized");
const inboxDir = path.join(dataRoot, "data", "inbox");
const manualDir = path.join(inboxDir, "manual");
const staticDir = path.join(projectRoot, "apps", "dashboard", "src");
const port = Number(process.env.PORT || 5173);

let updateRunning = false;
let dataToolRunning = false;

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://localhost:${port}`);

    if (req.method === "POST" && url.pathname === "/api/update-now") {
      return json(res, await runUpdate());
    }

    if (req.method === "POST" && url.pathname === "/api/data/generate-fake") {
      return json(res, await generateFakeData());
    }

    if (req.method === "POST" && url.pathname === "/api/data/clear") {
      return json(res, await clearLocalData());
    }

    if (req.method === "GET" && url.pathname === "/api/snapshot") {
      return json(res, await buildSnapshot());
    }

    if (req.method === "POST" && url.pathname === "/api/manual/bodyweight") {
      await saveBodyweight(await readBody(req));
      return json(res, await runUpdate());
    }

    if (req.method === "POST" && url.pathname === "/api/manual/nutrition") {
      await saveNutrition(await readBody(req));
      return json(res, await runUpdate());
    }

    if (req.method === "POST" && url.pathname === "/api/manual/workout") {
      await saveWorkout(await readBody(req));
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
    await runScript(path.join(projectRoot, "packages", "ingestion", "src", "update.mjs"));
    return { status: "succeeded", message: "Update complete." };
  } finally {
    updateRunning = false;
  }
}

async function generateFakeData() {
  if (dataToolRunning) return { status: "running", message: "Data tool already running." };
  dataToolRunning = true;
  try {
    await runScript(path.join(projectRoot, "tools", "clear-local-data.mjs"));
    await runScript(path.join(projectRoot, "tools", "generate-fake-data.mjs"));
    await runUpdate();
    return { status: "succeeded", message: "Fake data generated." };
  } finally {
    dataToolRunning = false;
  }
}

async function clearLocalData() {
  if (dataToolRunning) return { status: "running", message: "Data tool already running." };
  dataToolRunning = true;
  try {
    await runScript(path.join(projectRoot, "tools", "clear-local-data.mjs"));
    return { status: "succeeded", message: "Local generated data cleared." };
  } finally {
    dataToolRunning = false;
  }
}

function runScript(scriptPath) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [scriptPath], {
      cwd: projectRoot,
      env: { ...process.env, N1_ROOT: dataRoot },
      stdio: "inherit",
    });
    child.on("exit", (code) => (code === 0 ? resolve() : reject(new Error(`${path.basename(scriptPath)} exited with ${code}`))));
    child.on("error", reject);
  });
}

async function buildSnapshot() {
  const widgets = await readProcessedJson("widgets.json", {});
  const [weeklyReview, masterDaily, trainingSessions, trainingSets, importRuns, sourceFiles, plans, bodyweights, nutrition, workouts, appleDaily] = await Promise.all([
    readProcessedJson("weekly_review.json", null),
    readProcessedJson("master_daily.json", []),
    readProcessedJson("training_sessions.json", []),
    readProcessedJson("training_sets.json", []),
    readNormalizedJson("import_runs.json", []),
    readNormalizedJson("source_files.json", []),
    readNormalizedJson("plans.json", []),
    readNormalizedJson("bodyweights.json", []),
    readNormalizedJson("nutrition.json", []),
    readNormalizedJson("workouts.json", []),
    readNormalizedJson("apple_daily.json", []),
  ]);

  return {
    generated_at: new Date().toISOString(),
    root: dataRoot,
    widgets,
    weeklyReview,
    tables: {
      masterDaily,
      trainingSessions,
      trainingSets,
    },
    normalized: {
      plans,
      bodyweights,
      nutrition,
      workouts,
      appleDaily,
    },
    imports: {
      importRuns,
      sourceFiles,
    },
  };
}

async function saveBodyweight(payload) {
  const row = {
    date: requireDate(payload.date),
    weight_lb: requireNumber(payload.weight_lb, "weight_lb"),
  };
  await upsertCsv(path.join(manualDir, "bodyweight.csv"), ["date", "weight_lb"], row, "date");
}

async function saveNutrition(payload) {
  const row = {
    date: requireDate(payload.date),
    calories: Math.round(requireNumber(payload.calories, "calories")),
    protein_g: requireNumber(payload.protein_g, "protein_g"),
  };
  await upsertCsv(path.join(manualDir, "nutrition.csv"), ["date", "calories", "protein_g"], row, "date");
}

async function saveWorkout(payload) {
  const date = requireDate(payload.date);
  const name = String(payload.name || "Workout").trim();
  const planDayId = String(payload.plan_day_id || "").trim();
  const exercises = normalizeSubmittedExercises(payload.exercises);
  if (!exercises.length) throw new Error("Workout must include at least one exercise with a set.");

  const filePath = path.join(manualDir, "workouts.json");
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  const existing = await readJson(filePath, {
    schema_version: "n1.manual_workouts.v1",
    exported_at: new Date().toISOString(),
    workouts: [],
  });
  const workoutId = payload.workout_id || `manual-${date}-${Date.now()}`;
  const workout = {
    workout_id: workoutId,
    date,
    plan_day_id: planDayId || undefined,
    name,
    notes: String(payload.notes || "").trim(),
    exercises,
  };
  const workouts = [
    ...existing.workouts.filter((item) => item.workout_id !== workoutId),
    workout,
  ].sort((a, b) => `${a.date}:${a.workout_id}`.localeCompare(`${b.date}:${b.workout_id}`));

  await fs.writeFile(filePath, `${JSON.stringify({
    schema_version: "n1.manual_workouts.v1",
    exported_at: new Date().toISOString(),
    workouts,
  }, null, 2)}\n`);
}

async function upsertCsv(filePath, headers, row, key) {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  let rows = [];
  try {
    rows = rowsToObjects(parseCsv(await fs.readFile(filePath, "utf8")));
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  const map = new Map(rows.map((item) => [item[key], item]));
  map.set(row[key], Object.fromEntries(headers.map((header) => [header, row[header]])));
  const nextRows = [...map.values()].sort((a, b) => String(a[key]).localeCompare(String(b[key])));
  await fs.writeFile(filePath, objectsToCsv(nextRows, headers));
}

function normalizeSubmittedExercises(value) {
  const exercises = Array.isArray(value) ? value : [];
  return exercises.map((exercise, exerciseIndex) => {
    const name = String(exercise.name || "").trim();
    if (!name) return null;
    const sets = (Array.isArray(exercise.sets) ? exercise.sets : []).map((set, setIndex) => {
      const reps = Number(set.reps);
      const load = Number(set.load_lb);
      if (!Number.isFinite(reps) || reps <= 0 || !Number.isFinite(load) || load < 0) return null;
      return {
        set_index: setIndex + 1,
        reps,
        load_lb: load,
      };
    }).filter(Boolean);
    if (!sets.length) return null;
    const exerciseId = String(exercise.exercise_id || slug(name) || `exercise-${exerciseIndex + 1}`).trim();
    return {
      exercise_id: exerciseId,
      name,
      notes: String(exercise.notes || "").trim(),
      sets,
    };
  }).filter(Boolean);
}

function requireDate(value) {
  const date = String(value || "").trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error("Date must be YYYY-MM-DD.");
  return date;
}

function requireNumber(value, fieldName) {
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0) throw new Error(`${fieldName} must be a nonnegative number.`);
  return number;
}

function slug(value) {
  return String(value).toLowerCase().replaceAll(/[^a-z0-9]+/g, "_").replaceAll(/^_+|_+$/g, "");
}

async function readBody(req) {
  let body = "";
  for await (const chunk of req) body += chunk;
  if (!body) return {};
  try {
    return JSON.parse(body);
  } catch {
    throw new Error("Request body must be valid JSON.");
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
  if (filePath.endsWith(".svg")) return "image/svg+xml";
  return "text/plain";
}
