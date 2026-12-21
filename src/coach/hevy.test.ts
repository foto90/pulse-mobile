import { describe, expect, it } from "vitest";
import { compare, e1rm, fetchHevyWorkouts, HevyError, setLabel, strengthDigest, testHevyKey, type HevySet, type HevyWorkout } from "./hevy";
import type { Fetch } from "./providers";

const set = (weight_kg: number | null, reps: number | null, type = "normal"): HevySet => ({ type, weight_kg, reps, distance_meters: null, duration_seconds: null, rpe: null });

const workout = (id: string, start: string, exercises: HevyWorkout["exercises"], minutes = 60): HevyWorkout => ({
  id,
  title: `W ${id}`,
  start_time: start,
  end_time: new Date(Date.parse(start) + minutes * 60_000).toISOString(),
  exercises,
});

const bench = (sets: HevySet[]) => ({ title: "Panca Piana (Bilanciere)", exercise_template_id: "79D0BB3A", sets });
const pullup = (sets: HevySet[]) => ({ title: "Trazione", exercise_template_id: "1B2B1E7C", sets });

describe("set labels", () => {
  it("writes load × reps, bodyweight reps, time and distance", () => {
    expect(setLabel(set(80, 10))).toBe("80 kg × 10");
    expect(setLabel(set(null, 12))).toBe("× 12");
    expect(setLabel({ ...set(null, null), duration_seconds: 66 })).toBe("66 s");
    expect(setLabel({ ...set(null, null), distance_meters: 2500, duration_seconds: 900 })).toBe("2.5 km in 15 min");
  });
});

describe("compare", () => {
  it("reads 80 × 10 as better than 85 × 6 (estimated max)", () => {
    expect(e1rm(80, 10)).toBeGreaterThan(e1rm(85, 6));
    expect(compare([set(80, 10)], [set(85, 6)])).toBe("up");
    expect(compare([set(85, 6)], [set(80, 10)])).toBe("down");
  });
  it("falls back to volume when the top set holds, and to reps without load", () => {
    expect(compare([set(80, 8), set(80, 8)], [set(80, 8)])).toBe("up");
    expect(compare([set(80, 8)], [set(80, 8)])).toBe("same");
    expect(compare([set(null, 10), set(null, 10), set(null, 9)], [set(null, 10), set(null, 10), set(null, 10)])).toBe("down");
  });
});

describe("strengthDigest", () => {
  const all = [
    workout("a", "2026-12-15T14:27:29Z", [bench([set(40, 13, "warmup"), set(80, 7), set(80, 10), set(85, 6)])], 89),
    workout("b", "2026-12-16T10:18:57Z", [pullup([set(null, 10), set(null, 10), set(null, 9)])], 70),
    workout("c", "2026-12-10T18:11:02Z", [pullup([set(null, 10), set(null, 10), set(null, 10)])]),
    workout("d", "2026-12-07T12:24:33Z", [bench([set(85, 6), set(85, 6)])]),
  ];

  it("keeps the window, newest first, with working sets and the previous session by template id", () => {
    const d = strengthDigest(all, 7, "2026-12-16", "Europe/Rome");
    expect(d.start).toBe("2026-12-10");
    expect(d.workouts.map((w) => w.day)).toEqual(["2026-12-16", "2026-12-15", "2026-12-10"]);
    const pull = d.workouts[0].exercises[0];
    expect(pull.workingSets).toEqual(["× 10", "× 10", "× 9"]);
    expect(pull.previous).toEqual({ day: "2026-12-10", workingSets: ["× 10", "× 10", "× 10"] });
    expect(pull.vsPrevious).toBe("down");
    const b = d.workouts[1];
    expect(b.minutes).toBe(89);
    expect(b.exercises[0].warmupSets).toBe(1);
    expect(b.exercises[0].previous?.day).toBe("2026-12-07");
    expect(b.exercises[0].vsPrevious).toBe("up");
    expect(b.totalVolumeKg).toBe(80 * 7 + 80 * 10 + 85 * 6);
  });

  it("has no comparison for an exercise seen for the first time", () => {
    const d = strengthDigest(all, 30, "2026-12-16", "Europe/Rome");
    expect(d.workouts.at(-1)!.exercises[0].previous).toBeNull();
    expect(d.workouts.at(-1)!.exercises[0].vsPrevious).toBeNull();
  });
});

describe("the API", () => {
  const ok = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });

  it("sends the key and reads pages until one starts before `since`", async () => {
    const seen: string[] = [];
    const fetch = (async (url: string, init?: RequestInit) => {
      seen.push(url);
      expect((init?.headers as Record<string, string>)["api-key"]).toBe("k-1");
      const n = Number(new URL(url).searchParams.get("page"));
      const start = n === 1 ? "2026-12-16T10:00:00Z" : "2026-11-01T10:00:00Z";
      return ok({ page: n, page_count: 5, workouts: [workout(`p${n}`, start, [])] });
    }) as unknown as Fetch;
    const w = await fetchHevyWorkouts("k-1", fetch, Date.parse("2026-12-01T00:00:00Z"));
    expect(w.map((x) => x.id)).toEqual(["p1", "p2"]);
    expect(seen).toHaveLength(2);
  });

  it("names a refused key, a missing network and other failures", async () => {
    const status = (s: number) => (async () => new Response("{}", { status: s })) as unknown as Fetch;
    await expect(testHevyKey("x", status(401))).rejects.toMatchObject({ code: "key" });
    await expect(testHevyKey("x", status(500))).rejects.toMatchObject({ code: "failed" });
    const offline = (async () => {
      throw new TypeError("Network request failed");
    }) as unknown as Fetch;
    await expect(testHevyKey("x", offline)).rejects.toBeInstanceOf(HevyError);
    await expect(testHevyKey("x", offline)).rejects.toMatchObject({ code: "network" });
    await expect(testHevyKey("x", status(200))).resolves.toBeUndefined();
  });
});
