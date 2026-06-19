const state = {
  snapshot: null,
  table: {
    name: "masterDaily",
    search: "",
    page: 0,
    pageSize: 24,
  },
  editorExercises: [
    exerciseDraft("Bench Press", 3),
    exerciseDraft("Incline Press", 3),
  ],
};

const tableColumns = {
  masterDaily: [
    ["date", "Date"],
    ["weight_lb", "Weight", "num"],
    ["calories", "Cal", "num"],
    ["protein_g", "Protein", "num"],
    ["active_calories", "Active", "num"],
    ["basal_calories", "Basal", "num"],
    ["step_count", "Steps", "num"],
    ["sleep_hours", "Sleep", "num"],
    ["hrv_sdnn_ms", "HRV", "num"],
    ["workouts", "Workouts", "num"],
  ],
  trainingSessions: [
    ["date", "Date"],
    ["name", "Session"],
    ["plan_day_id", "Plan", "mono"],
    ["exercise_count", "Exercises", "num"],
    ["set_count", "Sets", "num"],
  ],
  trainingSets: [
    ["date", "Date"],
    ["exercise_name", "Exercise"],
    ["set_index", "Set", "num"],
    ["reps", "Reps", "num"],
    ["load_lb", "Load", "num"],
    ["workout_id", "Workout", "mono"],
  ],
};

wireNavigation();
wireControls();
setFormDefaults();
renderExerciseEditor();
await load();

function wireNavigation() {
  document.querySelectorAll(".nav-item").forEach((button) => {
    button.addEventListener("click", () => {
      document.querySelectorAll(".nav-item").forEach((item) => item.classList.remove("active"));
      document.querySelectorAll(".view").forEach((view) => view.classList.remove("active"));
      button.classList.add("active");
      document.querySelector(`#view-${button.dataset.view}`).classList.add("active");
    });
  });
}

function wireControls() {
  document.querySelector("#refresh-button").addEventListener("click", () => load());
  document.querySelector("#update-button").addEventListener("click", () => runAndReload("/api/update-now", "Update complete"));
  document.querySelector("#settings-update").addEventListener("click", () => runAndReload("/api/update-now", "Update complete"));
  document.querySelector("#generate-fake").addEventListener("click", () => runAndReload("/api/data/generate-fake", "Fake data generated"));
  document.querySelector("#clear-data").addEventListener("click", async () => {
    if (!confirm("Clear ignored local inbox, normalized, processed, and log files?")) return;
    await runAndReload("/api/data/clear", "Generated data cleared");
  });

  document.querySelector("#table-select").addEventListener("change", (event) => {
    state.table.name = event.target.value;
    state.table.page = 0;
    renderTable();
  });
  document.querySelector("#table-search").addEventListener("input", (event) => {
    state.table.search = event.target.value.trim().toLowerCase();
    state.table.page = 0;
    renderTable();
  });
  document.querySelector("#page-prev").addEventListener("click", () => {
    state.table.page = Math.max(0, state.table.page - 1);
    renderTable();
  });
  document.querySelector("#page-next").addEventListener("click", () => {
    state.table.page += 1;
    renderTable();
  });

  document.querySelector("#bodyweight-form").addEventListener("submit", (event) => submitSimpleForm(event, "/api/manual/bodyweight", "Weight saved"));
  document.querySelector("#nutrition-form").addEventListener("submit", (event) => submitSimpleForm(event, "/api/manual/nutrition", "Nutrition saved"));
  document.querySelector("#workout-form").addEventListener("submit", submitWorkout);
  document.querySelector("#add-exercise").addEventListener("click", () => {
    state.editorExercises.push(exerciseDraft("", 3));
    renderExerciseEditor();
  });
}

async function load() {
  setBusy(true, "Loading");
  try {
    state.snapshot = await getJson("/api/snapshot");
    render();
    setBusy(false, "Ready");
  } catch (error) {
    setBusy(false, "Error");
    toast(error.message, true);
  }
}

function render() {
  const snapshot = state.snapshot;
  if (!snapshot) return;
  renderReview(snapshot.weeklyReview);
  renderMetrics();
  renderCharts();
  renderWeekList();
  renderRecoveryWidget();
  renderFreshness();
  renderReviewPage();
  renderTable();
  renderImports();
  document.querySelector("#project-root").textContent = snapshot.root;
}

function renderReview(review) {
  setText("#review-question", review?.question || "No weekly review yet");
  setText("#review-summary", review?.summary || "Run an update to build the weekly review.");
  setText("#review-next-action", review?.next_action || "Run update.");
}

function renderMetrics() {
  const daily = state.snapshot.tables.masterDaily;
  const latest = last(daily) || {};
  const previous = daily.at(-8) || {};
  const sessions = state.snapshot.tables.trainingSessions;
  const sets = state.snapshot.tables.trainingSets;
  const last7 = daily.slice(-7);
  const avgCalories = average(last7.map((row) => number(row.calories)));
  const avgProtein = average(last7.map((row) => number(row.protein_g)));
  const avgSteps = average(last7.map((row) => number(row.step_count)));
  const avgSleep = average(last7.map((row) => number(row.sleep_hours)));
  const latestWeight = number(latest.weight_lb);
  const previousWeight = number(previous.weight_lb);
  const weightDelta = Number.isFinite(latestWeight) && Number.isFinite(previousWeight) ? latestWeight - previousWeight : null;
  const plan = state.snapshot.widgets.planActual || {};

  const metrics = [
    {
      label: "Bodyweight",
      num: Number.isFinite(latestWeight) ? formatNumber(latestWeight, 1) : null,
      unit: "lb",
      note: weightDelta === null ? "Need more history" : `${signed(weightDelta, 1)} lb vs prior week`,
    },
    {
      label: "Training",
      num: plan.planned_sessions ? `${plan.logged_sessions}/${plan.planned_sessions}` : `${sessions.length}`,
      unit: "",
      note: plan.summary || "Sessions logged",
    },
    {
      label: "Protein",
      num: Number.isFinite(avgProtein) ? `${Math.round(avgProtein)}` : null,
      unit: "g",
      note: "7-day average",
    },
    {
      label: "Calories",
      num: Number.isFinite(avgCalories) ? `${Math.round(avgCalories)}` : null,
      unit: "kcal",
      note: "7-day average",
    },
    {
      label: "Recovery",
      num: Number.isFinite(avgSleep) ? formatNumber(avgSleep, 1) : null,
      unit: "h",
      note: `Sleep avg${latest.hrv_sdnn_ms ? `, HRV ${latest.hrv_sdnn_ms}` : ""}`,
    },
    {
      label: "Steps",
      num: Number.isFinite(avgSteps) ? formatCompact(avgSteps) : null,
      unit: "",
      note: "7-day average",
    },
    {
      label: "Set volume",
      num: `${sets.length}`,
      unit: "",
      note: "Total imported sets",
    },
    {
      label: "Data",
      num: `${daily.length}`,
      unit: "",
      note: "Daily rows",
    },
  ];

  document.querySelector("#metric-grid").innerHTML = metrics.map((metric) => `
    <article class="metric-card">
      <span>${escapeHtml(metric.label)}</span>
      <strong>${valueUnit(metric.num, metric.unit)}</strong>
      <p>${escapeHtml(metric.note)}</p>
    </article>
  `).join("");
}

function renderCharts() {
  const daily = state.snapshot.tables.masterDaily;
  const weightRows = daily.filter((row) => number(row.weight_lb)).slice(-90);
  setText("#bodyweight-range", weightRows.length ? `${monthDay(weightRows[0].date)} – ${monthDay(last(weightRows).date)}` : "—");
  document.querySelector("#bodyweight-chart").innerHTML = bodyweightChart(weightRows);
  wireBodyweightHover(document.querySelector("#bodyweight-chart"));

  const energyRows = daily.slice(-28);
  document.querySelector("#energy-chart").innerHTML = energyBalanceChart(energyRows);
}

function renderRecoveryWidget() {
  const rows = state.snapshot.tables.masterDaily.slice(-28);
  if (!rows.length) {
    document.querySelector("#recovery-widget").innerHTML = emptyState("Need more data.");
    return;
  }

  const latest = last(rows) || {};
  const sleepAvg = average(rows.slice(-7).map((row) => number(row.sleep_hours)));
  const hrvAvg = average(rows.slice(-7).map((row) => number(row.hrv_sdnn_ms)));
  const rhrAvg = average(rows.slice(-7).map((row) => number(row.resting_hr_bpm)));
  const readiness = recoveryLabel(sleepAvg, hrvAvg, rhrAvg);
  const dotTone = { good: "green", watch: "yellow", low: "red" }[readiness.tone] || "neutral";

  document.querySelector("#recovery-widget").innerHTML = `
    <div class="recovery-score">
      <span>Current read</span>
      <strong><span class="dot ${dotTone}"></span>${escapeHtml(readiness.label)}</strong>
      <p>${escapeHtml(readiness.note)}</p>
    </div>
    ${recoveryRow("Sleep", latest.sleep_hours ? formatNumber(latest.sleep_hours, 1) : null, "h", "7-day avg", sparkline(rows, "sleep_hours", { goodHigh: true }))}
    ${recoveryRow("HRV", latest.hrv_sdnn_ms ? formatNumber(latest.hrv_sdnn_ms, 0) : null, "ms", "Higher is usually better", sparkline(rows, "hrv_sdnn_ms", { goodHigh: true }))}
    ${recoveryRow("Resting HR", latest.resting_hr_bpm ? formatNumber(latest.resting_hr_bpm, 0) : null, "bpm", "Lower is usually better", sparkline(rows, "resting_hr_bpm", { goodHigh: false }))}
  `;
}

function renderWeekList() {
  const latestDate = latestDataDate();
  const plan = last(state.snapshot.normalized.plans) || { days: [] };
  const sessions = new Map(
    state.snapshot.tables.trainingSessions.map((session) => [`${session.date}:${session.plan_day_id}`, session]),
  );
  const weekDates = currentWeekDates(latestDate);

  let trainingDays = 0;
  let trainingLogged = 0;
  let restDays = 0;

  const rows = weekDates.map((date) => {
    const planDay = plan.days.find((day) => day.weekday === weekday(date));
    const isTraining = planDay && planDay.type !== "rest" && (planDay.exercises?.length ?? 0) > 0;

    if (!isTraining) {
      restDays += 1;
      const focus = planDay?.focus || planDay?.name || "Recovery";
      return planRow(shortWeekday(date), `Rest · ${focus}`, "neutral", "Rest", "");
    }

    trainingDays += 1;
    const session = sessions.get(`${date}:${planDay.day_id}`);
    const label = planDay.focus ? `${planDay.name} · ${planDay.focus}` : planDay.name;

    if (session) {
      trainingLogged += 1;
      const modified = session.status === "modified";
      return planRow(shortWeekday(date), label, modified ? "yellow" : "green", modified ? "Modified" : "Completed", sessionMeta(session));
    }
    if (date <= latestDate) {
      return planRow(shortWeekday(date), label, "red", "Missing", "");
    }
    const planned = number(planDay.planned_duration_min);
    return planRow(shortWeekday(date), label, "neutral", "Planned", Number.isFinite(planned) ? `${planned} min planned` : "");
  }).join("");

  const summary = `${trainingLogged} of ${trainingDays} training days logged · ${restDays} rest`;
  document.querySelector("#week-list").innerHTML = `<div class="list-summary">${escapeHtml(summary)}</div>${rows}`;
}

function planRow(day, label, dotTone, statusWord, meta) {
  return `
    <div class="plan-row">
      <div class="plan-day">
        <strong>${escapeHtml(day)}</strong>
        <span>${escapeHtml(label)}</span>
      </div>
      <div class="plan-actual">
        <span class="status"><span class="dot ${dotTone}"></span>${escapeHtml(statusWord)}</span>
        ${meta ? `<em>${escapeHtml(meta)}</em>` : ""}
      </div>
    </div>
  `;
}

function sessionMeta(session) {
  const parts = [];
  const readiness = readinessWord(session.readiness);
  if (readiness) parts.push(readiness);
  const duration = number(session.duration_minutes);
  const budget = number(session.time_budget_minutes);
  if (Number.isFinite(duration)) parts.push(Number.isFinite(budget) ? `${duration}/${budget} min` : `${duration} min`);
  const effort = number(session.perceived_effort);
  if (Number.isFinite(effort)) parts.push(`RPE ${formatNumber(effort, 1)}`);
  const pain = number(session.pain_score);
  if (Number.isFinite(pain) && pain > 0) parts.push(`pain ${formatNumber(pain, 0)}`);
  return parts.join(" · ");
}

function readinessWord(readiness) {
  return { green: "Ready", yellow: "Moderate", red: "Low" }[String(readiness || "").toLowerCase()] || "";
}

function renderFreshness() {
  const freshness = state.snapshot.widgets.dataFreshness || {};
  const imports = state.snapshot.imports.sourceFiles || [];
  const rows = [
    ["Last workout", freshness.last_workout_date || "-"],
    ["Bodyweights this week", `${freshness.bodyweights_logged_this_week ?? 0}/${freshness.bodyweights_expected_this_week ?? 0}`],
    ["Nutrition gaps", `${freshness.nutrition_missing_dates?.length ?? 0}`],
    ["Imported source files", `${imports.filter((file) => file.status === "succeeded").length}`],
  ];
  document.querySelector("#freshness-list").innerHTML = rows.map(([label, value]) => detailRow(label, value)).join("");
}

function renderReviewPage() {
  const review = state.snapshot.weeklyReview || {};
  setText("#review-page-question", review.question || "No weekly review yet");
  setText("#review-page-summary", review.summary || "Run an update to build this.");
  setText("#review-page-next", review.next_action || "Run update.");

  const plan = state.snapshot.widgets.planActual || {};
  const rows = [
    ["Planned", plan.planned_sessions ?? 0],
    ["Logged", plan.logged_sessions ?? 0],
    ["Missed", plan.missed_days?.length ?? 0],
  ];
  document.querySelector("#review-plan-list").innerHTML = rows.map(([label, value]) => detailRow(label, value)).join("");

  const recent = state.snapshot.tables.trainingSessions.slice(-8).reverse();
  document.querySelector("#recent-session-list").innerHTML = recent.length ? recent.map((session) => {
    const modified = session.status === "modified";
    const meta = sessionMeta(session);
    return `
    <div class="plan-row">
      <div class="plan-day">
        <strong>${escapeHtml(session.name || "Workout")}</strong>
        <span>${escapeHtml(monthDay(session.date))} · ${session.set_count} sets</span>
      </div>
      <div class="plan-actual">
        <span class="status"><span class="dot ${modified ? "yellow" : "green"}"></span>${modified ? "Modified" : "Completed"}</span>
        ${meta ? `<em>${escapeHtml(meta)}</em>` : ""}
      </div>
    </div>
  `;
  }).join("") : emptyState("No sessions logged.");
}

function renderTable() {
  const data = state.snapshot?.tables?.[state.table.name] || [];
  const columns = tableColumns[state.table.name];
  const query = state.table.search;
  const filtered = query
    ? data.filter((row) => Object.values(row).some((value) => String(value ?? "").toLowerCase().includes(query)))
    : data;
  const pageCount = Math.max(1, Math.ceil(filtered.length / state.table.pageSize));
  state.table.page = Math.min(state.table.page, pageCount - 1);
  const start = state.table.page * state.table.pageSize;
  const pageRows = filtered.slice(start, start + state.table.pageSize);

  document.querySelector("#table-meta").textContent = `${filtered.length} rows`;
  document.querySelector("#page-status").textContent = `Page ${state.table.page + 1} of ${pageCount}`;
  document.querySelector("#page-prev").disabled = state.table.page === 0;
  document.querySelector("#page-next").disabled = state.table.page >= pageCount - 1;
  document.querySelector("#table-wrap").innerHTML = dataTable(pageRows, columns);
}

function renderImports() {
  const runs = [...(state.snapshot.imports.importRuns || [])].slice(-8).reverse();
  document.querySelector("#import-runs-list").innerHTML = runs.length ? runs.map((run) => {
    const tone = { succeeded: "green", failed: "red", running: "yellow" }[run.status] || "neutral";
    return `
    <div class="list-row">
      <div>
        <strong><span class="dot ${tone}"></span>${escapeHtml(capitalize(run.status))}</strong>
        <span>${escapeHtml(formatTimestamp(run.started_at))}</span>
      </div>
      <em>${run.source_files_imported}/${run.source_files_seen}</em>
    </div>
  `;
  }).join("") : emptyState("No import runs yet.");

  const files = [...(state.snapshot.imports.sourceFiles || [])].slice(-60).reverse();
  document.querySelector("#source-files-table").innerHTML = dataTable(files, [
    ["source_type", "Type"],
    ["status", "Status"],
    ["records_imported", "Rows", "num"],
    ["path", "Path", "mono"],
  ]);
}

function renderExerciseEditor() {
  document.querySelector("#exercise-editor").innerHTML = state.editorExercises.map((exercise, exerciseIndex) => `
    <div class="exercise-draft" data-exercise-index="${exerciseIndex}">
      <div class="exercise-head">
        <input class="exercise-name" value="${escapeAttr(exercise.name)}" placeholder="Exercise name" />
        <button class="icon-button" data-remove-exercise="${exerciseIndex}" type="button">Remove</button>
      </div>
      <div class="set-grid">
        ${exercise.sets.map((set, setIndex) => `
          <div class="set-draft">
            <span>Set ${setIndex + 1}</span>
            <input class="set-reps" type="number" min="1" step="1" value="${escapeAttr(set.reps)}" placeholder="Reps" />
            <input class="set-load" type="number" min="0" step="5" value="${escapeAttr(set.load_lb)}" placeholder="Load" />
            <button class="icon-button" data-remove-set="${exerciseIndex}:${setIndex}" type="button">-</button>
          </div>
        `).join("")}
      </div>
      <button class="button secondary add-set" data-add-set="${exerciseIndex}" type="button">Add set</button>
    </div>
  `).join("");

  document.querySelectorAll(".exercise-name").forEach((input, index) => {
    input.addEventListener("input", () => {
      state.editorExercises[index].name = input.value;
    });
  });
  document.querySelectorAll(".set-reps, .set-load").forEach((input) => {
    input.addEventListener("input", syncExerciseEditor);
  });
  document.querySelectorAll("[data-add-set]").forEach((button) => {
    button.addEventListener("click", () => {
      syncExerciseEditor();
      state.editorExercises[Number(button.dataset.addSet)].sets.push({ reps: 8, load_lb: 0 });
      renderExerciseEditor();
    });
  });
  document.querySelectorAll("[data-remove-set]").forEach((button) => {
    button.addEventListener("click", () => {
      syncExerciseEditor();
      const [exerciseIndex, setIndex] = button.dataset.removeSet.split(":").map(Number);
      state.editorExercises[exerciseIndex].sets.splice(setIndex, 1);
      if (!state.editorExercises[exerciseIndex].sets.length) state.editorExercises[exerciseIndex].sets.push({ reps: 8, load_lb: 0 });
      renderExerciseEditor();
    });
  });
  document.querySelectorAll("[data-remove-exercise]").forEach((button) => {
    button.addEventListener("click", () => {
      syncExerciseEditor();
      state.editorExercises.splice(Number(button.dataset.removeExercise), 1);
      if (!state.editorExercises.length) state.editorExercises.push(exerciseDraft("", 3));
      renderExerciseEditor();
    });
  });
}

function syncExerciseEditor() {
  document.querySelectorAll(".exercise-draft").forEach((container, exerciseIndex) => {
    const name = container.querySelector(".exercise-name").value;
    const sets = [...container.querySelectorAll(".set-draft")].map((row) => ({
      reps: row.querySelector(".set-reps").value,
      load_lb: row.querySelector(".set-load").value,
    }));
    state.editorExercises[exerciseIndex] = { name, sets };
  });
}

async function submitSimpleForm(event, path, message) {
  event.preventDefault();
  const payload = Object.fromEntries(new FormData(event.target).entries());
  await postAndReload(path, payload, message);
}

async function submitWorkout(event) {
  event.preventDefault();
  syncExerciseEditor();
  const form = event.target;
  const payload = Object.fromEntries(new FormData(form).entries());
  payload.exercises = state.editorExercises
    .map((exercise) => ({
      exercise_id: slug(exercise.name),
      name: exercise.name,
      sets: exercise.sets.map((set) => ({ reps: set.reps, load_lb: set.load_lb })),
    }))
    .filter((exercise) => exercise.name.trim());
  await postAndReload("/api/manual/workout", payload, "Workout saved");
}

async function postAndReload(path, payload, message) {
  setBusy(true, "Saving");
  try {
    await postJson(path, payload);
    toast(message);
    await load();
  } catch (error) {
    setBusy(false, "Error");
    toast(error.message, true);
  }
}

async function runAndReload(path, message) {
  setBusy(true, "Running");
  try {
    await postJson(path, {});
    toast(message);
    await load();
  } catch (error) {
    setBusy(false, "Error");
    toast(error.message, true);
  }
}

async function getJson(path) {
  const response = await fetch(path);
  if (!response.ok) throw new Error(`${path} returned ${response.status}`);
  return response.json();
}

async function postJson(path, payload) {
  const response = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || `${path} returned ${response.status}`);
  return body;
}

function dataTable(rows, columns) {
  if (!rows.length) return emptyState("No rows.");
  return `
    <table>
      <thead>
        <tr>${columns.map(([, label, type]) => `<th class="${cellClass(type)}">${escapeHtml(label)}</th>`).join("")}</tr>
      </thead>
      <tbody>
        ${rows.map((row) => `
          <tr>
            ${columns.map(([key, , type]) => `<td class="${cellClass(type)}">${escapeHtml(formatCell(row[key], key))}</td>`).join("")}
          </tr>
        `).join("")}
      </tbody>
    </table>
  `;
}

function cellClass(type) {
  if (type === "num") return "numeric";
  if (type === "mono") return "mono";
  return "";
}

function bodyweightChart(rows) {
  const target = 168;
  const data = rows
    .map((row, index) => ({ index, date: row.date, value: number(row.weight_lb) }))
    .filter((row) => Number.isFinite(row.value));
  if (data.length < 2) return emptyState("Need more data.");

  const avgPoints = movingAveragePoints(data, 7);
  const latest = last(data);
  const avg7 = average(data.slice(-7).map((row) => row.value));
  const previousAvg7 = average(data.slice(-14, -7).map((row) => row.value));
  const trend = Number.isFinite(avg7) && Number.isFinite(previousAvg7) ? avg7 - previousAvg7 : null;
  const values = [
    ...data.map((row) => row.value),
    ...avgPoints.map((row) => row.value),
    target - 0.75,
    target + 0.75,
  ];
  const compact = typeof window !== "undefined" && window.matchMedia("(max-width: 620px)").matches;
  const chart = makeScale({
    width: compact ? 430 : 820,
    height: compact ? 340 : 330,
    margins: compact
      ? { top: 18, right: 14, bottom: 36, left: 40 }
      : { top: 18, right: 18, bottom: 38, left: 54 },
    xMax: data.length - 1,
    values,
  });
  const dailyLine = toPolyline(data.map((row) => [chart.x(row.index), chart.y(row.value)]));
  const avgLine = toPolyline(avgPoints.map((row) => [chart.x(row.index), chart.y(row.value)]));
  const area = `${avgLine} ${chart.x(last(avgPoints).index)},${chart.bottom} ${chart.x(avgPoints[0].index)},${chart.bottom}`;
  const grid = chart.ticks.map((tick) => `
    <g>
      <line class="grid-line" x1="${chart.left}" x2="${chart.right}" y1="${chart.y(tick)}" y2="${chart.y(tick)}"></line>
      <text class="axis-label" x="8" y="${chart.y(tick) + 4}">${formatNumber(tick, 0)}</text>
    </g>
  `).join("");
  const targetTop = chart.y(target + 0.75);
  const targetBottom = chart.y(target - 0.75);
  const xLabels = [data[0], data[Math.floor(data.length / 2)], latest].map((row) => `
    <text class="axis-label" x="${chart.x(row.index)}" y="${chart.height - 8}" text-anchor="middle">${monthDay(row.date)}</text>
  `).join("");
  const avgByIndex = new Map(avgPoints.map((row) => [row.index, row.value]));
  const dots = data
    .filter((row, index) => index % 7 === 0 || row === latest)
    .map((row) => `<circle class="daily-dot" cx="${chart.x(row.index)}" cy="${chart.y(row.value)}" r="${row === latest ? 4 : 2}"></circle>`)
    .join("");
  const hoverPoints = data.map((row) => ({
    px: Number(chart.x(row.index).toFixed(1)),
    py: Number(chart.y(row.value).toFixed(1)),
    date: row.date,
    v: Number(row.value.toFixed(1)),
    avg: avgByIndex.has(row.index) ? Number(avgByIndex.get(row.index).toFixed(1)) : null,
  }));

  return `
    <div class="chart-composite weight-composite">
      <div class="chart-canvas" data-vw="${chart.width}" data-vh="${chart.height}" data-points='${escapeAttr(JSON.stringify(hoverPoints))}'>
        <svg viewBox="0 0 ${chart.width} ${chart.height}" role="img" aria-label="Bodyweight trend chart">
          ${grid}
          <rect class="target-band" x="${chart.left}" y="${targetTop}" width="${chart.plotWidth}" height="${targetBottom - targetTop}"></rect>
          <line class="target-line" x1="${chart.left}" x2="${chart.right}" y1="${chart.y(target)}" y2="${chart.y(target)}"></line>
          <text class="target-label" x="${chart.right - 4}" y="${chart.y(target) - 8}" text-anchor="end">Target ${target}</text>
          <polyline class="avg-area" points="${area}"></polyline>
          <polyline class="daily-line" points="${dailyLine}"></polyline>
          <polyline class="avg-line" points="${avgLine}"></polyline>
          ${dots}
          <line class="hover-guide" x1="0" x2="0" y1="${chart.top}" y2="${chart.bottom}" style="display:none"></line>
          <circle class="hover-dot" r="4" cx="0" cy="0" style="display:none"></circle>
          ${xLabels}
        </svg>
        <div class="chart-tooltip" hidden></div>
      </div>
      <div class="chart-stat-stack">
        ${chartStat("Latest", valueUnit(formatNumber(latest.value, 1), "lb"), monthDay(latest.date))}
        ${chartStat("7-day avg", Number.isFinite(avg7) ? valueUnit(formatNumber(avg7, 1), "lb") : valueUnit(null), trendCopy(trend))}
        ${chartStat("To target", valueUnit(signed(latest.value - target, 1), "lb"), `from ${target} lb`)}
        ${chartStat("Pace", `<span class="num">${escapeHtml(trendRateCopy(trend))}</span>`, `${data.length} weigh-ins`)}
      </div>
    </div>
  `;
}

function energyBalanceChart(rows) {
  const data = rows.map((row, index) => {
    const intake = number(row.calories);
    const active = number(row.active_calories);
    const basal = number(row.basal_calories);
    const burn = Number.isFinite(active) && Number.isFinite(basal) ? active + basal : NaN;
    return {
      index,
      date: row.date,
      intake,
      burn,
      delta: Number.isFinite(intake) && Number.isFinite(burn) ? intake - burn : NaN,
    };
  }).filter((row) => Number.isFinite(row.intake) && Number.isFinite(row.burn));
  if (!data.length) return emptyState("Need more data.");

  const avgIntake = average(data.map((row) => row.intake).filter(Boolean));
  const avgBurn = average(data.map((row) => row.burn).filter(Boolean));
  const avgDelta = average(data.map((row) => row.delta));
  const width = 420;
  const height = 238;
  const top = 26;
  const bottom = 198;
  const left = 26;
  const right = 410;
  const plotWidth = right - left;
  const step = plotWidth / data.length;
  const barWidth = Math.max(5, step * 0.62);
  const maxAbsDelta = Math.max(250, ...data.map((row) => Math.abs(row.delta || 0)));
  const baseline = top + (bottom - top) / 2;
  const yDelta = (value) => baseline - (value / maxAbsDelta) * ((bottom - top) / 2);

  const bars = data.map((row, index) => {
    const x = left + index * step + (step - barWidth) / 2;
    const delta = Number.isFinite(row.delta) ? row.delta : 0;
    const y = yDelta(delta);
    const tone = delta > 0 ? "surplus" : "deficit";
    const topY = Math.min(y, baseline);
    const heightValue = Math.max(3, Math.abs(y - baseline));
    return `
      <g>
        <rect class="energy-net ${tone}" x="${x}" y="${topY}" width="${barWidth}" height="${heightValue}" rx="4"></rect>
      </g>
    `;
  }).join("");

  const labels = [
    { value: maxAbsDelta, label: `+${formatCompact(maxAbsDelta)}` },
    { value: 0, label: "0" },
    { value: -maxAbsDelta, label: `-${formatCompact(maxAbsDelta)}` },
  ].map((tick) => `
    <line class="${tick.value === 0 ? "zero-line" : "grid-line"}" x1="${left}" x2="${right}" y1="${yDelta(tick.value)}" y2="${yDelta(tick.value)}"></line>
    <text class="axis-label" x="0" y="${yDelta(tick.value) + 4}">${tick.label}</text>
  `).join("");
  const deltaText = Number.isFinite(avgDelta)
    ? `${avgDelta <= 0 ? "Avg deficit" : "Avg surplus"} ${formatNumber(Math.abs(avgDelta), 0)}`
    : "Need more nutrition";

  return `
    <div class="energy-widget">
      <div class="energy-headline">
        <span>Balance</span>
        <strong>${escapeHtml(deltaText)}</strong>
        <em>per logged day</em>
      </div>
      <svg class="energy-svg" viewBox="0 0 ${width} ${height}" role="img" aria-label="Energy balance chart">
        ${labels}
        ${bars}
        <text class="axis-label" x="${left}" y="${height - 8}">${monthDay(data[0].date)}</text>
        <text class="axis-label" x="${right}" y="${height - 8}" text-anchor="end">${monthDay(last(data).date)}</text>
      </svg>
      <div class="energy-stat-row">
        ${miniStat("Intake", Number.isFinite(avgIntake) ? valueUnit(formatNumber(avgIntake, 0), "") : valueUnit(null))}
        ${miniStat("Burn", Number.isFinite(avgBurn) ? valueUnit(formatNumber(avgBurn, 0), "") : valueUnit(null))}
        ${miniStat("Days", valueUnit(String(data.length), ""))}
      </div>
      <p class="energy-caption">Intake minus burn per logged day. Below the line is a deficit, above is a surplus.</p>
    </div>
  `;
}

function chartStat(label, valueHtml, note) {
  return `
    <div class="chart-stat">
      <span>${escapeHtml(label)}</span>
      <strong>${valueHtml}</strong>
      <em>${escapeHtml(note || "")}</em>
    </div>
  `;
}

function miniStat(label, valueHtml) {
  return `
    <div class="mini-stat">
      <span>${escapeHtml(label)}</span>
      <strong>${valueHtml}</strong>
    </div>
  `;
}

function recoveryRow(label, num, unit, note, chart) {
  return `
    <div class="recovery-row">
      <div>
        <span>${escapeHtml(label)}</span>
        <strong>${valueUnit(num, unit)}</strong>
        <em>${escapeHtml(note)}</em>
      </div>
      ${chart}
    </div>
  `;
}

function sparkline(rows, key, options = {}) {
  const data = rows
    .map((row, index) => ({ index, value: number(row[key]) }))
    .filter((row) => Number.isFinite(row.value));
  if (data.length < 2) return `<div class="spark-empty"></div>`;
  const values = data.map((row) => row.value);
  const chart = makeScale({
    width: 156,
    height: 48,
    margins: { top: 6, right: 4, bottom: 6, left: 4 },
    xMax: data.length - 1,
    values,
    tickCount: 2,
  });
  const line = toPolyline(data.map((row) => [chart.x(row.index), chart.y(row.value)]));
  const latest = last(data);
  const first = data[0];
  const good = options.goodHigh ? latest.value >= first.value : latest.value <= first.value;
  return `
    <svg class="sparkline ${good ? "good" : "watch"}" viewBox="0 0 ${chart.width} ${chart.height}" aria-hidden="true">
      <polyline points="${line}" fill="none"></polyline>
      <circle cx="${chart.x(latest.index)}" cy="${chart.y(latest.value)}" r="3"></circle>
    </svg>
  `;
}

function recoveryLabel(sleepAvg, hrvAvg, rhrAvg) {
  if ((Number.isFinite(sleepAvg) && sleepAvg < 6) || (Number.isFinite(hrvAvg) && hrvAvg < 40) || (Number.isFinite(rhrAvg) && rhrAvg > 66)) {
    return { label: "Low", note: "Keep training conservative.", tone: "low" };
  }
  if ((Number.isFinite(sleepAvg) && sleepAvg >= 7) && (Number.isFinite(hrvAvg) && hrvAvg >= 50) && (!Number.isFinite(rhrAvg) || rhrAvg <= 64)) {
    return { label: "Good", note: "Recovery inputs look supportive.", tone: "good" };
  }
  return { label: "Watch", note: "Fine, but not a green light.", tone: "watch" };
}

function movingAveragePoints(data, windowSize) {
  return data.map((row, index) => {
    const slice = data.slice(Math.max(0, index - windowSize + 1), index + 1);
    return {
      index: row.index,
      date: row.date,
      value: average(slice.map((item) => item.value)),
    };
  }).filter((row) => Number.isFinite(row.value));
}

function makeScale({ width, height, margins, xMax, values, tickCount = 5 }) {
  const rawMin = Math.min(...values);
  const rawMax = Math.max(...values);
  const pad = Math.max((rawMax - rawMin) * 0.14, 1);
  const min = rawMin - pad;
  const max = rawMax + pad;
  const left = margins.left;
  const right = width - margins.right;
  const top = margins.top;
  const bottom = height - margins.bottom;
  const plotWidth = right - left;
  const plotHeight = bottom - top;
  return {
    width,
    height,
    left,
    right,
    top,
    bottom,
    plotWidth,
    plotHeight,
    ticks: ticks(min, max, tickCount),
    x: (index) => left + (index / Math.max(1, xMax)) * plotWidth,
    y: (value) => bottom - ((value - min) / Math.max(1, max - min)) * plotHeight,
  };
}

function ticks(min, max, count) {
  const step = (max - min) / Math.max(1, count - 1);
  return Array.from({ length: count }, (_, index) => min + step * index);
}

function toPolyline(points) {
  return points.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
}

function trendCopy(value) {
  if (!Number.isFinite(value)) return "Need more data";
  if (value < -0.25) return `${signed(value, 2)} lb vs prior`;
  if (value > 0.25) return `${signed(value, 2)} lb vs prior`;
  return "Stable vs prior";
}

function trendRateCopy(value) {
  if (!Number.isFinite(value)) return "--";
  if (Math.abs(value) < 0.05) return "flat";
  return `${signed(value, 2)} lb/wk`;
}

function detailRow(label, value) {
  return `
    <div class="list-row">
      <div><strong>${escapeHtml(label)}</strong></div>
      <em>${escapeHtml(String(value))}</em>
    </div>
  `;
}

function emptyState(text) {
  return `<div class="empty">${escapeHtml(text)}</div>`;
}

function valueUnit(num, unit) {
  if (num === null || num === undefined || num === "" || num === "NaN") {
    return `<span class="num dash">—</span>`;
  }
  const unitHtml = unit ? `<span class="unit">${escapeHtml(unit)}</span>` : "";
  return `<span class="num">${escapeHtml(String(num))}</span>${unitHtml}`;
}

function capitalize(value) {
  const text = String(value || "");
  return text ? text[0].toUpperCase() + text.slice(1) : text;
}

function formatTimestamp(value) {
  const text = String(value || "");
  if (!text) return "";
  return text.replace("T", " ").slice(0, 16);
}

function wireBodyweightHover(container) {
  if (!container) return;
  const canvas = container.querySelector(".chart-canvas");
  const svg = container.querySelector("svg");
  const tooltip = container.querySelector(".chart-tooltip");
  const guide = container.querySelector(".hover-guide");
  const dot = container.querySelector(".hover-dot");
  if (!canvas || !svg || !tooltip || !guide || !dot) return;

  let points = [];
  try {
    points = JSON.parse(canvas.dataset.points || "[]");
  } catch {
    points = [];
  }
  if (!points.length) return;

  const vw = Number(canvas.dataset.vw) || 1;
  const vh = Number(canvas.dataset.vh) || 1;

  const show = (point) => {
    guide.setAttribute("x1", point.px);
    guide.setAttribute("x2", point.px);
    guide.style.display = "";
    dot.setAttribute("cx", point.px);
    dot.setAttribute("cy", point.py);
    dot.style.display = "";

    const svgRect = svg.getBoundingClientRect();
    const canvasRect = canvas.getBoundingClientRect();
    const leftPx = (point.px / vw) * svgRect.width + (svgRect.left - canvasRect.left);
    const topPx = (point.py / vh) * svgRect.height + (svgRect.top - canvasRect.top);
    tooltip.style.left = `${leftPx}px`;
    tooltip.style.top = `${topPx}px`;
    tooltip.innerHTML = `
      <div class="tt-date">${escapeHtml(monthDay(point.date))}</div>
      <div class="tt-value">${valueUnit(formatNumber(point.v, 1), "lb")}</div>
      ${point.avg !== null && point.avg !== undefined ? `<div class="tt-sub">7-day avg ${escapeHtml(formatNumber(point.avg, 1))} lb</div>` : ""}
    `;
    tooltip.hidden = false;
  };

  const hide = () => {
    tooltip.hidden = true;
    guide.style.display = "none";
    dot.style.display = "none";
  };

  const handle = (event) => {
    const svgRect = svg.getBoundingClientRect();
    if (!svgRect.width) return;
    const x = ((event.clientX - svgRect.left) / svgRect.width) * vw;
    let nearest = points[0];
    let best = Infinity;
    for (const point of points) {
      const distance = Math.abs(point.px - x);
      if (distance < best) {
        best = distance;
        nearest = point;
      }
    }
    show(nearest);
  };

  svg.addEventListener("pointermove", handle);
  svg.addEventListener("pointerdown", handle);
  svg.addEventListener("pointerleave", hide);
}

function setFormDefaults() {
  const today = localDate(new Date());
  document.querySelectorAll('input[type="date"]').forEach((input) => {
    input.value = today;
  });
}

function setBusy(isBusy, label) {
  document.querySelector("#sync-status").textContent = label;
  document.querySelectorAll(".button").forEach((button) => {
    if (button.id === "clear-data") return;
    button.disabled = isBusy;
  });
}

function toast(message, isError = false) {
  const el = document.querySelector("#toast");
  el.textContent = message;
  el.classList.toggle("error", isError);
  el.classList.add("visible");
  window.clearTimeout(toast.timer);
  toast.timer = window.setTimeout(() => el.classList.remove("visible"), 2600);
}

function latestDataDate() {
  const dates = [
    ...state.snapshot.tables.masterDaily.map((row) => row.date),
    ...state.snapshot.tables.trainingSessions.map((row) => row.date),
  ].filter(Boolean).sort();
  return last(dates) || localDate(new Date());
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

function weekday(date) {
  return new Intl.DateTimeFormat("en-US", { weekday: "long", timeZone: "UTC" }).format(new Date(`${date}T12:00:00Z`));
}

function shortWeekday(date) {
  return new Intl.DateTimeFormat("en-US", { weekday: "short", timeZone: "UTC" }).format(new Date(`${date}T12:00:00Z`));
}

function monthDay(date) {
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" }).format(new Date(`${date}T12:00:00Z`));
}

function formatCell(value, key) {
  if (value === undefined || value === null || value === "") return "";
  if (key.includes("calories") || key === "calories" || key === "step_count") return Math.round(Number(value)).toLocaleString();
  if (typeof value === "number") return Number.isInteger(value) ? value.toLocaleString() : formatNumber(value, 1);
  return String(value);
}

function formatNumber(value, decimals = 0) {
  return Number(value).toLocaleString(undefined, {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

function formatCompact(value) {
  return Intl.NumberFormat(undefined, { notation: "compact", maximumFractionDigits: 1 }).format(value);
}

function average(values) {
  const nums = values.filter(Number.isFinite);
  if (!nums.length) return NaN;
  return nums.reduce((sum, value) => sum + value, 0) / nums.length;
}

function number(value) {
  if (value === "" || value === null || value === undefined) return NaN;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : NaN;
}

function signed(value, decimals = 0) {
  const rounded = formatNumber(Math.abs(value), decimals);
  return `${value >= 0 ? "+" : "-"}${rounded}`;
}

function last(values) {
  return values.at(-1);
}

function localDate(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function exerciseDraft(name, count) {
  return {
    name,
    sets: Array.from({ length: count }, () => ({ reps: 8, load_lb: 0 })),
  };
}

function slug(value) {
  return String(value || "").toLowerCase().replaceAll(/[^a-z0-9]+/g, "_").replaceAll(/^_+|_+$/g, "");
}

function setText(selector, value) {
  document.querySelector(selector).textContent = value;
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll("\"", "&quot;");
}

function escapeAttr(value) {
  return escapeHtml(value).replaceAll("'", "&#39;");
}
