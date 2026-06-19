import { objectsToCsv } from "../../exporter/src/csv.mjs";

const weekdays = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export function buildProcessed(state) {
  const latestDate = findLatestDate(state);
  const weekDates = latestDate ? currentWeekDates(latestDate) : [];
  const visibleWeekDates = latestDate ? weekDates.filter((date) => date <= latestDate) : [];
  const masterDaily = buildMasterDaily(state, visibleWeekDates);
  const trainingSessions = buildTrainingSessions(state.workouts);
  const trainingSets = buildTrainingSets(state.workouts);
  const planActual = buildPlanActual(state.plans, state.workouts, visibleWeekDates);
  const bodyweightTrend = buildBodyweightTrend(state.bodyweights);
  const dataFreshness = buildDataFreshness(state, visibleWeekDates);
  const weeklyReview = buildWeeklyReview({ bodyweightTrend, planActual, dataFreshness });

  return {
    masterDaily,
    trainingSessions,
    trainingSets,
    widgets: {
      bodyweightTrend,
      planActual,
      dataFreshness,
    },
    weeklyReview,
    csv: {
      masterDaily: objectsToCsv(masterDaily, [
        "date",
        "weight_lb",
        "calories",
        "protein_g",
        "active_calories",
        "basal_calories",
        "walking_running_distance_mi",
        "step_count",
        "flights_climbed",
        "exercise_minutes",
        "stand_hours",
        "sleep_hours",
        "workouts",
        "avg_workout_hr_bpm",
        "resting_hr_bpm",
        "hrv_sdnn_ms",
        "vo2max_ml_kg_min",
        "apple_body_mass_lb",
      ]),
      trainingSessions: objectsToCsv(trainingSessions, [
        "workout_id",
        "date",
        "plan_day_id",
        "name",
        "status",
        "duration_minutes",
        "time_budget_minutes",
        "readiness",
        "pain_score",
        "perceived_effort",
        "exercise_count",
        "set_count",
      ]),
      trainingSets: objectsToCsv(trainingSets, [
        "workout_id",
        "date",
        "exercise_id",
        "exercise_name",
        "set_index",
        "reps",
        "load_lb",
        "rir",
        "is_warmup",
      ]),
    },
  };
}

function buildMasterDaily(state, weekDates) {
  const dates = new Set([
    ...state.bodyweights.map((row) => row.date),
    ...state.nutrition.map((row) => row.date),
    ...state.appleDaily.map((row) => row.date),
    ...weekDates,
  ]);

  return [...dates].sort().map((date) => {
    const bodyweight = latestByDate(state.bodyweights, date);
    const nutrition = latestByDate(state.nutrition, date);
    const apple = latestByDate(state.appleDaily, date);
    return {
      date,
      weight_lb: bodyweight?.weight_lb ?? "",
      calories: nutrition?.calories ?? "",
      protein_g: nutrition?.protein_g ?? "",
      active_calories: apple?.active_calories ?? "",
      basal_calories: apple?.basal_calories ?? "",
      walking_running_distance_mi: apple?.walking_running_distance_mi ?? "",
      step_count: apple?.step_count ?? "",
      flights_climbed: apple?.flights_climbed ?? "",
      exercise_minutes: apple?.exercise_minutes ?? "",
      stand_hours: apple?.stand_hours ?? "",
      sleep_hours: apple?.sleep_hours ?? "",
      workouts: apple?.workouts ?? "",
      avg_workout_hr_bpm: apple?.avg_workout_hr_bpm ?? "",
      resting_hr_bpm: apple?.resting_hr_bpm ?? "",
      hrv_sdnn_ms: apple?.hrv_sdnn_ms ?? "",
      vo2max_ml_kg_min: apple?.vo2max_ml_kg_min ?? "",
      apple_body_mass_lb: apple?.apple_body_mass_lb ?? "",
    };
  });
}

function buildTrainingSessions(workouts) {
  return workouts.map((workout) => ({
    workout_id: workout.workout_id,
    date: workout.date,
    plan_day_id: workout.plan_day_id ?? "",
    name: workout.name ?? "",
    status: workout.status ?? "",
    duration_minutes: workout.duration_minutes ?? "",
    time_budget_minutes: workout.time_budget_minutes ?? "",
    readiness: workout.readiness ?? "",
    pain_score: workout.pain_score ?? "",
    perceived_effort: workout.perceived_effort ?? "",
    exercise_count: workout.exercises.length,
    set_count: workout.exercises.reduce((sum, exercise) => sum + exercise.sets.length, 0),
  })).sort((a, b) => a.date.localeCompare(b.date));
}

function buildTrainingSets(workouts) {
  return workouts.flatMap((workout) => workout.exercises.flatMap((exercise) => exercise.sets.map((set) => ({
    workout_id: workout.workout_id,
    date: workout.date,
    exercise_id: exercise.exercise_id,
    exercise_name: exercise.name,
    set_index: set.set_index,
    reps: set.reps,
    load_lb: set.load_lb,
    rir: set.rir ?? "",
    is_warmup: set.is_warmup ?? "",
  })))).sort((a, b) => `${a.date}:${a.workout_id}:${a.exercise_id}:${a.set_index}`.localeCompare(`${b.date}:${b.workout_id}:${b.exercise_id}:${b.set_index}`));
}

function buildPlanActual(plans, workouts, weekDates) {
  const plan = plans.at(-1);
  if (!plan || !weekDates.length) {
    return {
      title: "Plan vs actual",
      planned_sessions: 0,
      logged_sessions: 0,
      completed_days: [],
      missed_days: [],
      summary: "No current plan loaded yet.",
    };
  }

  const planDays = plan.days.filter((day) => day.exercises.length);
  const workoutsByPlanDay = new Map(workouts.map((workout) => [`${workout.date}:${workout.plan_day_id ?? ""}`, workout]));
  const completedDays = [];
  const missedDays = [];

  for (const date of weekDates) {
    const weekday = weekdays[new Date(`${date}T12:00:00`).getDay()];
    const day = planDays.find((item) => item.weekday === weekday);
    if (!day) continue;
    const workout = workoutsByPlanDay.get(`${date}:${day.day_id}`);
    if (workout) completedDays.push({ date, day_id: day.day_id, name: day.name });
    else missedDays.push({ date, day_id: day.day_id, name: day.name });
  }

  const planned = completedDays.length + missedDays.length;
  return {
    title: "Plan vs actual",
    planned_sessions: planned,
    logged_sessions: completedDays.length,
    completed_days: completedDays,
    missed_days: missedDays,
    summary: planned ? `${completedDays.length} of ${planned} planned sessions logged this week.` : "No planned sessions this week.",
  };
}

function buildBodyweightTrend(bodyweights) {
  const sorted = [...bodyweights].sort((a, b) => a.date.localeCompare(b.date));
  const lastSeven = sorted.slice(-7);
  const previousSeven = sorted.slice(-14, -7);
  const latest = sorted.at(-1);
  const average7 = average(lastSeven.map((row) => row.weight_lb));
  const previousAverage7 = average(previousSeven.map((row) => row.weight_lb));
  const weeklyChange = average7 !== null && previousAverage7 !== null ? round(average7 - previousAverage7, 2) : null;

  return {
    title: "Bodyweight trend",
    latest_date: latest?.date ?? null,
    latest_weight_lb: latest?.weight_lb ?? null,
    average_7_day_lb: average7,
    weekly_change_lb: weeklyChange,
    points: sorted.map((row) => ({ date: row.date, weight_lb: row.weight_lb })),
    summary: latest ? bodyweightSummary(weeklyChange, average7) : "No bodyweight data loaded yet.",
  };
}

function buildDataFreshness(state, weekDates) {
  const latestWorkout = [...state.workouts].sort((a, b) => a.date.localeCompare(b.date)).at(-1);
  const bodyweightDates = new Set(state.bodyweights.map((row) => row.date));
  const nutritionByDate = new Map(state.nutrition.map((row) => [row.date, row]));
  const bodyweightsLogged = weekDates.filter((date) => bodyweightDates.has(date)).length;
  const nutritionMissing = weekDates.filter((date) => {
    const row = nutritionByDate.get(date);
    return !row || !row.calories || !row.protein_g;
  });

  return {
    title: "Data freshness",
    last_workout_date: latestWorkout?.date ?? null,
    bodyweights_logged_this_week: bodyweightsLogged,
    bodyweights_expected_this_week: weekDates.length,
    nutrition_missing_dates: nutritionMissing,
    source_files_imported: state.sourceFiles.filter((file) => file.status === "succeeded").length,
    summary: `${bodyweightsLogged}/${weekDates.length || 0} bodyweights logged this week; ${nutritionMissing.length} nutrition days missing.`,
  };
}

function buildWeeklyReview({ bodyweightTrend, planActual, dataFreshness }) {
  const lines = [
    planActual.summary,
    bodyweightTrend.summary,
    dataFreshness.summary,
  ];

  let nextAction = "Keep collecting data. No progression call yet.";
  if (planActual.planned_sessions && planActual.logged_sessions === planActual.planned_sessions && dataFreshness.nutrition_missing_dates.length <= 1) {
    nextAction = "Inputs are mostly complete. Review exercise progression after another comparable session.";
  }

  return {
    title: "Weekly signal",
    question: "Did this week support progress?",
    summary: lines.join(" "),
    sections: {
      plan: planActual.summary,
      bodyweight: bodyweightTrend.summary,
      data: dataFreshness.summary,
    },
    next_action: nextAction,
  };
}

function findLatestDate(state) {
  const dates = [
    ...state.bodyweights.map((row) => row.date),
    ...state.nutrition.map((row) => row.date),
    ...state.workouts.map((row) => row.date),
    ...state.appleDaily.map((row) => row.date),
  ].sort();
  return dates.at(-1) ?? null;
}

function currentWeekDates(date) {
  const cursor = new Date(`${date}T12:00:00`);
  const day = cursor.getDay();
  const mondayOffset = day === 0 ? -6 : 1 - day;
  cursor.setDate(cursor.getDate() + mondayOffset);
  return Array.from({ length: 7 }, (_, index) => {
    const item = new Date(cursor);
    item.setDate(cursor.getDate() + index);
    return item.toISOString().slice(0, 10);
  });
}

function latestByDate(rows, date) {
  return rows.filter((row) => row.date === date).at(-1);
}

function average(values) {
  const numbers = values.filter((value) => Number.isFinite(value));
  if (!numbers.length) return null;
  return round(numbers.reduce((sum, value) => sum + value, 0) / numbers.length, 2);
}

function bodyweightSummary(weeklyChange, average7) {
  if (weeklyChange === null) return `7-day average is ${average7} lb. Need more history for trend.`;
  if (weeklyChange < -1.25) return `7-day average is down ${Math.abs(weeklyChange)} lb vs prior week. Watch recovery and performance.`;
  if (weeklyChange < -0.25) return `7-day average is down ${Math.abs(weeklyChange)} lb vs prior week.`;
  if (weeklyChange > 0.25) return `7-day average is up ${weeklyChange} lb vs prior week.`;
  return "7-day average is roughly stable vs prior week.";
}

function round(value, decimals) {
  return Number(value.toFixed(decimals));
}
