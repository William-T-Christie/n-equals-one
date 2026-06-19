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
    plan_id: "fake-2026-lifting-cut-v2",
    name: "Fake Lifting Cut V2",
    phase: "cut",
    start_date: start,
    timezone: "America/Los_Angeles",
    days: [
      {
        day_id: "push",
        weekday: "Monday",
        name: "Push",
        type: "training",
        planned_duration_min: 55,
        focus: "Chest, delts, triceps",
        notes: "No running. Keep pressing performance and shoulder volume visible.",
        exercises: [
          planExercise("bench_press", "Bench Press", 3, "6-8", 155, 2, 150, "Barbell", "compound", 1, "Main strength press."),
          planExercise("incline_db_press", "Incline DB Press", 3, "8-10", 75, 2, 120, "Dumbbells", "compound", 2, "Upper chest focus."),
          planExercise("machine_chest_press", "Machine Chest Press", 2, "10-12", 115, 2, 90, "Machine", "compound", 3, "Controlled tempo."),
          planExercise("cable_lateral_raise", "Cable Lateral Raise", 4, "12-18", 17.5, 1, 60, "Cable", "isolation", 4, "Lateral delt priority."),
          planExercise("rope_pressdown", "Rope Pressdown", 3, "10-15", 55, 1, 60, "Cable", "isolation", 5, "Elbows quiet."),
          planExercise("weighted_plank", "Weighted Plank", 2, "30-45", 25, 2, 60, "Plate", "core", 6, "Brace hard."),
        ],
      },
      {
        day_id: "lower",
        weekday: "Tuesday",
        name: "Lower",
        type: "training",
        planned_duration_min: 50,
        focus: "Knee-safe strength",
        notes: "Protect knee. Stop before joint pain changes mechanics.",
        exercises: [
          planExercise("barbell_rdl", "Barbell RDL", 3, "6-8", 205, 2, 150, "Barbell", "hinge", 1, "Hamstrings and glutes."),
          planExercise("leg_press", "Leg Press", 3, "10-12", 270, 2, 120, "Machine", "squat_pattern", 2, "Knee-friendly depth."),
          planExercise("seated_leg_curl", "Seated Leg Curl", 3, "10-15", 95, 1, 75, "Machine", "isolation", 3, "Full squeeze."),
          planExercise("rear_foot_split_squat", "Rear-Foot Split Squat", 2, "8-10", 35, 3, 90, "Dumbbells", "single_leg", 4, "Only if knee feels clean."),
          planExercise("standing_calf_raise", "Standing Calf Raise", 4, "10-15", 125, 1, 60, "Machine", "isolation", 5, "Pause at stretch."),
          planExercise("dead_bug", "Dead Bug", 2, "8-12", 0, 3, 45, "Bodyweight", "core", 6, "Slow reps."),
        ],
      },
      {
        day_id: "rest_wednesday",
        weekday: "Wednesday",
        name: "Rest",
        type: "rest",
        planned_duration_min: 20,
        focus: "Mobility",
        notes: "Optional walk or mobility only. No running assumption.",
        exercises: [],
      },
      {
        day_id: "pull",
        weekday: "Thursday",
        name: "Pull",
        type: "training",
        planned_duration_min: 55,
        focus: "Lats, upper back, biceps",
        notes: "V-taper priority. Pull-ups stay high value.",
        exercises: [
          planExercise("weighted_pullup", "Weighted Pull-Up", 4, "5-8", 15, 2, 150, "Pull-up Bar", "compound", 1, "Add load only when reps hold."),
          planExercise("chest_supported_row", "Chest-Supported Row", 3, "8-12", 90, 2, 120, "Machine", "compound", 2, "No low-back cheating."),
          planExercise("lat_pulldown", "Lat Pulldown", 3, "8-12", 130, 2, 90, "Cable", "compound", 3, "Drive elbows down."),
          planExercise("one_arm_cable_row", "One-Arm Cable Row", 2, "10-12", 55, 2, 75, "Cable", "compound", 4, "Lat stretch."),
          planExercise("rear_delt_fly", "Rear Delt Fly", 3, "12-18", 22.5, 1, 60, "Machine", "isolation", 5, "Upper-back shape."),
          planExercise("db_curl", "DB Curl", 3, "8-12", 30, 1, 60, "Dumbbells", "isolation", 6, "Controlled eccentric."),
        ],
      },
      {
        day_id: "rest_friday",
        weekday: "Friday",
        name: "Rest",
        type: "rest",
        planned_duration_min: 15,
        focus: "Recovery",
        notes: "Workday recovery. Optional easy walk.",
        exercises: [],
      },
      {
        day_id: "upper",
        weekday: "Saturday",
        name: "Upper",
        type: "training",
        planned_duration_min: 65,
        focus: "Upper strength",
        notes: "Longer weekend lift. No long-run assumption.",
        exercises: [
          planExercise("weighted_dip", "Weighted Dip", 4, "6-10", 35, 2, 150, "Dip Station", "compound", 1, "Chest and triceps strength."),
          planExercise("military_press", "Military Press", 3, "5-8", 95, 2, 150, "Barbell", "compound", 2, "Shoulders without grinding."),
          planExercise("incline_barbell_press", "Incline Barbell Press", 3, "6-8", 135, 2, 150, "Barbell", "compound", 3, "Upper chest."),
          planExercise("neutral_grip_pulldown", "Neutral-Grip Pulldown", 3, "8-12", 125, 2, 90, "Cable", "compound", 4, "Lat width."),
          planExercise("db_lateral_raise", "DB Lateral Raise", 4, "12-20", 22.5, 1, 60, "Dumbbells", "isolation", 5, "High-quality volume."),
          planExercise("cable_fly", "Cable Fly", 2, "12-15", 35, 1, 60, "Cable", "isolation", 6, "Chest finish."),
          planExercise("hanging_knee_raise", "Hanging Knee Raise", 3, "8-15", 0, 2, 60, "Pull-up Bar", "core", 7, "Abs without rushing."),
        ],
      },
      {
        day_id: "rest_sunday",
        weekday: "Sunday",
        name: "Rest",
        type: "rest",
        planned_duration_min: 20,
        focus: "Nutrition reset",
        notes: "Review bodyweight, prep food, easy walk if desired.",
        exercises: [],
      },
    ],
  };
}

function planExercise(exercise_id, name, target_sets, target_reps, target_load_lb, target_rir, rest_seconds, equipment, category, priority, notes) {
  return {
    exercise_id,
    name,
    target_sets,
    target_reps,
    target_load_lb,
    target_rir,
    rest_seconds,
    equipment,
    category,
    priority,
    notes,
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
  const progressOverrides = {
    bench_press: 0.48,
    incline_db_press: 0.18,
    cable_lateral_raise: 0.035,
    barbell_rdl: 0.65,
    leg_press: 0.9,
    weighted_pullup: 0.18,
    weighted_dip: 0.2,
    military_press: 0.22,
    incline_barbell_press: 0.34,
  };

  dates.forEach((date, dateIndex) => {
    const day = planByWeekday.get(weekday(date));
    if (!day || !day.exercises.length) return;

    const skip = dateIndex % 41 === 10 || dateIndex % 53 === 17;
    if (skip) return;

    const shortDay = dateIndex % 37 === 8;
    const lowReadiness = dateIndex % 31 === 9 || dateIndex % 47 === 14;
    const kneeCaution = day.day_id === "lower" && dateIndex % 46 === 4;
    const equipmentSwap = dateIndex % 43 === 12 || dateIndex % 59 === 16;
    const timeBudget = shortDay ? 35 : day.planned_duration_min;
    const duration = Math.max(28, timeBudget - (shortDay ? 4 : 0) + Math.round(Math.sin(dateIndex * 0.41) * 5));
    const readiness = lowReadiness ? "yellow" : "green";
    const painScore = kneeCaution ? 3 : lowReadiness ? 2 : dateIndex % 29 === 3 ? 1 : 0;
    const status = shortDay || lowReadiness || kneeCaution || equipmentSwap ? "modified" : "completed";
    const startedAt = new Date(`${date}T18:05:00-07:00`).toISOString();
    const completedAt = isoAfterMinutes(startedAt, duration);
    const exercises = day.exercises
      .filter((exercise) => shouldLogExercise(exercise, { shortDay, lowReadiness }))
      .map((exercise) => buildExerciseLog(exercise, {
        date,
        dateIndex,
        shortDay,
        lowReadiness,
        kneeCaution,
        equipmentSwap,
        progressStep: progressOverrides[exercise.exercise_id] ?? 0.12,
        startedAt,
      }))
      .filter(Boolean);

    if (!exercises.length) return;

    workouts.push({
      workout_id: `fake-${date}-${day.day_id}`,
      date,
      plan_day_id: day.day_id,
      name: day.name,
      status,
      started_at: startedAt,
      completed_at: completedAt,
      duration_minutes: duration,
      time_budget_minutes: timeBudget,
      readiness,
      pain_score: painScore,
      perceived_effort: round(lowReadiness ? 7.6 : 8.2 + Math.sin(dateIndex * 0.17) * 0.5, 1),
      notes: workoutNote({ shortDay, lowReadiness, kneeCaution, equipmentSwap }),
      exercises,
    });
  });

  return workouts;
}

function shouldLogExercise(exercise, context) {
  if (context.shortDay && (exercise.priority ?? 99) > 3) return false;
  if (context.lowReadiness && (exercise.priority ?? 99) > 5) return false;
  return true;
}

function buildExerciseLog(exercise, context) {
  const substitution = substitutionFor(exercise, context);
  const loggedExercise = substitution || exercise;
  const targetSets = exercise.target_sets;
  const workingSetCount = Math.max(2, targetSets - (context.shortDay && (exercise.priority ?? 99) > 2 ? 1 : 0));
  const baseLoad = Number.isFinite(loggedExercise.target_load_lb) ? loggedExercise.target_load_lb : 50;
  const load = Math.max(0, roundToNearest(baseLoad + context.progressStep * context.dateIndex + Math.sin(context.dateIndex * 0.3) * 2.5, loadIncrement(loggedExercise)));
  const warmup = shouldAddWarmup(loggedExercise)
    ? [{
      set_index: 1,
      reps: Math.min(10, repsFor(loggedExercise.target_reps, context.dateIndex, 0) + 2),
      load_lb: Math.max(0, roundToNearest(load * 0.62, loadIncrement(loggedExercise))),
      rir: 5,
      is_warmup: true,
      completed_at: isoAfterMinutes(context.startedAt, 6 + (exercise.priority ?? 1) * 2),
    }]
    : [];

  const sets = Array.from({ length: workingSetCount }, (_, setIndex) => ({
    set_index: warmup.length + setIndex + 1,
    reps: repsFor(loggedExercise.target_reps, context.dateIndex, setIndex),
    load_lb: load,
    rir: loggedRir(exercise, context, setIndex),
    is_warmup: false,
    completed_at: isoAfterMinutes(context.startedAt, 10 + (exercise.priority ?? 1) * 6 + setIndex * 3),
  }));

  return {
    exercise_id: loggedExercise.exercise_id,
    name: loggedExercise.name,
    target_sets: targetSets,
    target_reps: exercise.target_reps,
    status: substitution ? "modified" : "completed",
    substituted_from: substitution ? exercise.exercise_id : undefined,
    equipment_unavailable: substitution ? exercise.equipment : undefined,
    notes: exerciseNote(exercise, context, substitution),
    sets: [...warmup, ...sets],
  };
}

function substitutionFor(exercise, context) {
  if (!context.equipmentSwap) return null;
  const substitutions = {
    cable_lateral_raise: planExercise("db_lateral_raise", "DB Lateral Raise", exercise.target_sets, exercise.target_reps, 22.5, exercise.target_rir, exercise.rest_seconds, "Dumbbells", exercise.category, exercise.priority, exercise.notes),
    lat_pulldown: planExercise("neutral_grip_pulldown", "Neutral-Grip Pulldown", exercise.target_sets, exercise.target_reps, 125, exercise.target_rir, exercise.rest_seconds, "Cable", exercise.category, exercise.priority, exercise.notes),
    one_arm_cable_row: planExercise("chest_supported_db_row", "Chest-Supported DB Row", exercise.target_sets, exercise.target_reps, 65, exercise.target_rir, exercise.rest_seconds, "Dumbbells", exercise.category, exercise.priority, exercise.notes),
    leg_press: planExercise("goblet_box_squat", "Goblet Box Squat", exercise.target_sets, "8-10", 70, 3, exercise.rest_seconds, "Dumbbell", exercise.category, exercise.priority, "Knee-friendly fallback."),
    cable_fly: planExercise("pushup", "Push-Up", exercise.target_sets, "10-15", 0, 2, exercise.rest_seconds, "Bodyweight", exercise.category, exercise.priority, exercise.notes),
  };
  return substitutions[exercise.exercise_id] || null;
}

function shouldAddWarmup(exercise) {
  return ["compound", "hinge", "squat_pattern"].includes(exercise.category) && (exercise.target_load_lb ?? 0) >= 80;
}

function loadIncrement(exercise) {
  if ((exercise.target_load_lb ?? 0) === 0) return 1;
  if (exercise.equipment === "Dumbbells") return 2.5;
  if (exercise.category === "isolation") return 2.5;
  return 5;
}

function loggedRir(exercise, context, setIndex) {
  const target = exercise.target_rir ?? 2;
  const fatigue = setIndex > 1 ? 0.5 : 0;
  const readinessBump = context.lowReadiness ? 1 : 0;
  return Math.max(0, round(target + readinessBump - fatigue, 1));
}

function workoutNote({ shortDay, lowReadiness, kneeCaution, equipmentSwap }) {
  const notes = [];
  if (shortDay) notes.push("Short session. Kept main work.");
  if (lowReadiness) notes.push("Readiness was lower, so accessories stayed conservative.");
  if (kneeCaution) notes.push("Knee felt a little sensitive; range stayed controlled.");
  if (equipmentSwap) notes.push("One station was unavailable, so a substitute was used.");
  return notes.join(" ");
}

function exerciseNote(exercise, context, substitution) {
  if (substitution) return `Substituted for ${exercise.name}.`;
  if (context.kneeCaution && exercise.exercise_id === "rear_foot_split_squat") return "Skipped extra depth; knee stayed quiet.";
  if (context.lowReadiness && (exercise.priority ?? 99) <= 2) return "Held a rep in reserve.";
  return exercise.notes || "";
}

function isoAfterMinutes(isoWithOffset, minutes) {
  return new Date(new Date(isoWithOffset).getTime() + minutes * 60000).toISOString();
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
