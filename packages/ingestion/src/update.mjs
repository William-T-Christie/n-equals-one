import crypto from "node:crypto";
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import readline from "node:readline";
import { spawn } from "node:child_process";
import YAML from "yaml";
import { buildProcessed } from "../../analytics/src/index.mjs";
import { parseCsv, rowsToObjects } from "../../exporter/src/csv.mjs";
import { ensureDir, readJson, writeJsonAtomic, writeTextAtomic } from "../../exporter/src/files.mjs";
import {
  appleDailyRowSchema,
  bodyweightRowSchema,
  importRunSchema,
  manualWorkoutsExportSchema,
  nutritionRowSchema,
  parseNumber,
  planSchema,
  requireKnownSchema,
  sourceFileSchema,
  workoutRowSchema,
} from "../../schemas/src/index.mjs";

const root = path.resolve(process.env.N1_ROOT || process.cwd());
const dataDir = path.join(root, "data");
const inboxDir = path.join(dataDir, "inbox");
const normalizedDir = path.join(dataDir, "normalized");
const processedDir = path.join(dataDir, "processed");
const logsDir = path.join(dataDir, "logs");
const lockPath = path.join(logsDir, "update.lock");

await main();

async function main() {
  await ensureCoreDirs();
  const lock = await acquireLock();
  const startedAt = new Date().toISOString();
  const importRun = {
    import_run_id: `run_${startedAt.replaceAll(/[-:.TZ]/g, "")}`,
    started_at: startedAt,
    status: "running",
    source_files_seen: 0,
    source_files_imported: 0,
    source_files_skipped: 0,
  };

  const state = await loadState();
  state.importRuns.push(importRun);

  try {
    const sources = await discoverSources();
    importRun.source_files_seen = sources.length;

    for (const source of sources) {
      const result = await importSource(source, state);
      if (result === "imported") importRun.source_files_imported += 1;
      if (result === "skipped") importRun.source_files_skipped += 1;
    }

    const processed = buildProcessed(state);
    await writeState(state);
    await writeProcessed(processed);

    importRun.status = "succeeded";
    importRun.finished_at = new Date().toISOString();
    await writeJsonAtomic(path.join(normalizedDir, "import_runs.json"), state.importRuns.map((run) => importRunSchema.parse(run)));
    console.log(`N=1 update succeeded: ${importRun.source_files_imported} imported, ${importRun.source_files_skipped} skipped.`);
  } catch (error) {
    importRun.status = "failed";
    importRun.error = error.message;
    importRun.finished_at = new Date().toISOString();
    await writeJsonAtomic(path.join(normalizedDir, "import_runs.json"), state.importRuns.map((run) => importRunSchema.parse(run)));
    console.error(`N=1 update failed: ${error.message}`);
    process.exitCode = 1;
  } finally {
    await lock.close();
    await fsp.rm(lockPath, { force: true });
  }
}

async function ensureCoreDirs() {
  await Promise.all([
    ensureDir(path.join(inboxDir, "manual")),
    ensureDir(path.join(inboxDir, "phone-exports")),
    ensureDir(path.join(inboxDir, "apple-health")),
    ensureDir(normalizedDir),
    ensureDir(processedDir),
    ensureDir(logsDir),
  ]);
}

async function acquireLock() {
  try {
    const handle = await fsp.open(lockPath, "wx");
    await handle.writeFile(JSON.stringify({ pid: process.pid, started_at: new Date().toISOString() }));
    return handle;
  } catch (error) {
    if (error.code === "EEXIST") throw new Error("Another update is already running.");
    throw error;
  }
}

async function loadState() {
  return {
    sourceFiles: await readJson(path.join(normalizedDir, "source_files.json"), []),
    importRuns: await readJson(path.join(normalizedDir, "import_runs.json"), []),
    bodyweights: await readJson(path.join(normalizedDir, "bodyweights.json"), []),
    nutrition: await readJson(path.join(normalizedDir, "nutrition.json"), []),
    workouts: await readJson(path.join(normalizedDir, "workouts.json"), []),
    plans: await readJson(path.join(normalizedDir, "plans.json"), []),
    appleDaily: await readJson(path.join(normalizedDir, "apple_daily.json"), []),
  };
}

async function writeState(state) {
  await Promise.all([
    writeJsonAtomic(path.join(normalizedDir, "source_files.json"), state.sourceFiles.map((item) => sourceFileSchema.parse(item))),
    writeJsonAtomic(path.join(normalizedDir, "import_runs.json"), state.importRuns.map((item) => importRunSchema.parse(item))),
    writeJsonAtomic(path.join(normalizedDir, "bodyweights.json"), state.bodyweights.map((item) => bodyweightRowSchema.parse(item))),
    writeJsonAtomic(path.join(normalizedDir, "nutrition.json"), state.nutrition.map((item) => nutritionRowSchema.parse(item))),
    writeJsonAtomic(path.join(normalizedDir, "workouts.json"), state.workouts.map((item) => workoutRowSchema.parse(item))),
    writeJsonAtomic(path.join(normalizedDir, "plans.json"), state.plans.map((item) => planSchema.parse(item))),
    writeJsonAtomic(path.join(normalizedDir, "apple_daily.json"), state.appleDaily.map((item) => appleDailyRowSchema.parse(item))),
  ]);
}

async function writeProcessed(processed) {
  await Promise.all([
    writeJsonAtomic(path.join(processedDir, "master_daily.json"), processed.masterDaily),
    writeTextAtomic(path.join(processedDir, "master_daily.csv"), processed.csv.masterDaily),
    writeJsonAtomic(path.join(processedDir, "training_sessions.json"), processed.trainingSessions),
    writeTextAtomic(path.join(processedDir, "training_sessions.csv"), processed.csv.trainingSessions),
    writeJsonAtomic(path.join(processedDir, "training_sets.json"), processed.trainingSets),
    writeTextAtomic(path.join(processedDir, "training_sets.csv"), processed.csv.trainingSets),
    writeJsonAtomic(path.join(processedDir, "widgets.json"), processed.widgets),
    writeJsonAtomic(path.join(processedDir, "weekly_review.json"), processed.weeklyReview),
  ]);
}

async function discoverSources() {
  const candidates = [
    { source_type: "manual_bodyweight_csv", filePath: path.join(inboxDir, "manual", "bodyweight.csv") },
    { source_type: "manual_nutrition_csv", filePath: path.join(inboxDir, "manual", "nutrition.csv") },
    { source_type: "manual_workouts_json", filePath: path.join(inboxDir, "manual", "workouts.json") },
    { source_type: "plan_yaml", filePath: path.join(inboxDir, "manual", "plan.yaml") },
  ];

  for (const filePath of await listFiles(path.join(inboxDir, "phone-exports"), ".json")) {
    candidates.push({ source_type: "phone_export_json", filePath });
  }
  for (const filePath of [
    ...await listFiles(path.join(inboxDir, "apple-health"), ".xml"),
    ...await listFiles(path.join(inboxDir, "apple-health"), ".zip"),
  ]) {
    candidates.push({ source_type: filePath.endsWith(".zip") ? "apple_health_zip" : "apple_health_xml", filePath });
  }

  const existing = [];
  for (const candidate of candidates) {
    try {
      const stat = await fsp.stat(candidate.filePath);
      if (stat.isFile()) existing.push({ ...candidate, stat });
    } catch {
      // Missing optional sources are fine.
    }
  }
  return existing;
}

async function importSource(source, state) {
  const sha256 = await hashFile(source.filePath);
  const importedAt = new Date().toISOString();
  const existing = state.sourceFiles.find((file) => file.sha256 === sha256 && file.status === "succeeded");
  const sourceFileId = `${source.source_type}_${sha256.slice(0, 12)}`;

  if (existing) {
    state.sourceFiles.push({
      source_file_id: `${sourceFileId}_duplicate_${Date.now()}`,
      source_type: source.source_type,
      path: relativePath(source.filePath),
      sha256,
      size_bytes: source.stat.size,
      imported_at: importedAt,
      status: "duplicate",
      records_imported: 0,
    });
    return "skipped";
  }

  try {
    const context = { sourceFileId, sourceFileHash: sha256, importedAt };
    const imported = await parseSource(source, context, state);
    state.sourceFiles.push({
      source_file_id: sourceFileId,
      source_type: source.source_type,
      path: relativePath(source.filePath),
      sha256,
      size_bytes: source.stat.size,
      imported_at: importedAt,
      status: "succeeded",
      records_imported: imported,
    });
    return "imported";
  } catch (error) {
    state.sourceFiles.push({
      source_file_id: sourceFileId,
      source_type: source.source_type,
      path: relativePath(source.filePath),
      sha256,
      size_bytes: source.stat.size,
      imported_at: importedAt,
      status: "failed",
      records_imported: 0,
      error: error.message,
    });
    throw error;
  }
}

async function parseSource(source, context, state) {
  switch (source.source_type) {
    case "manual_bodyweight_csv":
      return importBodyweightCsv(source.filePath, context, state);
    case "manual_nutrition_csv":
      return importNutritionCsv(source.filePath, context, state);
    case "manual_workouts_json":
    case "phone_export_json":
      return importWorkoutsJson(source.filePath, context, state);
    case "plan_yaml":
      return importPlanYaml(source.filePath, state);
    case "apple_health_xml":
    case "apple_health_zip":
      return importAppleHealth(source.filePath, context, state);
    default:
      throw new Error(`Unsupported source type: ${source.source_type}`);
  }
}

async function importBodyweightCsv(filePath, context, state) {
  const rows = rowsToObjects(parseCsv(await fsp.readFile(filePath, "utf8")));
  const imported = rows.map((row) => bodyweightRowSchema.parse({
    date: row.date,
    weight_lb: parseNumber(row.weight_lb, "weight_lb"),
    source_file_id: context.sourceFileId,
    source_file_hash: context.sourceFileHash,
    imported_at: context.importedAt,
  }));
  state.bodyweights = mergeByKey(state.bodyweights, imported, (row) => row.date);
  return imported.length;
}

async function importNutritionCsv(filePath, context, state) {
  const rows = rowsToObjects(parseCsv(await fsp.readFile(filePath, "utf8")));
  const imported = rows.map((row) => nutritionRowSchema.parse({
    date: row.date,
    calories: parseNumber(row.calories, "calories"),
    protein_g: parseNumber(row.protein_g, "protein_g"),
    source_file_id: context.sourceFileId,
    source_file_hash: context.sourceFileHash,
    imported_at: context.importedAt,
  }));
  state.nutrition = mergeByKey(state.nutrition, imported, (row) => row.date);
  return imported.length;
}

async function importWorkoutsJson(filePath, context, state) {
  const data = JSON.parse(await fsp.readFile(filePath, "utf8"));
  const normalized = normalizeWorkoutExport(data);
  const parsed = requireKnownSchema(normalized, manualWorkoutsExportSchema, "Workout export");
  const imported = parsed.workouts.map((workout) => workoutRowSchema.parse({
    ...workout,
    source_file_id: context.sourceFileId,
    source_file_hash: context.sourceFileHash,
    imported_at: context.importedAt,
  }));
  state.workouts = mergeByKey(state.workouts, imported, (row) => row.workout_id);
  return imported.length;
}

function normalizeWorkoutExport(data) {
  if (data.schema_version === "n1.manual_workouts.v1") return data;

  if (Array.isArray(data.workoutLogs)) {
    const exerciseIndex = new Map();
    for (const session of data.sessions || data.sessionSnapshot || []) {
      for (const exercise of session.exercises || []) exerciseIndex.set(exercise.id, exercise.name);
    }

    return {
      schema_version: "n1.manual_workouts.v1",
      exported_at: data.exportedAt || new Date().toISOString(),
      workouts: data.workoutLogs.map((log) => ({
        workout_id: log.id,
        date: log.localDate,
        plan_day_id: log.sessionId,
        name: sessionNameFor(data, log.sessionId),
        notes: log.notes || "",
        exercises: Object.entries(log.sets || {}).map(([exerciseId, sets]) => ({
          exercise_id: exerciseId,
          name: log.substitutions?.[exerciseId]?.to || exerciseIndex.get(exerciseId) || exerciseId,
          sets: sets.map((set, index) => ({
            set_index: index + 1,
            reps: Number(set.reps),
            load_lb: Number(set.load),
          })),
        })).filter((exercise) => exercise.sets.length),
      })).filter((workout) => workout.exercises.length),
    };
  }

  return data;
}

function sessionNameFor(data, sessionId) {
  return (data.sessions || data.sessionSnapshot || []).find((session) => session.id === sessionId)?.name || sessionId || "";
}

async function importPlanYaml(filePath, state) {
  const plan = requireKnownSchema(YAML.parse(await fsp.readFile(filePath, "utf8")), planSchema, "Plan");
  state.plans = mergeByKey(state.plans, [plan], (row) => row.plan_id);
  return 1;
}

async function importAppleHealth(filePath, context, state) {
  const daily = new Map();
  const stream = openAppleHealthStream(filePath);
  const rl = readline.createInterface({ input: stream, crlfDelay: Infinity });

  for await (const line of rl) {
    if (line.includes("<ActivitySummary ")) {
      const attrs = parseAttrs(line);
      const date = attrs.dateComponents;
      if (!date) continue;
      const row = getAppleRow(daily, date);
      row.activity_summary_exercise_minutes = numberOrZero(attrs.appleExerciseTime);
      row.activity_summary_stand_hours = numberOrZero(attrs.appleStandHours);
    }

    if (line.includes("<Workout ")) {
      const attrs = parseAttrs(line);
      const date = dateKey(attrs.startDate || attrs.endDate);
      if (!date) continue;
      const row = getAppleRow(daily, date);
      row.workouts += 1;
      row.active_calories += numberOrZero(attrs.totalEnergyBurned);
    }

    if (!line.includes("<Record ")) continue;
    const attrs = parseAttrs(line);
    const date = attrs.type === "HKCategoryTypeIdentifierSleepAnalysis"
      ? dateKey(attrs.endDate || attrs.startDate)
      : dateKey(attrs.startDate || attrs.endDate);
    if (!date) continue;
    const row = getAppleRow(daily, date);

    if (attrs.type === "HKQuantityTypeIdentifierActiveEnergyBurned") {
      row.active_calories += convertEnergyToKcal(Number(attrs.value), attrs.unit);
    }
    if (attrs.type === "HKQuantityTypeIdentifierBasalEnergyBurned") {
      row.basal_calories += convertEnergyToKcal(Number(attrs.value), attrs.unit);
    }
    if (attrs.type === "HKQuantityTypeIdentifierDistanceWalkingRunning") {
      row.walking_running_distance_mi += convertDistanceToMiles(Number(attrs.value), attrs.unit);
    }
    if (attrs.type === "HKQuantityTypeIdentifierStepCount") {
      row.step_count += Math.round(numberOrZero(attrs.value));
    }
    if (attrs.type === "HKQuantityTypeIdentifierFlightsClimbed") {
      row.flights_climbed += numberOrZero(attrs.value);
    }
    if (attrs.type === "HKQuantityTypeIdentifierAppleExerciseTime") {
      row.exercise_minutes += convertDurationToMinutes(Number(attrs.value), attrs.unit);
    }
    if (attrs.type === "HKQuantityTypeIdentifierAppleStandTime") {
      row.stand_minutes += convertDurationToMinutes(Number(attrs.value), attrs.unit);
    }
    if (attrs.type === "HKQuantityTypeIdentifierHeartRate") {
      row.hr_sum += Number(attrs.value) || 0;
      row.hr_count += Number.isFinite(Number(attrs.value)) ? 1 : 0;
    }
    if (attrs.type === "HKQuantityTypeIdentifierRestingHeartRate") {
      row.resting_hr_sum += Number(attrs.value) || 0;
      row.resting_hr_count += Number.isFinite(Number(attrs.value)) ? 1 : 0;
    }
    if (attrs.type === "HKQuantityTypeIdentifierHeartRateVariabilitySDNN") {
      row.hrv_sum += Number(attrs.value) || 0;
      row.hrv_count += Number.isFinite(Number(attrs.value)) ? 1 : 0;
    }
    if (attrs.type === "HKQuantityTypeIdentifierVO2Max") {
      row.vo2_sum += Number(attrs.value) || 0;
      row.vo2_count += Number.isFinite(Number(attrs.value)) ? 1 : 0;
    }
    if (attrs.type === "HKQuantityTypeIdentifierBodyMass") {
      const bodyMass = convertMassToPounds(Number(attrs.value), attrs.unit);
      if (bodyMass) row.apple_body_mass_lb = bodyMass;
    }
    if (attrs.type === "HKCategoryTypeIdentifierSleepAnalysis" && String(attrs.value).includes("Asleep")) {
      row.sleep_hours += durationHours(attrs.startDate, attrs.endDate);
    }
  }

  const imported = [...daily.values()].map((row) => appleDailyRowSchema.parse({
    date: row.date,
    active_calories: round(row.active_calories, 1),
    basal_calories: round(row.basal_calories, 1),
    walking_running_distance_mi: round(row.walking_running_distance_mi, 3),
    step_count: row.step_count,
    flights_climbed: round(row.flights_climbed, 1),
    exercise_minutes: round(row.exercise_minutes || row.activity_summary_exercise_minutes, 1),
    stand_hours: round(row.stand_minutes ? row.stand_minutes / 60 : row.activity_summary_stand_hours, 1),
    sleep_hours: round(row.sleep_hours, 2),
    workouts: row.workouts,
    avg_workout_hr_bpm: row.hr_count ? round(row.hr_sum / row.hr_count, 1) : undefined,
    resting_hr_bpm: row.resting_hr_count ? round(row.resting_hr_sum / row.resting_hr_count, 1) : undefined,
    hrv_sdnn_ms: row.hrv_count ? round(row.hrv_sum / row.hrv_count, 1) : undefined,
    vo2max_ml_kg_min: row.vo2_count ? round(row.vo2_sum / row.vo2_count, 1) : undefined,
    apple_body_mass_lb: row.apple_body_mass_lb ? round(row.apple_body_mass_lb, 1) : undefined,
    source_file_id: context.sourceFileId,
    source_file_hash: context.sourceFileHash,
    imported_at: context.importedAt,
  }));

  state.appleDaily = mergeByKey(state.appleDaily, imported, (row) => row.date);
  return imported.length;
}

function openAppleHealthStream(filePath) {
  if (filePath.endsWith(".xml")) return fs.createReadStream(filePath);
  const child = spawn("unzip", ["-p", filePath, "apple_health_export/export.xml"], { stdio: ["ignore", "pipe", "inherit"] });
  return child.stdout;
}

function getAppleRow(daily, date) {
  if (!daily.has(date)) {
    daily.set(date, {
      date,
      active_calories: 0,
      basal_calories: 0,
      walking_running_distance_mi: 0,
      step_count: 0,
      flights_climbed: 0,
      exercise_minutes: 0,
      activity_summary_exercise_minutes: 0,
      stand_minutes: 0,
      activity_summary_stand_hours: 0,
      sleep_hours: 0,
      workouts: 0,
      hr_sum: 0,
      hr_count: 0,
      resting_hr_sum: 0,
      resting_hr_count: 0,
      hrv_sum: 0,
      hrv_count: 0,
      vo2_sum: 0,
      vo2_count: 0,
      apple_body_mass_lb: undefined,
    });
  }
  return daily.get(date);
}

function parseAttrs(line) {
  const attrs = {};
  for (const match of line.matchAll(/([A-Za-z0-9_]+)="([^"]*)"/g)) attrs[match[1]] = decodeXml(match[2]);
  return attrs;
}

function decodeXml(value) {
  return value
    .replaceAll("&quot;", "\"")
    .replaceAll("&apos;", "'")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&amp;", "&");
}

function dateKey(value) {
  return value?.slice(0, 10) || "";
}

function convertEnergyToKcal(value, unit) {
  if (!Number.isFinite(value)) return 0;
  if (unit === "kJ") return value * 0.239006;
  return value;
}

function convertDistanceToMiles(value, unit) {
  if (!Number.isFinite(value)) return 0;
  if (unit === "km") return value * 0.621371;
  if (unit === "m") return value * 0.000621371;
  return value;
}

function convertDurationToMinutes(value, unit) {
  if (!Number.isFinite(value)) return 0;
  if (unit === "s" || unit === "sec") return value / 60;
  if (unit === "hr") return value * 60;
  return value;
}

function convertMassToPounds(value, unit) {
  if (!Number.isFinite(value)) return 0;
  if (unit === "kg") return value * 2.20462;
  if (unit === "st") return value * 14;
  return value;
}

function durationHours(startDate, endDate) {
  const start = parseAppleDate(startDate);
  const end = parseAppleDate(endDate);
  if (!start || !end || end <= start) return 0;
  return (end - start) / 3600000;
}

function parseAppleDate(value) {
  if (!value) return null;
  const normalized = value
    .replace(/^(\d{4}-\d{2}-\d{2}) /, "$1T")
    .replace(/ ([+-]\d{2})(\d{2})$/, "$1:$2");
  const parsed = new Date(normalized);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function numberOrZero(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
}

async function listFiles(dirPath, extension) {
  try {
    const entries = await fsp.readdir(dirPath, { withFileTypes: true });
    return entries
      .filter((entry) => entry.isFile() && entry.name.endsWith(extension))
      .map((entry) => path.join(dirPath, entry.name))
      .sort();
  } catch {
    return [];
  }
}

async function hashFile(filePath) {
  const hash = crypto.createHash("sha256");
  await new Promise((resolve, reject) => {
    fs.createReadStream(filePath)
      .on("data", (chunk) => hash.update(chunk))
      .on("error", reject)
      .on("end", resolve);
  });
  return hash.digest("hex");
}

function mergeByKey(existing, incoming, keyFn) {
  const map = new Map(existing.map((row) => [keyFn(row), row]));
  for (const row of incoming) map.set(keyFn(row), row);
  return [...map.values()].sort((a, b) => String(keyFn(a)).localeCompare(String(keyFn(b))));
}

function relativePath(filePath) {
  return path.relative(root, filePath);
}

function round(value, decimals) {
  return Number(value.toFixed(decimals));
}
