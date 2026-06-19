const updateButton = document.querySelector("#update-button");

updateButton.addEventListener("click", async () => {
  updateButton.disabled = true;
  updateButton.textContent = "Updating...";
  try {
    await fetch("/api/update-now", { method: "POST" });
    await load();
  } finally {
    updateButton.disabled = false;
    updateButton.textContent = "Update now";
  }
});

try {
  await load();
} catch (error) {
  renderError(error);
}

async function load() {
  const [review, bodyweight, plan, freshness] = await Promise.all([
    getJson("/api/weekly-review"),
    getJson("/api/widgets/bodyweight-trend"),
    getJson("/api/widgets/plan-vs-actual"),
    getJson("/api/widgets/data-freshness"),
  ]);

  renderReview(review);
  renderBodyweight(bodyweight);
  renderPlan(plan);
  renderFreshness(freshness);
}

async function getJson(path) {
  const response = await fetch(path);
  if (!response.ok) throw new Error(`${path} returned ${response.status}`);
  return response.json();
}

function renderError(error) {
  const review = document.querySelector("#review");
  review.querySelector("h2").textContent = "Could not load dashboard data";
  review.querySelector("p:not(.eyebrow)").textContent = error.message;
  review.querySelector("strong").textContent = "Run npm run update, then refresh.";
}

function renderReview(review) {
  const el = document.querySelector("#review");
  el.querySelector("h2").textContent = review?.question || "Did this week support progress?";
  el.querySelector("p:not(.eyebrow)").textContent = review?.summary || "Run an update to build the first weekly review.";
  el.querySelector("strong").textContent = review?.next_action || "";
}

function renderBodyweight(data) {
  const el = document.querySelector("#bodyweight-widget");
  el.querySelector("strong").textContent = data?.latest_weight_lb ? `${data.latest_weight_lb} lb` : "--";
  el.querySelector("p").textContent = data?.summary || "No bodyweight data yet.";
}

function renderPlan(data) {
  const el = document.querySelector("#plan-widget");
  el.querySelector("strong").textContent = data?.planned_sessions ? `${data.logged_sessions}/${data.planned_sessions}` : "--";
  el.querySelector("p").textContent = data?.summary || "No plan loaded yet.";
}

function renderFreshness(data) {
  const el = document.querySelector("#freshness-widget");
  el.querySelector("strong").textContent = data?.bodyweights_expected_this_week ? `${data.bodyweights_logged_this_week}/${data.bodyweights_expected_this_week}` : "--";
  el.querySelector("p").textContent = data?.summary || "No import status yet.";
}
