import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";

const projectRoot = path.resolve(import.meta.dirname, "..");
const updateScript = path.join(projectRoot, "packages", "ingestion", "src", "update.mjs");
const fakeDataScript = path.join(projectRoot, "tools", "generate-fake-data.mjs");
const serverScript = path.join(projectRoot, "apps", "dashboard", "server.mjs");

test("update imports fixtures and produces dashboard-ready outputs", async () => {
  const root = await makeFixtureRoot();
  await runUpdate(root);

  const sets = await readJson(path.join(root, "data", "processed", "training_sets.json"));
  const widgets = await readJson(path.join(root, "data", "processed", "widgets.json"));
  const review = await readJson(path.join(root, "data", "processed", "weekly_review.json"));

  assert.equal(sets.length, 8);
  assert.equal(widgets.planActual.planned_sessions, 4);
  assert.equal(widgets.planActual.logged_sessions, 2);
  assert.match(review.summary, /2 of 4 planned sessions/);
});

test("running update twice skips duplicate source files without duplicating rows", async () => {
  const root = await makeFixtureRoot();
  await runUpdate(root);
  const firstSets = await readJson(path.join(root, "data", "processed", "training_sets.json"));
  await runUpdate(root);
  const secondSets = await readJson(path.join(root, "data", "processed", "training_sets.json"));
  const sourceFiles = await readJson(path.join(root, "data", "normalized", "source_files.json"));

  assert.equal(secondSets.length, firstSets.length);
  assert.ok(sourceFiles.some((file) => file.status === "duplicate"));
});

test("generated fake data uses Apple Health zip shape and populates modeling fields", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "n1-fake-data-test-"));
  await runFakeData(root, ["--days", "45", "--end-date", "2026-06-18"]);
  await fs.stat(path.join(root, "data", "inbox", "apple-health", "export.zip"));
  await runUpdate(root);

  const appleDaily = await readJson(path.join(root, "data", "normalized", "apple_daily.json"));
  const plans = await readJson(path.join(root, "data", "normalized", "plans.json"));
  const workouts = await readJson(path.join(root, "data", "normalized", "workouts.json"));
  const trainingSessions = await readJson(path.join(root, "data", "processed", "training_sessions.json"));
  const trainingSets = await readJson(path.join(root, "data", "processed", "training_sets.json"));
  const masterDailyCsv = await fs.readFile(path.join(root, "data", "processed", "master_daily.csv"), "utf8");
  const sourceFiles = await readJson(path.join(root, "data", "normalized", "source_files.json"));

  assert.equal(appleDaily.length, 45);
  assert.equal(plans.at(-1).days.length, 7);
  assert.equal(plans.at(-1).days.filter((day) => day.exercises.length).length, 4);
  assert.ok(plans.at(-1).days.some((day) => day.type === "rest" && day.exercises.length === 0));
  assert.ok(plans.at(-1).days.some((day) => day.planned_duration_min >= 50));
  assert.ok(workouts.some((workout) => workout.status === "modified"));
  assert.ok(workouts.some((workout) => workout.time_budget_minutes > 0));
  assert.ok(workouts.some((workout) => workout.exercises.some((exercise) => exercise.substituted_from || exercise.equipment_unavailable)));
  assert.ok(trainingSessions.some((session) => session.duration_minutes > 0));
  assert.ok(trainingSets.some((set) => Number.isFinite(set.rir)));
  assert.ok(trainingSets.some((set) => set.is_warmup === true));
  assert.ok(sourceFiles.some((file) => file.source_type === "apple_health_zip" && file.status === "succeeded"));
  assert.ok(appleDaily.some((row) => row.basal_calories > 0));
  assert.ok(appleDaily.some((row) => row.step_count > 0));
  assert.ok(appleDaily.some((row) => row.exercise_minutes > 0));
  assert.ok(appleDaily.some((row) => row.sleep_hours > 0));
  assert.ok(appleDaily.some((row) => row.hrv_sdnn_ms > 0));
  assert.ok(appleDaily.some((row) => row.vo2max_ml_kg_min > 0));
  assert.ok(appleDaily.some((row) => row.apple_body_mass_lb > 0));
  assert.match(masterDailyCsv.split("\n")[0], /basal_calories/);
  assert.match(masterDailyCsv.split("\n")[0], /sleep_hours/);
});

test("bad required data fails loudly", async () => {
  const root = await makeFixtureRoot();
  await fs.writeFile(path.join(root, "data", "inbox", "manual", "bodyweight.csv"), "date,weight_lb\n2026-06-15,heavy\n");

  await assert.rejects(() => runUpdate(root), /exited with 1/);
  const importRuns = await readJson(path.join(root, "data", "normalized", "import_runs.json"));
  assert.equal(importRuns.at(-1).status, "failed");
});

test("local API serves fixed widget data", async () => {
  const root = await makeFixtureRoot();
  await runUpdate(root);
  const port = 6200 + Math.floor(Math.random() * 200);
  const server = spawn(process.execPath, [serverScript], {
    cwd: projectRoot,
    env: { ...process.env, N1_ROOT: root, PORT: String(port) },
    stdio: ["ignore", "ignore", "ignore"],
  });

  try {
    await waitForServer(port);
    const response = await fetch(`http://localhost:${port}/api/widgets/data-freshness`);
    const body = await response.json();
    assert.equal(response.status, 200);
    assert.equal(body.bodyweights_logged_this_week, 7);
  } finally {
    server.kill();
  }
});

test("local API serves app snapshot and accepts manual bodyweight edits", async () => {
  const root = await makeFixtureRoot();
  await runUpdate(root);
  const port = 6500 + Math.floor(Math.random() * 200);
  const server = spawn(process.execPath, [serverScript], {
    cwd: projectRoot,
    env: { ...process.env, N1_ROOT: root, PORT: String(port) },
    stdio: ["ignore", "ignore", "ignore"],
  });

  try {
    await waitForServer(port);
    const first = await fetch(`http://localhost:${port}/api/snapshot`);
    const firstBody = await first.json();
    assert.equal(first.status, 200);
    assert.equal(firstBody.tables.masterDaily.length, 7);

    const update = await fetch(`http://localhost:${port}/api/manual/bodyweight`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ date: "2026-06-21", weight_lb: 170.8 }),
    });
    const updateBody = await update.json();
    assert.equal(update.status, 200);
    assert.equal(updateBody.status, "succeeded");

    const second = await fetch(`http://localhost:${port}/api/snapshot`);
    const secondBody = await second.json();
    assert.equal(secondBody.tables.masterDaily.find((row) => row.date === "2026-06-21").weight_lb, 170.8);
  } finally {
    server.kill();
  }
});

async function makeFixtureRoot() {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "n1-test-"));
  await fs.mkdir(path.join(root, "data", "inbox", "manual"), { recursive: true });
  await fs.mkdir(path.join(root, "data", "inbox", "apple-health"), { recursive: true });
  await fs.mkdir(path.join(root, "data", "inbox", "phone-exports"), { recursive: true });
  await fs.cp(path.join(projectRoot, "tests", "fixtures", "manual"), path.join(root, "data", "inbox", "manual"), { recursive: true });
  await fs.cp(path.join(projectRoot, "tests", "fixtures", "apple-health"), path.join(root, "data", "inbox", "apple-health"), { recursive: true });
  return root;
}

function runUpdate(root) {
  return runNode(updateScript, root);
}

function runFakeData(root, args = []) {
  return runNode(fakeDataScript, root, args);
}

function runNode(script, root, args = []) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [script, ...args], {
      cwd: projectRoot,
      env: { ...process.env, N1_ROOT: root },
      stdio: "pipe",
    });
    let output = "";
    child.stdout.on("data", (chunk) => { output += chunk; });
    child.stderr.on("data", (chunk) => { output += chunk; });
    child.on("exit", (code) => {
      if (code === 0) resolve(output);
      else reject(new Error(`${path.basename(script)} exited with ${code}: ${output}`));
    });
    child.on("error", reject);
  });
}

async function waitForServer(port) {
  const started = Date.now();
  while (Date.now() - started < 5000) {
    try {
      const response = await fetch(`http://localhost:${port}/api/weekly-review`);
      if (response.status === 200) return;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }
  throw new Error("server did not start");
}

async function readJson(filePath) {
  return JSON.parse(await fs.readFile(filePath, "utf8"));
}
