import fs from "node:fs/promises";
import path from "node:path";

const root = path.resolve(process.cwd());
const dataRoot = path.join(root, "data");
const dirs = [
  "inbox",
  "inbox/manual",
  "inbox/phone-exports",
  "inbox/apple-health",
  "raw",
  "normalized",
  "processed",
  "logs",
];

for (const dir of dirs) {
  const fullPath = path.join(dataRoot, dir);
  await fs.rm(fullPath, { recursive: true, force: true });
  await fs.mkdir(fullPath, { recursive: true });
  await fs.writeFile(path.join(fullPath, ".gitkeep"), "\n");
}

await fs.mkdir(dataRoot, { recursive: true });
await fs.writeFile(path.join(dataRoot, ".gitkeep"), "\n");

console.log("Cleared ignored local N=1 data folders.");
