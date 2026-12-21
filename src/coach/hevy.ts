// Hevy, the strength log: the coach reads the person's own workouts (exercises, sets, loads) from Hevy's public API
// with their own API key (Hevy Pro: Settings › Developer). Health Connect only carries Hevy's session (start, end, a
// name), so Pulse knows the heart rate and strain of a gym session but not what was lifted; this module fills that gap.
// The phone calls api.hevyapp.com directly, like the coach's model provider: no Pulse server. The digest is pure
// (hevy.test.ts); the fetch is passed in, so tests never load expo/fetch.
import { addDays, localDay } from "@/lib/time";
import type { Fetch } from "./providers";

export const HEVY_API = "https://api.hevyapp.com/v1";
/** Hevy's largest page. */
const PAGE_SIZE = 10;
/** Pages read per request: the window asked for plus enough history to find each exercise's previous session. */
const MAX_PAGES = 4;

// ── Hevy's shapes (only what the digest reads) ───────────────────────────────

export type HevySet = {
  type: string;
  weight_kg: number | null;
  reps: number | null;
  distance_meters: number | null;
  duration_seconds: number | null;
  rpe: number | null;
};
export type HevyExercise = { title: string; exercise_template_id: string; notes?: string | null; sets: HevySet[] };
export type HevyWorkout = { id: string; title: string; start_time: string; end_time: string; exercises: HevyExercise[] };

// ── The API ──────────────────────────────────────────────────────────────────

export type HevyProblem = "not_connected" | "key" | "network" | "failed";

/** A failure as a stable code: 401/403 is the key, no response is the network. Never the response body. */
export class HevyError extends Error {
  constructor(readonly code: HevyProblem, readonly status?: number) {
    super(code);
  }
}

async function page(apiKey: string, fetch: Fetch, n: number): Promise<{ workouts: HevyWorkout[]; pageCount: number }> {
  let res: Response;
  try {
    res = await fetch(`${HEVY_API}/workouts?page=${n}&pageSize=${PAGE_SIZE}`, { headers: { "api-key": apiKey, accept: "application/json" } });
  } catch {
    throw new HevyError("network");
  }
  // Hevy answers a page past the last with 404.
  if (res.status === 404 && n > 1) return { workouts: [], pageCount: n - 1 };
  if (res.status === 401 || res.status === 403) throw new HevyError("key", res.status);
  if (!res.ok) throw new HevyError("failed", res.status);
  const body = (await res.json()) as { workouts?: HevyWorkout[]; page_count?: number };
  return { workouts: body.workouts ?? [], pageCount: body.page_count ?? n };
}

/** The newest workouts, newest first, reading pages until one starts before `since` (unix ms) or MAX_PAGES. */
export async function fetchHevyWorkouts(apiKey: string, fetch: Fetch, since: number): Promise<HevyWorkout[]> {
  const out: HevyWorkout[] = [];
  for (let n = 1; n <= MAX_PAGES; n++) {
    const p = await page(apiKey, fetch, n);
    out.push(...p.workouts);
    const oldest = p.workouts.at(-1);
    if (!oldest || n >= p.pageCount || Date.parse(oldest.start_time) < since) break;
  }
  return out;
}

/** The key test the settings screen runs before saving: one workout. */
export async function testHevyKey(apiKey: string, fetch: Fetch): Promise<void> {
  let res: Response;
  try {
    res = await fetch(`${HEVY_API}/workouts?page=1&pageSize=1`, { headers: { "api-key": apiKey, accept: "application/json" } });
  } catch {
    throw new HevyError("network");
  }
  if (res.status === 401 || res.status === 403) throw new HevyError("key", res.status);
  if (!res.ok) throw new HevyError("failed", res.status);
}

// ── The digest ───────────────────────────────────────────────────────────────

const round = (v: number, dp = 1) => Math.round(v * 10 ** dp) / 10 ** dp;

/** Epley's estimated one-rep max: only to compare two sets of the same exercise, never shown as a max. */
export const e1rm = (kg: number, reps: number) => (reps <= 1 ? kg : kg * (1 + reps / 30));

const working = (sets: HevySet[]) => sets.filter((s) => s.type !== "warmup");

/** One set as people write it: "80 kg × 10", "× 12" (bodyweight), "66 s", "2.5 km". */
export function setLabel(s: HevySet): string {
  if (s.weight_kg != null && s.weight_kg > 0 && s.reps != null) return `${round(s.weight_kg)} kg × ${s.reps}`;
  if (s.reps != null) return `× ${s.reps}`;
  if (s.distance_meters != null && s.distance_meters > 0) return `${round(s.distance_meters / 1000, 2)} km${s.duration_seconds ? ` in ${Math.round(s.duration_seconds / 60)} min` : ""}`;
  if (s.duration_seconds != null) return `${s.duration_seconds} s`;
  return "?";
}

/** The set that best stands for the exercise: highest estimated max with load, else most reps, else longest. */
function topSet(sets: HevySet[]): HevySet | null {
  let best: HevySet | null = null;
  let score = -Infinity;
  for (const s of sets) {
    const v = s.weight_kg != null && s.weight_kg > 0 && s.reps != null ? 10_000 + e1rm(s.weight_kg, s.reps) : s.reps != null ? s.reps : (s.duration_seconds ?? 0) / 1000;
    if (v > score) {
      score = v;
      best = s;
    }
  }
  return best;
}

const volume = (sets: HevySet[]) => sets.reduce((t, s) => t + (s.weight_kg ?? 0) * (s.reps ?? 0), 0);
const totalReps = (sets: HevySet[]) => sets.reduce((t, s) => t + (s.reps ?? 0), 0);

export type Trend = "up" | "same" | "down";

/** This session against the previous one: the top set's estimated max with load (2% band), else total reps. */
export function compare(now: HevySet[], before: HevySet[]): Trend {
  const a = topSet(now);
  const b = topSet(before);
  if (a?.weight_kg && b?.weight_kg && a.reps != null && b.reps != null) {
    const ratio = e1rm(a.weight_kg, a.reps) / e1rm(b.weight_kg, b.reps);
    if (ratio > 1.02) return "up";
    if (ratio < 0.98) return "down";
    const v = volume(now) - volume(before);
    return v > 0 ? "up" : v < 0 ? "down" : "same";
  }
  const r = totalReps(now) - totalReps(before);
  return r > 0 ? "up" : r < 0 ? "down" : "same";
}

export type StrengthDigest = {
  start: string;
  end: string;
  total: number;
  workouts: {
    day: string;
    title: string;
    minutes: number;
    totalVolumeKg: number;
    exercises: {
      name: string;
      workingSets: string[];
      warmupSets: number;
      notes: string | null;
      previous: { day: string; workingSets: string[] } | null;
      vsPrevious: Trend | null;
    }[];
  }[];
};

/**
 * The workouts of the last `days` local days (ending `today`), newest first, each exercise with its working sets and
 * the same exercise's previous session (by Hevy's template id, so a renamed or translated exercise still matches).
 */
export function strengthDigest(all: readonly HevyWorkout[], days: number, today: string, timeZone: string): StrengthDigest {
  const start = addDays(today, -(days - 1));
  const sorted = [...all].sort((a, b) => Date.parse(b.start_time) - Date.parse(a.start_time));
  const dayOf = (w: HevyWorkout) => localDay(Math.floor(Date.parse(w.start_time) / 1000), timeZone);
  const inWindow = sorted.filter((w) => {
    const d = dayOf(w);
    return d >= start && d <= today;
  });
  const workouts = inWindow.slice(0, 15).map((w) => {
    const older = sorted.filter((o) => Date.parse(o.start_time) < Date.parse(w.start_time));
    return {
      day: dayOf(w),
      title: w.title,
      minutes: Math.round((Date.parse(w.end_time) - Date.parse(w.start_time)) / 60_000),
      totalVolumeKg: Math.round(w.exercises.reduce((t, e) => t + volume(working(e.sets)), 0)),
      exercises: w.exercises.map((e) => {
        const sets = working(e.sets);
        const prevWorkout = older.find((o) => o.exercises.some((x) => x.exercise_template_id === e.exercise_template_id));
        const prevSets = prevWorkout ? working(prevWorkout.exercises.find((x) => x.exercise_template_id === e.exercise_template_id)!.sets) : null;
        return {
          name: e.title,
          workingSets: sets.map(setLabel),
          warmupSets: e.sets.length - sets.length,
          notes: e.notes?.trim() || null,
          previous: prevWorkout && prevSets ? { day: dayOf(prevWorkout), workingSets: prevSets.map(setLabel) } : null,
          vsPrevious: prevSets && prevSets.length && sets.length ? compare(sets, prevSets) : null,
        };
      }),
    };
  });
  return { start, end: today, total: inWindow.length, workouts };
}

/** What the coach's strength tool returns: the digest, or why there is none. */
export type StrengthResult = StrengthDigest | { workouts: null; reason: HevyProblem };
