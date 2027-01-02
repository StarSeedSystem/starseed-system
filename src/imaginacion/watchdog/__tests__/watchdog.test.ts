import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { startWatchdog, stopWatchdog, getNextProvider, refreshHealthy } from "../watchdog";

describe("watchdog", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    process.env.WATCHDOG_INTERVAL_MS = "60000";
    process.env.HEALTH_TIMEOUT_MS = "5000";
  });

  afterEach(() => {
    stopWatchdog();
    vi.useRealTimers();
    delete process.env.WATCHDOG_INTERVAL_MS;
    delete process.env.HEALTH_TIMEOUT_MS;
  });

  it("getNextProvider returns null when no healthy providers", () => {
    expect(getNextProvider()).toBeNull();
  });

  it("startWatchdog sets up interval", () => {
    const setIntervalSpy = vi.spyOn(global, "setInterval");
    startWatchdog();
    expect(setIntervalSpy).toHaveBeenCalledWith(expect.any(Function), 60000);
  });

  it("stopWatchdog clears interval", () => {
    const clearIntervalSpy = vi.spyOn(global, "clearInterval");
    startWatchdog();
    stopWatchdog();
    expect(clearIntervalSpy).toHaveBeenCalled();
  });

  it("refreshHealthy updates healthy providers", async () => {
    await refreshHealthy();
    expect(getNextProvider()).toBeNull();
  });
});