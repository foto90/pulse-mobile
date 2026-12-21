// The Hevy API key on the phone, kept like the coach's provider key (storage.ts): the key in expo-secure-store
// (Android Keystore-backed, never logged, never shown back), only its last four characters beside it in AsyncStorage
// so the settings screen can say which key is saved. Plus the device-side source the coach's strength tool reads.
import * as React from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as SecureStore from "expo-secure-store";
import { addDays } from "@/lib/time";
import type { QueryCtx } from "@/queries/ctx";
import { fetchHevyWorkouts, HevyError, strengthDigest, testHevyKey, type HevyWorkout, type StrengthResult } from "./hevy";
import { deviceFetch } from "./net";

const KEY = "pulse.hevy.apiKey";
const SETUP = "pulse.hevy.setup";

export type HevySetup = { last4: string | null };

const listeners = new Set<() => void>();
const emit = () => listeners.forEach((f) => f());

export async function hevySetup(): Promise<HevySetup> {
  try {
    const raw = await AsyncStorage.getItem(SETUP);
    return raw ? { last4: null, ...(JSON.parse(raw) as Partial<HevySetup>) } : { last4: null };
  } catch {
    return { last4: null };
  }
}

export const hevyKey = (): Promise<string | null> => SecureStore.getItemAsync(KEY).catch(() => null);

/** Tests the key with one request, then saves it. Throws HevyError ("key", "network", "failed") when the test fails. */
export async function saveHevyKey(apiKey: string): Promise<void> {
  const key = apiKey.trim();
  await testHevyKey(key, deviceFetch);
  await SecureStore.setItemAsync(KEY, key, { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY });
  await AsyncStorage.setItem(SETUP, JSON.stringify({ last4: key.slice(-4) }));
  cache = null;
  emit();
}

export async function removeHevyKey(): Promise<void> {
  await SecureStore.deleteItemAsync(KEY).catch(() => {});
  await AsyncStorage.removeItem(SETUP).catch(() => {});
  cache = null;
  emit();
}

export function useHevySetup(): HevySetup | undefined {
  const [s, set] = React.useState<HevySetup>();
  React.useEffect(() => {
    let live = true;
    const read = () => void hevySetup().then((v) => live && set(v));
    read();
    listeners.add(read);
    return () => {
      live = false;
      listeners.delete(read);
    };
  }, []);
  return s;
}

/** One chat often asks twice: the workouts are kept for two minutes. */
let cache: { at: number; since: number; workouts: HevyWorkout[] } | null = null;
const CACHE_MS = 120_000;

/** The coach's strength source: the last `days` days from Hevy, or a reason. Never throws. */
export async function deviceStrength(ctx: QueryCtx, days: number): Promise<StrengthResult> {
  const key = await hevyKey();
  if (!key) return { workouts: null, reason: "not_connected" };
  // Enough history before the window to find each exercise's previous session.
  const since = Date.parse(`${addDays(ctx.today, -(days + 21))}T00:00:00Z`);
  try {
    const hit = cache && Date.now() - cache.at < CACHE_MS && cache.since <= since ? cache.workouts : null;
    const workouts = hit ?? (await fetchHevyWorkouts(key, deviceFetch, since));
    if (!hit) cache = { at: Date.now(), since, workouts };
    return strengthDigest(workouts, days, ctx.today, ctx.timeZone);
  } catch (e) {
    return { workouts: null, reason: e instanceof HevyError && e.code !== "not_connected" ? e.code : "failed" };
  }
}
