// Home's vitals alert shows until the Health Monitor has been opened that day (owner, 2026-12-23): once seen, the
// alert stays away for the rest of the day, unless it gets worse (out-of-range vitals → illness flag).
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useSyncExternalStore } from "react";

export type MonitorLevel = "flagged" | "illness";
type Seen = { day: string; level: MonitorLevel } | null;

const KEY = "pulse.monitor.seen";
let seen: Seen = null;
const listeners = new Set<() => void>();
const set = (s: Seen) => {
  seen = s;
  listeners.forEach((l) => l());
};

void AsyncStorage.getItem(KEY)
  .then((raw) => raw && set(JSON.parse(raw) as Seen))
  .catch(() => {});

/** Whether an alert of `level` on `day` was already seen: the Monitor opened that day at the same level or a worse one. */
export function alertSeen(s: Seen, day: string, level: MonitorLevel): boolean {
  return !!s && s.day === day && (s.level === "illness" || level === "flagged");
}

/** Records that the Health Monitor was opened on `day` with an alert of `level`. */
export function markMonitorSeen(day: string, level: MonitorLevel): void {
  if (alertSeen(seen, day, level)) return;
  set({ day, level });
  void AsyncStorage.setItem(KEY, JSON.stringify(seen)).catch(() => {});
}

export const useMonitorSeen = () =>
  useSyncExternalStore(
    (l) => (listeners.add(l), () => void listeners.delete(l)),
    () => seen,
  );
