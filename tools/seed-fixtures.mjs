import fs from "node:fs/promises";
import path from "node:path";

const root = path.resolve(process.cwd());
const fixtureRoot = path.join(root, "tests", "fixtures");
const inboxRoot = path.join(root, "data", "inbox");

await copy("manual/bodyweight.csv", "manual/bodyweight.csv");
await copy("manual/nutrition.csv", "manual/nutrition.csv");
await copy("manual/workouts.json", "manual/workouts.json");
await copy("manual/plan.yaml", "manual/plan.yaml");
await copy("apple-health/export.xml", "apple-health/export.xml");

console.log("Seeded fake N=1 fixtures into data/inbox.");

async function copy(sourceRel, destRel) {
  const source = path.join(fixtureRoot, sourceRel);
  const dest = path.join(inboxRoot, destRel);
  await fs.mkdir(path.dirname(dest), { recursive: true });
  await fs.copyFile(source, dest);
}
