import { z } from "zod";

export const LOCAL_TIMEZONE = "America/Los_Angeles";

export const localDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
export const isoTimestampSchema = z.string().datetime();

export const sourceFileSchema = z.object({
  source_file_id: z.string(),
  source_type: z.string(),
  path: z.string(),
  sha256: z.string(),
  size_bytes: z.number().int().nonnegative(),
  imported_at: isoTimestampSchema,
  status: z.enum(["succeeded", "failed", "duplicate"]),
  records_imported: z.number().int().nonnegative(),
  error: z.string().optional(),
});

export const importRunSchema = z.object({
  import_run_id: z.string(),
  started_at: isoTimestampSchema,
  finished_at: isoTimestampSchema.optional(),
  status: z.enum(["queued", "running", "succeeded", "failed"]),
  source_files_seen: z.number().int().nonnegative(),
  source_files_imported: z.number().int().nonnegative(),
  source_files_skipped: z.number().int().nonnegative(),
  error: z.string().optional(),
});

export const bodyweightRowSchema = z.object({
  date: localDateSchema,
  weight_lb: z.number().positive(),
  source_file_id: z.string(),
  source_file_hash: z.string(),
  imported_at: isoTimestampSchema,
});

export const nutritionRowSchema = z.object({
  date: localDateSchema,
  calories: z.number().int().nonnegative(),
  protein_g: z.number().nonnegative(),
  source_file_id: z.string(),
  source_file_hash: z.string(),
  imported_at: isoTimestampSchema,
});

export const setSchema = z.object({
  set_index: z.number().int().positive(),
  reps: z.number().positive(),
  load_lb: z.number().nonnegative(),
  rir: z.number().min(0).max(10).optional(),
  is_warmup: z.boolean().optional(),
  completed_at: isoTimestampSchema.optional(),
});

export const exerciseLogSchema = z.object({
  exercise_id: z.string().min(1),
  name: z.string().min(1),
  target_sets: z.number().int().positive().optional(),
  target_reps: z.string().optional(),
  status: z.enum(["completed", "modified", "skipped"]).optional(),
  substituted_from: z.string().optional(),
  equipment_unavailable: z.string().optional(),
  notes: z.string().optional(),
  sets: z.array(setSchema).min(1),
});

export const workoutLogInputSchema = z.object({
  workout_id: z.string().min(1),
  date: localDateSchema,
  plan_day_id: z.string().optional(),
  name: z.string().optional(),
  status: z.enum(["completed", "modified", "skipped"]).optional(),
  started_at: isoTimestampSchema.optional(),
  completed_at: isoTimestampSchema.optional(),
  duration_minutes: z.number().nonnegative().optional(),
  time_budget_minutes: z.number().nonnegative().optional(),
  readiness: z.enum(["green", "yellow", "red"]).optional(),
  pain_score: z.number().int().min(0).max(10).optional(),
  perceived_effort: z.number().min(0).max(10).optional(),
  notes: z.string().optional(),
  exercises: z.array(exerciseLogSchema).min(1),
});

export const workoutRowSchema = z.object({
  workout_id: z.string().min(1),
  date: localDateSchema,
  plan_day_id: z.string().optional(),
  name: z.string().optional(),
  status: z.enum(["completed", "modified", "skipped"]).optional(),
  started_at: isoTimestampSchema.optional(),
  completed_at: isoTimestampSchema.optional(),
  duration_minutes: z.number().nonnegative().optional(),
  time_budget_minutes: z.number().nonnegative().optional(),
  readiness: z.enum(["green", "yellow", "red"]).optional(),
  pain_score: z.number().int().min(0).max(10).optional(),
  perceived_effort: z.number().min(0).max(10).optional(),
  notes: z.string().optional(),
  exercises: z.array(exerciseLogSchema).min(1),
  source_file_id: z.string(),
  source_file_hash: z.string(),
  imported_at: isoTimestampSchema,
});

export const manualWorkoutsExportSchema = z.object({
  schema_version: z.literal("n1.manual_workouts.v1"),
  exported_at: isoTimestampSchema.optional(),
  workouts: z.array(workoutLogInputSchema),
});

export const planSchema = z.object({
  schema_version: z.literal("n1.plan.v1"),
  plan_id: z.string().min(1),
  name: z.string().min(1),
  phase: z.enum(["cut", "maintain", "lean_gain", "recomp"]),
  start_date: localDateSchema,
  timezone: z.string().default(LOCAL_TIMEZONE),
  days: z.array(z.object({
    day_id: z.string().min(1),
    weekday: z.enum(["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]),
    name: z.string().min(1),
    type: z.enum(["training", "rest"]).optional(),
    planned_duration_min: z.number().int().positive().optional(),
    focus: z.string().optional(),
    notes: z.string().optional(),
    exercises: z.array(z.object({
      exercise_id: z.string().min(1),
      name: z.string().min(1),
      target_sets: z.number().int().positive(),
      target_reps: z.string().min(1),
      target_load_lb: z.number().nonnegative().optional(),
      target_rir: z.number().min(0).max(10).optional(),
      rest_seconds: z.number().int().positive().optional(),
      equipment: z.string().optional(),
      category: z.string().optional(),
      priority: z.number().int().positive().optional(),
      notes: z.string().optional(),
    })).default([]),
  })).min(1),
});

export const appleDailyRowSchema = z.object({
  date: localDateSchema,
  active_calories: z.number().nonnegative().default(0),
  basal_calories: z.number().nonnegative().default(0),
  walking_running_distance_mi: z.number().nonnegative().default(0),
  step_count: z.number().int().nonnegative().default(0),
  flights_climbed: z.number().nonnegative().default(0),
  exercise_minutes: z.number().nonnegative().default(0),
  stand_hours: z.number().nonnegative().default(0),
  sleep_hours: z.number().nonnegative().default(0),
  workouts: z.number().int().nonnegative().default(0),
  avg_workout_hr_bpm: z.number().positive().optional(),
  resting_hr_bpm: z.number().positive().optional(),
  hrv_sdnn_ms: z.number().positive().optional(),
  vo2max_ml_kg_min: z.number().positive().optional(),
  apple_body_mass_lb: z.number().positive().optional(),
  source_file_id: z.string(),
  source_file_hash: z.string(),
  imported_at: isoTimestampSchema,
});

export function parseNumber(value, fieldName) {
  const number = Number(value);
  if (!Number.isFinite(number)) throw new Error(`${fieldName} must be a number`);
  return number;
}

export function requireKnownSchema(value, schema, label) {
  const result = schema.safeParse(value);
  if (!result.success) {
    throw new Error(`${label} schema validation failed: ${result.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`).join("; ")}`);
  }
  return result.data;
}
