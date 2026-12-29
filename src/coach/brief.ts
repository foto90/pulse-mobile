// The morning brief: once a day, when today's Recovery is ready, the coach reads last night, yesterday's sessions
// (Health Connect's heart rate and strain, Hevy's sets and loads) and yesterday's food, and writes a short report with
// what went well, what did not and what to do today. It is saved as a coach chat, so a tap on the notification opens it
// and the person can ask follow-up questions there. Pure over a LanguageModel and the tools (brief.test.ts); the
// background wiring (when, the notification, the markers) is src/background/brief.ts.
import { generateText, isStepCount, type LanguageModel, type UIMessage } from "ai";
import type { QueryCtx } from "@/queries/ctx";
import { addDays, localMinutes } from "@/lib/time";
import type { CoachMemoryRow } from "@/data/store";
import { coachInstructions } from "./instructions";
import { defaultTexts } from "./texts";
import { coachTools, type ToolSources } from "./tools";

/** Not before this local minute: a brief at 3 a.m. after a late sync helps nobody. */
export const BRIEF_FROM_MIN = 5 * 60;
/** Not after: by mid-afternoon the day is half gone and the brief would only repeat the screens. */
export const BRIEF_UNTIL_MIN = 15 * 60;

export type BriefDueInput = {
  enabled: boolean;
  ownData: boolean;
  /** Today's Recovery; null until last night is scored. */
  recoveryToday: number | null;
  /** The day the last brief was written (or tried). */
  lastDay: string | null;
  today: string;
  now: number;
  timeZone: string;
};

/** Whether to write today's brief now. */
export function briefDue(i: BriefDueInput): boolean {
  if (!i.enabled || !i.ownData || i.recoveryToday == null || i.lastDay === i.today) return false;
  const min = localMinutes(i.now, i.timeZone);
  return min >= BRIEF_FROM_MIN && min < BRIEF_UNTIL_MIN;
}

export function briefPrompt(today: string): string {
  const yesterday = addDays(today, -1);
  return `Write this morning's brief for ${today}. Yesterday was ${yesterday}.

Read, in this order: get_day for ${today} (readiness, Recovery, Strain Target), get_sleep for ${today} (last night), get_activities with days 2 (every session of yesterday: gym, tennis, running and others, with strain and heart rate), get_strength_workouts with days 2 (yesterday's sets and loads with the previous session), and get_day for ${yesterday} (food logged yesterday). Fetch get_activity only for a session whose intensity matters to the advice.

Then write the brief:
- The first line is a headline of at most 12 words, no markdown: how the night and readiness look overall (the notification shows it under the scores).
- Then groups of '- ' bullets, each opened by a bold label on its own line:
  - Sleep: duration against need, Sleep Performance, efficiency, deep and REM, bedtime and consistency; what stood out.
  - Recovery: the score and what moved it (HRV, resting heart rate, respiratory rate against the person's baseline), and what it means for today.
  - Training: every session of yesterday, one sub-group each. Gym (from get_strength_workouts): each exercise with its top working set and how it compares with the previous session (up, held or dropped, with the loads), total sets, and one thing that went well and one to improve. Tennis, running and other sessions: duration, strain, average and max heart rate, and how hard it was against the plan. No sessions means a rest day: say so in one line.
  - Food: calories and protein logged yesterday against what training and recovery need; skip this group if nothing was logged.
  - Today: one training recommendation inside today's Strain Target, with the next loads or reps for the main lifts when the strength log allows it, and one sleep, recovery or food action.
- End with one last line that starts with "→ " and gives today's plan in at most 14 words, no markdown (the home screen widget shows it).
- At most 400 words. Only measurements from the tools; say what is missing instead of guessing.`;
}

export type BriefDeps = {
  model: LanguageModel;
  ctx: QueryCtx;
  sources?: ToolSources;
  notes?: string | null;
  memories?: CoachMemoryRow[];
  abortSignal?: AbortSignal;
};

/** The brief's text: headline on the first line, then the bullets. Throws when the provider fails. */
/** The most model steps a brief takes: tool rounds, then the answer. */
export const BRIEF_STEPS = 10;

export async function writeBrief(d: BriefDeps): Promise<string> {
  const tools = coachTools(d.ctx, defaultTexts, d.sources);
  const r = await generateText({
    model: d.model,
    instructions: coachInstructions(d.ctx, defaultTexts, d.notes, d.memories),
    prompt: briefPrompt(d.ctx.today),
    tools: { get_day: tools.get_day, get_sleep: tools.get_sleep, get_activities: tools.get_activities, get_activity: tools.get_activity, get_strength_workouts: tools.get_strength_workouts },
    stopWhen: isStepCount(BRIEF_STEPS),
    // The last steps answer without tools, so a brief that read a lot still ends in text rather than in a tool call.
    prepareStep: ({ stepNumber }) => (stepNumber >= BRIEF_STEPS - 2 ? { toolChoice: "none" } : undefined),
    maxOutputTokens: 3000,
    abortSignal: d.abortSignal,
  });
  const text = r.text.trim();
  if (!text) throw new Error("empty");
  return text;
}

/** The notification's first line, from the stored scores alone (no model): "Sonno 81% (7 h 10 min) · Recovery 21%: …". */
export function briefSummary(o: { sleepLabel: string; sleep: number | null | undefined; asleepMin: number | null | undefined; recovery: number | null | undefined; band: string | null }): string | null {
  const parts: string[] = [];
  if (o.sleep != null) {
    const min = o.asleepMin != null ? Math.round(o.asleepMin) : null;
    const dur = min != null ? ` (${Math.floor(min / 60)} h ${String(min % 60).padStart(2, "0")} min)` : "";
    parts.push(`${o.sleepLabel} ${Math.round(o.sleep)}%${dur}`);
  }
  if (o.recovery != null) parts.push(`Recovery ${Math.round(o.recovery)}%${o.band ? `: ${o.band}` : ""}`);
  return parts.length ? parts.join(" · ") : null;
}

/** The brief's notification title, with today's Recovery when it is scored ("Morning brief · Recovery 21%"). */
export function briefTitle(base: string, recovery: number | null | undefined): string {
  return recovery == null ? base : `${base} · Recovery ${Math.round(recovery)}%`;
}

/** The headline for the notification: the first line without markdown, at most 120 characters. */
export function headlineOf(text: string): string {
  const first = text.split("\n").find((l) => l.trim()) ?? "";
  const clean = first.replace(/[*_#`>]/g, "").replace(/^\s*-\s*/, "").trim();
  return clean.length > 120 ? `${clean.slice(0, 119)}…` : clean;
}

/** Today's one-line plan: the last line starting with "→", without the arrow; null when the brief has none. */
export function todayLineOf(text: string): string | null {
  const line = text.split("\n").reverse().find((l) => l.trim().startsWith("→"));
  const clean = line?.replace(/[*_`]/g, "").replace(/^\s*→\s*/, "").trim();
  return clean ? (clean.length > 140 ? `${clean.slice(0, 139)}…` : clean) : null;
}

/** The brief as a saved chat: the question the person would have asked, then the coach's answer. */
export function briefChat(question: string, text: string, ids: { user: string; assistant: string }): UIMessage[] {
  return [
    { id: ids.user, role: "user", parts: [{ type: "text", text: question }] },
    { id: ids.assistant, role: "assistant", parts: [{ type: "text", text }] },
  ];
}
