// The Coach widget's summary (modules/pulse-widgets CoachWidget.kt): today's brief headline and one-line plan with the
// link to its chat, plus the "ask" texts it shows on a day without a brief yet. Texts go over already translated, so
// the native side needs no copy of its own. Found from the saved chats by id (`brief-<day>-…`); nothing new is stored.
import type { Store } from "@/data/store";
import { i18n } from "@/i18n/config";
import { headlineOf, todayLineOf } from "@/coach/brief";
import { appStore } from "@/state/app";
import { hasCoachWidget, publishCoachSummary } from "../../modules/pulse-widgets";

export type CoachBrief = { title: string; today: string | null; href: string };

export function coachSummary(day: string, timeZone: string, brief: CoachBrief | null): string {
  return JSON.stringify({
    version: 1,
    day,
    timeZone,
    label: i18n.t("coach:home.title"),
    briefLabel: i18n.t("coach:home.briefTitle"),
    askTitle: i18n.t("coach:home.ask"),
    askBody: "",
    askHref: "pulse://coach?brief=1",
    brief,
  });
}

/** Today's brief from the saved chats, or null. */
export async function findBrief(store: Store, day: string): Promise<CoachBrief | null> {
  const row = (await store.coachChats(20)).find((c) => c.id.startsWith(`brief-${day}-`));
  if (!row) return null;
  const messages = ((await store.coachChatMessages(row.id)) ?? []) as { role: string; parts: { type: string; text?: string }[] }[];
  const text = messages.find((m) => m.role === "assistant")?.parts.map((p) => (p.type === "text" ? (p.text ?? "") : "")).join("") ?? "";
  return text ? { title: headlineOf(text), today: todayLineOf(text), href: `pulse://coach?c=${row.id}` } : null;
}

/** Writes the summary when a Coach widget is on a home screen (or `force`, as one is being added). Never throws. */
export async function publishCoachWidget(day: string, opts: { store?: Store; timeZone?: string; force?: boolean } = {}): Promise<void> {
  try {
    if (!opts.force && !hasCoachWidget()) return;
    const store = opts.store ?? appStore();
    const timeZone = opts.timeZone ?? (await store.getProfile())?.timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
    await publishCoachSummary(coachSummary(day, timeZone, await findBrief(store, day)));
  } catch (e) {
    console.warn("[widgets] coach", e instanceof Error ? e.name : "error");
  }
}
