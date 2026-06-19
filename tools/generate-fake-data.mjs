import fs from "node:fs/promises";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import YAML from "yaml";

const execFileAsync = promisify(execFile);
const root = path.resolve(process.env.N1_ROOT || process.cwd());
const inbox = path.join(root, "data", "inbox");
const args = parseArgs(process.argv.slice(2));
const dayCount = Number(args.days || 180);
const endDate = args["end-date"] || localDate(new Date());
const startDate = addDays(endDate, -(dayCount - 1));

const plan = buildPlan(startDate);
const dates = Array.from({ length: dayCount }, (_, index) => addDays(startDate, index));
const bodyweights = buildBodyweights(dates);
const nutrition = buildNutrition(dates);
const workouts = buildWorkouts(dates, plan);
const appleHealthXml = buildAppleHealthXml(dates, workouts);

await fs.mkdir(path.join(inbox, "manual"), { recursive: true });
await fs.mkdir(path.join(inbox, "apple-health"), { recursive: true });
await fs.mkdir(path.join(inbox, "phone-exports"), { recursive: true });

await fs.writeFile(path.join(inbox, "manual", "plan.yaml"), YAML.stringify(plan));
await fs.writeFile(path.join(inbox, "manual", "bodyweight.csv"), toCsv(["date", "weight_lb"], bodyweights));
await fs.writeFile(path.join(inbox, "manual", "nutrition.csv"), toCsv(["date", "calories", "protein_g"], nutrition));
await fs.writeFile(path.join(inbox, "manual", "workouts.json"), `${JSON.stringify({
  schema_version: "n1.manual_workouts.v1",
  exported_at: new Date().toISOString(),
  workouts,
}, null, 2)}\n`);
await writeAppleHealthZip(appleHealthXml);

console.log(`Generated fake N=1 data:
- dates: ${startDate} to ${endDate}
- bodyweights: ${bodyweights.length}
- nutrition days: ${nutrition.length}
- workouts: ${workouts.length}
- apple health days: ${dates.length}
`);

function buildPlan(start) {
  return {
    schema_version: "n1.plan.v1",
    plan_id: "fake-2026-hybrid-cut-v1",
    name: "Fake Hybrid Cut V1",
    phase: "cut",
    start_date: start,
    timezone: "America/Los_Angeles",
    days: [
      {
        day_id: "push",
        weekday: "Monday",
        name: "Push",
        exercises: [
          { exercise_id: "bench_press", name: "Bench Press", target_sets: 3, target_reps: "6-8" },
          { exercise_id: "incline_press", name: "Incline Press", target_sets: 3, target_reps: "8-10" },
          { exercise_id: "lateral_raise", name: "Lateral Raise", target_sets: 3, target_reps: "12-15" },
        ],
      },
      {
        day_id: "lower",
        weekday: "Tuesday",
        name: "Lower",
        exercises: [
          { exercise_id: "barbell_rdl", name: "Barbell RDL", target_sets: 3, target_reps: "8-10" },
          { exercise_id: "split_squat", name: "Split Squat", target_sets: 3, target_reps: "8-10" },
          { exercise_id: "calf_raise", name: "Standing Calf Raise", target_sets: 3, target_reps: "10-15" },
        ],
      },
      {
        day_id: "pull",
        weekday: "Thursday",
        name: "Pull",
        exercises: [
          { exercise_id: "weighted_pullup", name: "Weighted Pull-Up", target_sets: 3, target_reps: "5-8" },
          { exercise_id: "lat_pulldown", name: "Lat Pulldown", target_sets: 3, target_reps: "8-12" },
          { exercise_id: "row", name: "Row", target_sets: 3, target_reps: "8-12" },
        ],
      },
      {
        day_id: "upper",
        weekday: "Saturday",
        name: "Upper",
        exercises: [
          { exercise_id: "military_press", name: "Military Press", target_sets: 3, target_reps: "6-8" },
          { exercise_id: "weighted_dip", name: "Weighted Dip", target_sets: 3, target_reps: "6-10" },
          { exercise_id: "incline_press", name: "Incline Press", target_sets: 3, target_reps: "8-10" },
        ],
      },
    ],
  };
}

function buildBodyweights(dates) {
  const startWeight = 178.4;
  const weeklyLoss = 0.45;
  return dates.map((date, index) => {
    const trend = startWeight - (weeklyLoss * index / 7);
    const noise = Math.sin(index * 0.9) * 0.35 + Math.sin(index * 0.21) * 0.18;
    return {
      date,
      weight_lb: round(trend + noise, 1),
    };
  });
}

function buildNutrition(dates) {
  return dates
    .filter((_, index) => index % 17 !== 6 && index % 29 !== 11)
    .map((date, index) => {
      const trainingDay = ["Monday", "Tuesday", "Thursday", "Saturday"].includes(weekday(date));
      const baseCalories = trainingDay ? 2260 : 2020;
      return {
        date,
        calories: Math.round(baseCalories + Math.sin(index * 0.7) * 140 + (index % 13 === 0 ? 260 : 0)),
        protein_g: Math.round(168 + Math.sin(index * 0.44) * 11),
      };
    });
}

function buildWorkouts(dates, plan) {
  const planByWeekday = new Map(plan.days.map((day) => [day.weekday, day]));
  const workouts = [];
  const liftProgress = {
    bench_press: { base: 135, step: 0.55 },
    incline_press: { base: 70, step: 0.3 },
    lateral_raise: { base: 20, step: 0.08 },
    barbell_rdl: { base: 185, step: 0.75 },
    split_squat: { base: 45, step: 0.2 },
    calf_raise: { base: 110, step: 0.45 },
    weighted_pullup: { base: 10, step: 0.22 },
    lat_pulldown: { base: 120, step: 0.5 },
    row: { base: 115, step: 0.45 },
    military_press: { base: 85, step: 0.28 },
    weighted_dip: { base: 25, step: 0.25 },
  };

  dates.forEach((date, dateIndex) => {
    const day = planByWeekday.get(weekday(date));
    if (!day) return;
    const skip = dateIndex % 41 === 10 || dateIndex % 53 === 17;
    if (skip) return;
    const shortDay = dateIndex % 37 === 8;

    workouts.push({
      workout_id: `fake-${date}-${day.day_id}`,
      date,
      plan_day_id: day.day_id,
      name: day.name,
      notes: shortDay ? "Short session. Kept main work, trimmed accessories." : "",
      exercises: day.exercises.slice(0, shortDay ? 2 : day.exercises.length).map((exercise) => {
        const progress = liftProgress[exercise.exercise_id] || { base: 50, step: 0.2 };
        const load = roundToNearest(progress.base + progress.step * dateIndex + Math.sin(dateIndex * 0.3) * 3, 5);
        const targetSets = exercise.target_sets;
        return {
          exercise_id: exercise.exercise_id,
          name: exercise.name,
          notes: dateIndex % 46 === 4 && exercise.exercise_id === "split_squat" ? "Kept depth conservative." : "",
          sets: Array.from({ length: targetSets }, (_, setIndex) => ({
            set_index: setIndex + 1,
            reps: repsFor(exercise.target_reps, dateIndex, setIndex),
            load_lb: load,
          })),
        };
      }),
    });
  });

  return workouts;
}

function buildAppleHealthXml(dates, workouts) {
  const workoutDates = new Set(workouts.map((workout) => workout.date));
  const workoutByDate = new Map(workouts.map((workout) => [workout.date, workout]));
  const lines = [
    "<?xml version=\"1.0\" encoding=\"UTF-8\"?>",
    "<!DOCTYPE HealthData>",
    "<HealthData locale=\"en_US\">",
    `  <ExportDate value="${endDate} 12:00:00 -0700"/>`,
    "  <Me HKCharacteristicTypeIdentifierBiologicalSex=\"HKBiologicalSexMale\" HKCharacteristicTypeIdentifierBloodType=\"HKBloodTypeNotSet\" HKCharacteristicTypeIdentifierDateOfBirth=\"2004-01-01\" HKCharacteristicTypeIdentifierFitzpatrickSkinType=\"HKFitzpatrickSkinTypeNotSet\"/>",
  ];

  dates.forEach((date, index) => {
    const trainingDay = workoutDates.has(date);
    const lowRecovery = index % 31 === 9 || index % 47 === 14;
    const missingWatchNight = index % 23 === 5;
    const veryLowMovement = index % 41 === 22;
    const active = Math.round((trainingDay ? 520 : veryLowMovement ? 180 : 330) + Math.sin(index * 0.38) * 95);
    const basal = Math.round(1710 + Math.sin(index * 0.13) * 45);
    const distance = round((trainingDay ? 2.1 : veryLowMovement ? 1.1 : 3.0) + Math.sin(index * 0.27) * 0.75 + (index % 19 === 0 ? 2.2 : 0), 2);
    const steps = Math.max(1100, Math.round(distance * 2150 + (trainingDay ? 900 : 0) + Math.sin(index * 0.31) * 650));
    const flights = Math.max(0, Math.round(4 + Math.sin(index * 0.41) * 5 + (trainingDay ? 2 : 0)));
    const exerciseMinutes = Math.max(0, Math.round((trainingDay ? 52 : 18) + Math.sin(index * 0.29) * 9));
    const standHours = Math.max(4, Math.min(14, Math.round(11 + Math.sin(index * 0.22) * 2 - (veryLowMovement ? 4 : 0))));
    const restingHr = Math.round((lowRecovery ? 66 : 58) + Math.sin(index * 0.19) * 4);
    const hrv = Math.max(24, Math.round((lowRecovery ? 38 : 56) + Math.sin(index * 0.17) * 8));
    const vo2 = round(47.2 + Math.sin(index * 0.05) * 1.4 - index * 0.002, 1);
    const sleepHours = round((lowRecovery ? 5.4 : 7.1) + Math.sin(index * 0.33) * 0.65, 2);
    const bodyMass = round(178.4 - (0.45 * index / 7) + Math.sin(index * 0.21) * 0.25, 1);
    const start = `${date} 08:00:00 -0700`;
    const end = `${date} 21:00:00 -0700`;
    lines.push(`  <ActivitySummary dateComponents="${date}" activeEnergyBurned="${active}" activeEnergyBurnedGoal="650" activeEnergyBurnedUnit="Cal" appleMoveTime="0" appleMoveTimeGoal="0" appleExerciseTime="${exerciseMinutes}" appleExerciseTimeGoal="30" appleStandHours="${standHours}" appleStandHoursGoal="12"/>`);

    addDailyQuantityRecords(lines, {
      date,
      end,
      active,
      basal,
      distance,
      steps,
      flights,
      exerciseMinutes,
      standHours,
      restingHr,
      hrv,
      vo2,
      includeRecovery: !missingWatchNight,
    });

    if (!missingWatchNight) {
      const sleepStart = `${addDays(date, -1)} 23:18:00 -0700`;
      const sleepEnd = `${date} ${String(5 + Math.floor(sleepHours - 5)).padStart(2, "0")}:${String(Math.round((sleepHours % 1) * 60)).padStart(2, "0")}:00 -0700`;
      lines.push(`  <Record type="HKCategoryTypeIdentifierSleepAnalysis" sourceName="Apple Watch" sourceVersion="11.5" device="${watchDevice()}" creationDate="${sleepEnd}" startDate="${sleepStart}" endDate="${sleepEnd}" value="HKCategoryValueSleepAnalysisAsleepCore"/>`);
    }

    if (index % 14 === 0) {
      lines.push(`  <Record type="HKQuantityTypeIdentifierBodyMass" sourceName="N=1 Fake Scale" sourceVersion="1.0" unit="lb" creationDate="${date} 07:30:00 -0700" startDate="${date} 07:30:00 -0700" endDate="${date} 07:30:00 -0700" value="${bodyMass}"/>`);
    }

    if (trainingDay) {
      const workout = workoutByDate.get(date);
      const workoutStart = `${date} 18:00:00 -0700`;
      const workoutEnd = `${date} 18:50:00 -0700`;
      lines.push(`  <Workout workoutActivityType="HKWorkoutActivityTypeFunctionalStrengthTraining" duration="50" durationUnit="min" sourceName="Apple Watch" sourceVersion="11.5" device="${watchDevice()}" creationDate="${workoutEnd}" startDate="${workoutStart}" endDate="${workoutEnd}">`);
      lines.push("    <MetadataEntry key=\"HKIndoorWorkout\" value=\"1\"/>");
      if (workout?.notes) lines.push(`    <MetadataEntry key="N1FakeWorkoutNote" value="${escapeXml(workout.notes)}"/>`);
      lines.push(`    <WorkoutEvent type="HKWorkoutEventTypePause" date="${date} 18:24:00 -0700" duration="60" durationUnit="sec"/>`);
      lines.push("  </Workout>");
      for (let sample = 0; sample < 6; sample += 1) {
        lines.push(`  <Record type="HKQuantityTypeIdentifierHeartRate" sourceName="Apple Watch" sourceVersion="11.5" device="${watchDevice()}" unit="count/min" creationDate="${workoutEnd}" startDate="${date} 18:${String(sample * 7).padStart(2, "0")}:00 -0700" endDate="${date} 18:${String(sample * 7).padStart(2, "0")}:05 -0700" value="${Math.round(118 + Math.sin(index + sample) * 18)}"/>`);
      }
    } else if (index % 27 === 4) {
      const walkStart = `${date} 12:10:00 -0700`;
      const walkEnd = `${date} 12:42:00 -0700`;
      lines.push(`  <Workout workoutActivityType="HKWorkoutActivityTypeWalking" duration="32" durationUnit="min" sourceName="Apple Watch" sourceVersion="11.5" device="${watchDevice()}" creationDate="${walkEnd}" startDate="${walkStart}" endDate="${walkEnd}"/>`);
    }
  });

  lines.push("</HealthData>", "");
  return lines.join("\n");
}

function addDailyQuantityRecords(lines, metrics) {
  const chunks = [
    { start: "08:00:00", end: "12:00:00", ratio: 0.28 },
    { start: "12:00:00", end: "17:00:00", ratio: 0.34 },
    { start: "17:00:00", end: "21:00:00", ratio: 0.38 },
  ];
  for (const chunk of chunks) {
    const start = `${metrics.date} ${chunk.start} -0700`;
    const end = `${metrics.date} ${chunk.end} -0700`;
    lines.push(quantityRecord("HKQuantityTypeIdentifierActiveEnergyBurned", "Apple Watch", "Cal", metrics.active * chunk.ratio, start, end));
    lines.push(quantityRecord("HKQuantityTypeIdentifierBasalEnergyBurned", "Apple Watch", "Cal", metrics.basal * chunk.ratio, start, end));
    lines.push(quantityRecord("HKQuantityTypeIdentifierDistanceWalkingRunning", chunk.ratio > 0.33 ? "Apple Watch" : "Williams iPhone 16 Pro", "mi", metrics.distance * chunk.ratio, start, end));
    lines.push(quantityRecord("HKQuantityTypeIdentifierStepCount", chunk.ratio > 0.33 ? "Apple Watch" : "Williams iPhone 16 Pro", "count", Math.round(metrics.steps * chunk.ratio), start, end));
  }

  lines.push(quantityRecord("HKQuantityTypeIdentifierFlightsClimbed", "Williams iPhone 16 Pro", "count", metrics.flights, `${metrics.date} 08:00:00 -0700`, metrics.end));
  lines.push(quantityRecord("HKQuantityTypeIdentifierAppleExerciseTime", "Apple Watch", "min", metrics.exerciseMinutes, `${metrics.date} 08:00:00 -0700`, metrics.end));
  lines.push(quantityRecord("HKQuantityTypeIdentifierAppleStandTime", "Apple Watch", "min", metrics.standHours * 60, `${metrics.date} 08:00:00 -0700`, metrics.end));

  if (metrics.includeRecovery) {
    lines.push(quantityRecord("HKQuantityTypeIdentifierRestingHeartRate", "Apple Watch", "count/min", metrics.restingHr, `${metrics.date} 06:30:00 -0700`, `${metrics.date} 06:35:00 -0700`));
    lines.push(quantityRecord("HKQuantityTypeIdentifierHeartRateVariabilitySDNN", "Apple Watch", "ms", metrics.hrv, `${metrics.date} 06:30:00 -0700`, `${metrics.date} 06:35:00 -0700`));
    lines.push(quantityRecord("HKQuantityTypeIdentifierVO2Max", "Apple Watch", "mL/kg/min", metrics.vo2, `${metrics.date} 09:00:00 -0700`, `${metrics.date} 09:05:00 -0700`));
  }
}

function quantityRecord(type, sourceName, unit, value, start, end) {
  const device = sourceName.includes("iPhone") ? phoneDevice() : watchDevice();
  return `  <Record type="${type}" sourceName="${sourceName}" sourceVersion="11.5" device="${device}" unit="${unit}" creationDate="${end}" startDate="${start}" endDate="${end}" value="${round(Number(value), 3)}"/>`;
}

function watchDevice() {
  return "&lt;&lt;HKDevice: 0xFAKEWATCH&gt;, name:Apple Watch, manufacturer:Apple Inc., model:Watch, hardware:Watch, software:11.5&gt;";
}

function phoneDevice() {
  return "&lt;&lt;HKDevice: 0xFAKEPHONE&gt;, name:iPhone, manufacturer:Apple Inc., model:iPhone, hardware:iPhone17,1, software:18.5&gt;";
}

function escapeXml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("\"", "&quot;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

async function writeAppleHealthZip(xml) {
  const appleDir = path.join(inbox, "apple-health");
  const exportDir = path.join(appleDir, "apple_health_export");
  const zipPath = path.join(appleDir, "export.zip");
  await fs.rm(exportDir, { recursive: true, force: true });
  await fs.rm(zipPath, { force: true });
  await fs.mkdir(exportDir, { recursive: true });
  await fs.writeFile(path.join(exportDir, "export.xml"), xml);
  await execFileAsync("zip", ["-qr", "export.zip", "apple_health_export"], { cwd: appleDir });
  await fs.rm(exportDir, { recursive: true, force: true });
}

function repsFor(range, dateIndex, setIndex) {
  const [min, max] = range.split("-").map(Number);
  if (!Number.isFinite(min) || !Number.isFinite(max)) return 8;
  const span = max - min;
  return max - ((dateIndex + setIndex) % (span + 1));
}

function weekday(date) {
  return new Intl.DateTimeFormat("en-US", { weekday: "long", timeZone: "UTC" }).format(new Date(`${date}T12:00:00Z`));
}

function localDate(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function addDays(date, offset) {
  const parsed = new Date(`${date}T12:00:00Z`);
  parsed.setUTCDate(parsed.getUTCDate() + offset);
  return parsed.toISOString().slice(0, 10);
}

function toCsv(headers, rows) {
  return [
    headers.join(","),
    ...rows.map((row) => headers.map((header) => row[header]).join(",")),
    "",
  ].join("\n");
}

function parseArgs(items) {
  const output = {};
  for (let index = 0; index < items.length; index += 1) {
    const item = items[index];
    if (!item.startsWith("--")) continue;
    const key = item.slice(2);
    const next = items[index + 1];
    output[key] = next && !next.startsWith("--") ? next : true;
    if (output[key] === next) index += 1;
  }
  return output;
}

function round(value, decimals) {
  return Number(value.toFixed(decimals));
}

function roundToNearest(value, nearest) {
  return Math.round(value / nearest) * nearest;
}
