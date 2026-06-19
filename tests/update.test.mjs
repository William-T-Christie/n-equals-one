import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";

const projectRoot = path.resolve(import.meta.dirname, "..");
const updateScript = path.join(projectRoot, "packages", "ingestion", "src", "update.mjs");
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
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [updateScript], {
      cwd: projectRoot,
      env: { ...process.env, N1_ROOT: root },
      stdio: "pipe",
    });
    let output = "";
    child.stdout.on("data", (chunk) => { output += chunk; });
    child.stderr.on("data", (chunk) => { output += chunk; });
    child.on("exit", (code) => {
      if (code === 0) resolve(output);
      else reject(new Error(`update exited with ${code}: ${output}`));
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
