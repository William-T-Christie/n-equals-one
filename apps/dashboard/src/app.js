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
    ["weight_lb", "Weight"],
    ["calories", "Cal"],
    ["protein_g", "Protein"],
    ["active_calories", "Active"],
    ["basal_calories", "Basal"],
    ["step_count", "Steps"],
    ["sleep_hours", "Sleep"],
    ["hrv_sdnn_ms", "HRV"],
    ["workouts", "Workouts"],
  ],
  trainingSessions: [
    ["date", "Date"],
    ["name", "Session"],
    ["plan_day_id", "Plan"],
    ["exercise_count", "Exercises"],
    ["set_count", "Sets"],
  ],
  trainingSets: [
    ["date", "Date"],
    ["exercise_name", "Exercise"],
    ["set_index", "Set"],
    ["reps", "Reps"],
    ["load_lb", "Load"],
    ["workout_id", "Workout"],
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
      value: Number.isFinite(latestWeight) ? `${formatNumber(latestWeight, 1)} lb` : "--",
      note: weightDelta === null ? "Need more history" : `${signed(weightDelta, 1)} lb vs prior week`,
    },
    {
      label: "Training",
      value: plan.planned_sessions ? `${plan.logged_sessions}/${plan.planned_sessions}` : `${sessions.length}`,
      note: plan.summary || "Sessions logged",
    },
    {
      label: "Protein",
      value: Number.isFinite(avgProtein) ? `${Math.round(avgProtein)} g` : "--",
      note: "7-day average",
    },
    {
      label: "Calories",
      value: Number.isFinite(avgCalories) ? `${Math.round(avgCalories)}` : "--",
      note: "7-day average",
    },
    {
      label: "Recovery",
      value: Number.isFinite(avgSleep) ? `${formatNumber(avgSleep, 1)} h` : "--",
      note: `Sleep avg${latest.hrv_sdnn_ms ? `, HRV ${latest.hrv_sdnn_ms}` : ""}`,
    },
    {
      label: "Steps",
      value: Number.isFinite(avgSteps) ? formatCompact(avgSteps) : "--",
      note: "7-day average",
    },
    {
      label: "Set volume",
      value: `${sets.length}`,
      note: "Total imported sets",
    },
    {
      label: "Data",
      value: `${daily.length}`,
      note: "Daily rows",
    },
  ];

  document.querySelector("#metric-grid").innerHTML = metrics.map((metric) => `
    <article class="metric-card">
      <span>${escapeHtml(metric.label)}</span>
      <strong>${escapeHtml(metric.value)}</strong>
      <p>${escapeHtml(metric.note)}</p>
    </article>
  `).join("");
}

function renderCharts() {
  const daily = state.snapshot.tables.masterDaily;
  const weightRows = daily.filter((row) => number(row.weight_lb)).slice(-90);
  setText("#bodyweight-range", weightRows.length ? `${weightRows[0].date} to ${last(weightRows).date}` : "-");
  document.querySelector("#bodyweight-chart").innerHTML = lineChart(weightRows, "weight_lb", {
    label: "Weight",
    suffix: "lb",
    stroke: "#111111",
    fill: "#f0ede7",
  });

  const energyRows = daily.slice(-28);
  document.querySelector("#energy-chart").innerHTML = barTrend(energyRows);
}

function renderWeekList() {
  const latestDate = latestDataDate();
  const plan = last(state.snapshot.normalized.plans) || { days: [] };
  const sessions = new Map(state.snapshot.tables.trainingSessions.map((session) => [`${session.date}:${session.plan_day_id}`, session]));
  const weekDates = currentWeekDates(latestDate);
  const html = weekDates.map((date) => {
    const dayName = weekday(date);
    const planDay = plan.days.find((day) => day.weekday === dayName && day.exercises?.length);
    const session = planDay ? sessions.get(`${date}:${planDay.day_id}`) : null;
    let status = "Rest";
    if (planDay && session) status = "Logged";
    else if (planDay && date <= latestDate) status = "Missing";
    else if (planDay) status = "Planned";
    return `
      <div class="list-row ${status.toLowerCase()}">
        <div>
          <strong>${shortWeekday(date)}</strong>
          <span>${escapeHtml(planDay?.name || "Rest")}</span>
        </div>
        <em>${status}</em>
      </div>
    `;
  }).join("");
  document.querySelector("#week-list").innerHTML = html;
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
  document.querySelector("#recent-session-list").innerHTML = recent.length ? recent.map((session) => `
    <div class="list-row">
      <div>
        <strong>${escapeHtml(session.name || "Workout")}</strong>
        <span>${escapeHtml(session.date)}</span>
      </div>
      <em>${session.set_count} sets</em>
    </div>
  `).join("") : emptyState("No sessions logged.");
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
  document.querySelector("#import-runs-list").innerHTML = runs.length ? runs.map((run) => `
    <div class="list-row ${run.status}">
      <div>
        <strong>${escapeHtml(run.status)}</strong>
        <span>${escapeHtml(run.started_at || "")}</span>
      </div>
      <em>${run.source_files_imported}/${run.source_files_seen}</em>
    </div>
  `).join("") : emptyState("No import runs yet.");

  const files = [...(state.snapshot.imports.sourceFiles || [])].slice(-60).reverse();
  document.querySelector("#source-files-table").innerHTML = dataTable(files, [
    ["source_type", "Type"],
    ["status", "Status"],
    ["records_imported", "Rows"],
    ["path", "Path"],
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
        <tr>${columns.map(([, label]) => `<th>${escapeHtml(label)}</th>`).join("")}</tr>
      </thead>
      <tbody>
        ${rows.map((row) => `
          <tr>
            ${columns.map(([key]) => `<td>${escapeHtml(formatCell(row[key], key))}</td>`).join("")}
          </tr>
        `).join("")}
      </tbody>
    </table>
  `;
}

function lineChart(rows, key, options = {}) {
  const values = rows.map((row) => number(row[key])).filter(Number.isFinite);
  if (values.length < 2) return emptyState("Need more data.");
  const min = Math.min(...values);
  const max = Math.max(...values);
  const pad = Math.max((max - min) * 0.16, 1);
  const width = 720;
  const height = 260;
  const points = rows.map((row, index) => {
    const value = number(row[key]);
    const x = (index / Math.max(1, rows.length - 1)) * width;
    const y = height - ((value - min + pad) / (max - min + pad * 2)) * height;
    return [x, y, value, row.date];
  }).filter((point) => Number.isFinite(point[2]));
  const line = points.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  const area = `${line} ${width},${height} 0,${height}`;
  const latest = last(points);
  return `
    <svg viewBox="0 0 ${width} ${height}" role="img" aria-label="${escapeAttr(options.label || key)} chart">
      <polyline points="${area}" fill="${options.fill || "#f5f3ee"}" stroke="none"></polyline>
      <polyline points="${line}" fill="none" stroke="${options.stroke || "#111"}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"></polyline>
      <circle cx="${latest[0].toFixed(1)}" cy="${latest[1].toFixed(1)}" r="5" fill="${options.stroke || "#111"}"></circle>
    </svg>
    <div class="chart-caption">${formatNumber(latest[2], 1)} ${options.suffix || ""} on ${latest[3]}</div>
  `;
}

function barTrend(rows) {
  if (!rows.length) return emptyState("Need more data.");
  const max = Math.max(...rows.map((row) => number(row.calories) || 0), ...rows.map((row) => (number(row.active_calories) || 0) + (number(row.basal_calories) || 0)));
  return `
    <div class="bar-chart">
      ${rows.map((row) => {
        const intake = number(row.calories) || 0;
        const burn = (number(row.active_calories) || 0) + (number(row.basal_calories) || 0);
        return `
          <div class="bar-day" title="${escapeAttr(row.date)}">
            <span class="bar burn" style="height:${Math.max(4, (burn / max) * 100)}%"></span>
            <span class="bar intake" style="height:${Math.max(4, (intake / max) * 100)}%"></span>
          </div>
        `;
      }).join("")}
    </div>
    <div class="legend"><span class="key burn"></span> Burn <span class="key intake"></span> Intake</div>
  `;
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
