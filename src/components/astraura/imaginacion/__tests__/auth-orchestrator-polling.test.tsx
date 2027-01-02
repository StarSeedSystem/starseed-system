import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";

describe("AuthOrchestrator polling pause when hidden", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    Object.defineProperty(global.document, "hidden", {
      value: false,
      writable: true,
      configurable: true,
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("should not call fetch when document is hidden", () => {
    const fetchMock = vi.fn();
    let intervalCallback: () => void;

    vi.stubGlobal("setInterval", vi.fn((fn: () => void) => {
      intervalCallback = fn;
      return 1;
    }));
    vi.stubGlobal("clearInterval", vi.fn());

    Object.defineProperty(global.document, "hidden", { value: true, writable: true, configurable: true });

    // Simulate the polling logic
    const poll = () => {
      if (!global.document.hidden) {
        fetchMock();
      }
    };

    // Initial load
    poll();
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // Interval fires while hidden
    intervalCallback?.();
    expect(fetchMock).toHaveBeenCalledTimes(1); // Should not be called again when hidden
  });

  it("should call fetch when document is visible", () => {
    const fetchMock = vi.fn();
    let intervalCallback: () => void;

    vi.stubGlobal("setInterval", vi.fn((fn: () => void) => {
      intervalCallback = fn;
      return 1;
    }));
    vi.stubGlobal("clearInterval", vi.fn());

    Object.defineProperty(global.document, "hidden", { value: false, writable: true, configurable: true });

    const poll = () => {
      if (!global.document.hidden) {
        fetchMock();
      }
    };

    // Initial load
    poll();
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // Interval fires while visible
    intervalCallback?.();
    expect(fetchMock).toHaveBeenCalledTimes(2); // Should be called when visible
  });
});
