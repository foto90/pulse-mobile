// The morning brief after a run (src/coach/brief.ts writes it): once per local day, when the setting is on, today's
// Recovery is scored and it is morning. The day is marked before the request, so a failing provider costs one request
// a day at most; a failure still notifies, with a link that asks the coach for the brief in the app. Works headless:
// the store and profile come from the run, the model from the coach's saved setup and key. Never throws.
import { generateId } from "ai";
import type { ScoreRow, Store } from "@/data/store";
import type { Profile } from "@/data/types";
import { i18n } from "@/i18n/config";
import { localDay } from "@/lib/time";
import { briefChat, briefDue, briefSummary, headlineOf, writeBrief } from "@/coach/brief";
import { recoveryBand } from "@/lib/bands";
import { titleOf } from "@/coach/chats";
import { deviceStrength } from "@/coach/hevyStore";
import { deviceModel } from "@/coach/session";
import { coachSetup } from "@/coach/storage";
import { coachReady } from "@/coach/providers";
import { memoriesWhen } from "@/coach/remember";
import { providerFailure } from "@/coach/failure";
import { report } from "@/lib/telemetry";
import { BAND_PHRASE, isOwnData, type AlertSource, type Markers } from "./decide";
import { sendNow } from "./notify";
import { publishCoachWidget } from "@/widgets/coach";
import type { BackgroundSettings } from "./settings";

export type BriefRun = {
  store: Store;
  profile: Profile;
  settings: BackgroundSettings;
  source: AlertSource;
  markers: Markers;
  row: ScoreRow | null;
  now: number;
  /** Writes the marker before the request (alerts.ts's readMarkers/writeMarkers). */
  mark: (m: Partial<Markers>) => Promise<void>;
};

export const briefLink = (chatId: string) => `pulse://coach?c=${chatId}`;
export const BRIEF_RETRY_LINK = "pulse://coach?brief=1";
/** Attempts a morning: a failure is retried silently on the next runs (every 15 to 30 minutes), then notified. */
export const BRIEF_TRIES = 3;

/** Whether a brief can be written: a coach provider, model and consent are saved (the key is read at writing time). */
export async function briefReady(): Promise<boolean> {
  const s = await coachSetup().catch(() => null);
  return !!s && coachReady(s) && !!s.provider && !!s.model;
}

/** Writes, saves and announces today's brief when it is due. True when a notification went out. */
export async function morningBriefAfterRun(r: BriefRun): Promise<boolean> {
  const timeZone = r.profile.timeZone;
  const today = localDay(r.now, timeZone);
  const due = briefDue({
    enabled: r.settings.morningBrief,
    ownData: isOwnData(r.source),
    recoveryToday: r.row?.recovery?.value ?? null,
    lastDay: r.markers.briefDay,
    today,
    now: r.now,
    timeZone,
  });
  if (!due) return false;
  const model = await deviceModel().catch(() => null);
  // No coach key: nothing to write with, and nothing to mark, so the brief starts the morning a key is saved.
  if (!model) return false;
  // The try is counted before the request, so a run killed mid-request still counts.
  const tries = (r.markers.briefTryDay === today ? r.markers.briefTries : 0) + 1;
  await r.mark({ briefTryDay: today, briefTries: tries });
  const title = i18n.t("notifications:brief.title");
  const rec = r.row?.recovery?.value;
  // Scores first, from the store, so the notification says how the night went even when the model fails.
  const summary = briefSummary({
    sleepLabel: i18n.t("coach:evidence.ringSleep"),
    sleep: r.row?.sleep?.performance,
    asleepMin: r.row?.sleep?.main?.asleepMin,
    recovery: rec,
    band: rec != null ? i18n.t(BAND_PHRASE[recoveryBand(Math.round(rec))]) : null,
  });
  const body = (...lines: (string | null)[]) => lines.filter(Boolean).join("\n");
  try {
    const setup = await coachSetup();
    const memories = await memoriesWhen(setup.memory !== false, () => r.store.coachMemories()).catch(() => []);
    const ctx = { store: r.store, profile: r.profile, timeZone, today, now: r.now, sync: await r.store.getSyncState() };
    const text = await writeBrief({ model: model.model, ctx, sources: { strength: deviceStrength }, notes: model.instructions, memories });
    const chatId = `brief-${today}-${generateId().slice(0, 8)}`;
    const messages = briefChat(i18n.t("notifications:brief.question"), text, { user: generateId(), assistant: generateId() });
    await r.store.putCoachChat(chatId, titleOf(messages), messages, r.now);
    await r.mark({ briefDay: today });
    await publishCoachWidget(today, { store: r.store, timeZone });
    return sendNow({ title, body: body(summary, headlineOf(text)), url: briefLink(chatId) });
  } catch (e) {
    const { code, status } = providerFailure(e);
    const empty = e instanceof Error && e.message === "empty";
    const why = empty ? "empty" : status === null ? code : `${code} ${status}`;
    console.warn("[brief]", why, tries);
    void report("coach.brief_failed", { provider: model.provider, code: empty ? "empty" : code, status: status ?? 0, tries });
    if (tries < BRIEF_TRIES) return false;
    await r.mark({ briefDay: today });
    // The short code after the sentence says why (network, key 401, unavailable 529, empty…), for a bug report.
    return sendNow({ title, body: body(summary, `${i18n.t("notifications:brief.failed")} (${why})`), url: BRIEF_RETRY_LINK });
  }
}
