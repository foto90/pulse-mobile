import { describe, expect, it, vi } from "vitest";

vi.mock("@react-native-async-storage/async-storage", () => ({ default: { getItem: async () => null, setItem: async () => {} } }));
const { alertSeen } = await import("./monitorSeen");

describe("alertSeen", () => {
  it("hides only on the day the Monitor was opened", () => {
    expect(alertSeen(null, "2026-12-23", "flagged")).toBe(false);
    expect(alertSeen({ day: "2026-12-23", level: "flagged" }, "2026-12-23", "flagged")).toBe(true);
    expect(alertSeen({ day: "2026-12-22", level: "flagged" }, "2026-12-23", "flagged")).toBe(false);
  });
  it("shows again when the alert gets worse", () => {
    expect(alertSeen({ day: "2026-12-23", level: "flagged" }, "2026-12-23", "illness")).toBe(false);
    expect(alertSeen({ day: "2026-12-23", level: "illness" }, "2026-12-23", "flagged")).toBe(true);
  });
});
