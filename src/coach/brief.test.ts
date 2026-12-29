import { describe, expect, it } from "vitest";
import { briefChat, briefDue, briefPrompt, briefSummary, briefTitle, headlineOf, todayLineOf } from "./brief";

// 2026-12-21 in Rome (UTC+1): 06:30 local is 05:30Z.
const at = (iso: string) => Math.floor(Date.parse(iso) / 1000);
const base = { enabled: true, ownData: true, recoveryToday: 72, lastDay: "2026-12-20", today: "2026-12-21", now: at("2026-12-21T05:30:00Z"), timeZone: "Europe/Rome" };

describe("briefDue", () => {
  it("is due once a day, in the morning, once Recovery is scored", () => {
    expect(briefDue(base)).toBe(true);
    expect(briefDue({ ...base, lastDay: "2026-12-21" })).toBe(false);
    expect(briefDue({ ...base, recoveryToday: null })).toBe(false);
    expect(briefDue({ ...base, enabled: false })).toBe(false);
    expect(briefDue({ ...base, ownData: false })).toBe(false);
  });
  it("waits for 05:00 and gives up at 15:00 local", () => {
    expect(briefDue({ ...base, now: at("2026-12-21T03:30:00Z") })).toBe(false);
    expect(briefDue({ ...base, now: at("2026-12-21T04:00:00Z") })).toBe(true);
    expect(briefDue({ ...base, now: at("2026-12-21T13:59:00Z") })).toBe(true);
    expect(briefDue({ ...base, now: at("2026-12-21T14:00:00Z") })).toBe(false);
  });
});

describe("the brief", () => {
  it("asks for today's and yesterday's reads", () => {
    const p = briefPrompt("2026-12-21");
    expect(p).toContain("get_strength_workouts");
    expect(p).toContain("2026-12-20");
  });
  it("takes the first line, without markdown, as the headline", () => {
    expect(headlineOf("\n**Recovery 72%: push day with a bench PR chance**\n- a\n- b")).toBe("Recovery 72%: push day with a bench PR chance");
    expect(headlineOf(`- ${"x".repeat(200)}`)).toHaveLength(120);
  });
  it("takes the last arrow line as today's plan", () => {
    expect(todayLineOf("Headline\n- a\n→ **Push: bench 82.5 kg × 8**")).toBe("Push: bench 82.5 kg × 8");
    expect(todayLineOf("Headline\n- a")).toBeNull();
  });
  it("saves as a question and an answer", () => {
    const m = briefChat("Morning brief", "Text", { user: "u1", assistant: "a1" });
    expect(m.map((x) => x.role)).toEqual(["user", "assistant"]);
    expect(m[1].parts).toEqual([{ type: "text", text: "Text" }]);
  });
});

describe("briefTitle", () => {
  it("carries today's Recovery when scored", () => {
    expect(briefTitle("Resoconto del mattino", 21.4)).toBe("Resoconto del mattino · Recovery 21%");
    expect(briefTitle("Resoconto del mattino", null)).toBe("Resoconto del mattino");
  });
});

describe("briefSummary", () => {
  it("puts sleep and Recovery in one line", () => {
    expect(briefSummary({ sleepLabel: "Sonno", sleep: 81.2, asleepMin: 430, recovery: 21, band: "È ora di recuperare" })).toBe("Sonno 81% (7 h 10 min) · Recovery 21%: È ora di recuperare");
    expect(briefSummary({ sleepLabel: "Sonno", sleep: null, asleepMin: null, recovery: 64, band: null })).toBe("Recovery 64%");
    expect(briefSummary({ sleepLabel: "Sonno", sleep: null, asleepMin: null, recovery: null, band: null })).toBeNull();
  });
});
