// Optional for an older development build and for Node tests. A missing module is surfaced by the Settings UI.
import { requireOptionalNativeModule } from "expo";

type Native = { hasWidgets(): boolean; hasCoachWidget(): boolean; publishCoach(summary: string): Promise<void>; clearCoach(): Promise<void>; epoch(): Promise<number>; publish(snapshot: string, epoch: number): Promise<void>; clear(): Promise<void>; requestPin(size: string): boolean; isPinSupported(): boolean; getTheme?(): string; setTheme?(theme: string): Promise<void> };
const native = requireOptionalNativeModule<Native>("PulseWidgets");
export const widgetsAvailable = () => native !== null;
export const hasWidgets = () => native?.hasWidgets() ?? false;
export const pinSupported = () => native?.isPinSupported() ?? false;
export const requestWidget = (size: "small" | "medium" | "large" | "coach") => native?.requestPin(size) ?? false;
export const widgetEpoch = (): Promise<number> => native?.epoch() ?? Promise.resolve(0);
export const publishSnapshot = (snapshot: string, epoch: number): Promise<void> => native?.publish(snapshot, epoch) ?? Promise.resolve();
export const clearSnapshot = (): Promise<void> => native?.clear() ?? Promise.resolve();
export const hasCoachWidget = () => native?.hasCoachWidget?.() ?? false;
export const publishCoachSummary = (summary: string): Promise<void> => native?.publishCoach?.(summary) ?? Promise.resolve();
export const clearCoachSummary = (): Promise<void> => native?.clearCoach?.() ?? Promise.resolve();
/** The widgets' colour (WidgetTheme.kt): "dark", "system", "wallpaper" or "#rrggbb". */
export const getWidgetTheme = (): string => native?.getTheme?.() ?? "dark";
export const setWidgetTheme = (theme: string): Promise<void> => native?.setTheme?.(theme) ?? Promise.resolve();
