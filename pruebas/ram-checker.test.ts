import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";

import {
  getRAMInfo,
  getModelForRAM,
  parseMacOSMemInfo,
  parseLinuxMemInfo,
  calculateThreshold,
  type RAMInfo,
} from "../src/lib/system/ram-checker";

describe("parseMacOSMemInfo", () => {
  it("parses vm_stat output correctly", () => {
    const vmStatOutput = `Mach Virtual Memory Statistics: (page size of 4096 bytes)
Pages free:                               123456.
Pages active:                             234567.
Pages inactive:                           345678.
Pages speculative:                        45678.
Pages throttled:                          0.
Pages wired down:                         56789.
Pages purgeable:                          12345.
"Translation faults":                     1234567.
Pages copy-on-write:                      234567.
Pages zero filled:                        3456789.
Pages reactivated:                        45678.
Pages purged:                             5678.
File-backed pages:                        67890.
Anonymous pages:                          78901.
Pages stored in compressor:               89012.
Pages occupied by compressor:             9012.
Decompressions:                           123456.
Compressions:                             234567.
Pageins:                                  34567.
Pageouts:                                 4567.
Swapins:                                  5678.
Swapouts:                                 6789.`;

    const result = parseMacOSMemInfo(vmStatOutput);
    expect(result.totalMB).toBeGreaterThan(0);
    expect(result.disponibleMB).toBeGreaterThan(0);
    expect(result.disponibleMB).toBeLessThanOrEqual(result.totalMB);
  });

  it("handles different page sizes", () => {
    const vmStatOutput16k = `Mach Virtual Memory Statistics: (page size of 16384 bytes)
Pages free:                               30864.
Pages active:                             58641.
Pages inactive:                           86419.
Pages speculative:                        11419.
Pages throttled:                          0.
Pages wired down:                         14197.
Pages purgeable:                          3086.`;

    const result = parseMacOSMemInfo(vmStatOutput16k);
    expect(result.totalMB).toBeGreaterThan(0);
    expect(result.disponibleMB).toBeGreaterThan(0);
  });

  it("throws on invalid vm_stat output", () => {
    expect(() => parseMacOSMemInfo("invalid output")).toThrow();
    expect(() => parseMacOSMemInfo("")).toThrow();
  });
});

describe("parseLinuxMemInfo", () => {
  it("parses /proc/meminfo output correctly", () => {
    const memInfoOutput = `MemTotal:       16384000 kB
MemFree:         4096000 kB
MemAvailable:    8192000 kB
Buffers:          512000 kB
Cached:          3072000 kB
SwapCached:            0 kB
Active:          5120000 kB
Inactive:        2048000 kB
Active(anon):    3072000 kB
Inactive(anon):  1024000 kB
Active(file):    2048000 kB
Inactive(file):  1024000 kB
Unevictable:           0 kB
Mlocked:               0 kB
SwapTotal:             0 kB
SwapFree:              0 kB
Dirty:                64 kB
Writeback:             0 kB
AnonPages:       3072000 kB
Mapped:           512000 kB
Shmem:            1024000 kB
Slab:             256000 kB
SReclaimable:     128000 kB
SUnreclaim:       128000 kB
KernelStack:        8192 kB
PageTables:        32768 kB
NFS_Unstable:          0 kB
Bounce:                0 kB
WritebackTmp:          0 kB
CommitLimit:     8192000 kB
Committed_AS:    4194304 kB
VmallocTotal:   34359738367 kB
VmallocUsed:           0 kB
VmallocChunk:          0 kB
HardwareCorrupted:     0 kB
AnonHugePages:         0 kB
ShmemHugePages:        0 kB
ShmemPmdMapped:        0 kB
FileHugePages:         0 kB
HugePages_Total:       0
HugePages_Free:        0
HugePages_Rsvd:        0
HugePages_Surp:        0
Hugepagesize:       2048 kB
Hugetlb:               0 kB
DirectMap4k:       40960 kB
DirectMap2M:     4194304 kB
DirectMap1G:     8388608 kB`;

    const result = parseLinuxMemInfo(memInfoOutput);
    expect(result.totalMB).toBe(16000); // 16384000 kB / 1024 = 16000 MB
    expect(result.disponibleMB).toBe(8000); // 8192000 kB / 1024 = 8000 MB
  });

  it("handles missing MemAvailable (falls back to MemFree + Buffers + Cached)", () => {
    const memInfoOutput = `MemTotal:       8192000 kB
MemFree:         2048000 kB
Buffers:          256000 kB
Cached:          1024000 kB
SwapTotal:             0 kB
SwapFree:              0 kB`;

    const result = parseLinuxMemInfo(memInfoOutput);
    expect(result.totalMB).toBe(8000);
    // MemAvailable fallback: MemFree + Buffers + Cached = 2048000 + 256000 + 1024000 = 3328000 kB = 3250 MB
    expect(result.disponibleMB).toBe(3250);
  });

  it("throws on invalid /proc/meminfo output", () => {
    expect(() => parseLinuxMemInfo("invalid")).toThrow();
    expect(() => parseLinuxMemInfo("")).toThrow();
  });
});

describe("calculateThreshold", () => {
  it("calculates 20% safety threshold correctly", () => {
    expect(calculateThreshold(16000)).toBe(3200); // 20% of 16000
    expect(calculateThreshold(8000)).toBe(1600);  // 20% of 8000
    expect(calculateThreshold(4000)).toBe(800);   // 20% of 4000
    expect(calculateThreshold(2000)).toBe(400);   // 20% of 2000
  });

  it("handles edge cases", () => {
    expect(calculateThreshold(0)).toBe(0);
    expect(calculateThreshold(100)).toBe(20);
  });
});

describe("getModelForRAM", () => {
  it("returns null when available RAM < 2GB", () => {
    const ramInfo: RAMInfo = {
      totalMB: 4096,
      disponibleMB: 1024, // 1GB
      umbralMB: 819,
      modeloRecomendado: null,
    };
    expect(getModelForRAM(ramInfo)).toBeNull();
  });

  it("returns bonsai-2b when available RAM >= 2GB and < 4GB", () => {
    const ramInfo: RAMInfo = {
      totalMB: 4096,
      disponibleMB: 2048, // 2GB
      umbralMB: 819,
      modeloRecomendado: "bonsai-2b",
    };
    expect(getModelForRAM(ramInfo)).toBe("bonsai-2b");

    const ramInfo2: RAMInfo = {
      totalMB: 4096,
      disponibleMB: 3072, // 3GB
      umbralMB: 819,
      modeloRecomendado: "bonsai-2b",
    };
    expect(getModelForRAM(ramInfo2)).toBe("bonsai-2b");
  });

  it("returns bonsai-4b when available RAM >= 4GB and < 8GB", () => {
    const ramInfo: RAMInfo = {
      totalMB: 8192,
      disponibleMB: 4096, // 4GB
      umbralMB: 1638,
      modeloRecomendado: "bonsai-4b",
    };
    expect(getModelForRAM(ramInfo)).toBe("bonsai-4b");

    const ramInfo2: RAMInfo = {
      totalMB: 8192,
      disponibleMB: 7168, // 7GB
      umbralMB: 1638,
      modeloRecomendado: "bonsai-4b",
    };
    expect(getModelForRAM(ramInfo2)).toBe("bonsai-4b");
  });

  it("returns bonsai-9b when available RAM >= 8GB and < 12GB", () => {
    const ramInfo: RAMInfo = {
      totalMB: 16384,
      disponibleMB: 8192, // 8GB
      umbralMB: 3276,
      modeloRecomendado: "bonsai-9b",
    };
    expect(getModelForRAM(ramInfo)).toBe("bonsai-9b");

    const ramInfo2: RAMInfo = {
      totalMB: 16384,
      disponibleMB: 11264, // 11GB
      umbralMB: 3276,
      modeloRecomendado: "bonsai-9b",
    };
    expect(getModelForRAM(ramInfo2)).toBe("bonsai-9b");
  });

  it("returns bonsai-27b when available RAM >= 12GB", () => {
    const ramInfo: RAMInfo = {
      totalMB: 32768,
      disponibleMB: 12288, // 12GB
      umbralMB: 6553,
      modeloRecomendado: "bonsai-27b",
    };
    expect(getModelForRAM(ramInfo)).toBe("bonsai-27b");

    const ramInfo2: RAMInfo = {
      totalMB: 65536,
      disponibleMB: 32768, // 32GB
      umbralMB: 13107,
      modeloRecomendado: "bonsai-27b",
    };
    expect(getModelForRAM(ramInfo2)).toBe("bonsai-27b");
  });
});

describe("getRAMInfo", () => {
  const originalPlatform = process.platform;

  beforeEach(() => {
    vi.resetModules();
  });

  afterEach(() => {
    Object.defineProperty(process, "platform", { value: originalPlatform });
  });

  it("returns RAMInfo with correct structure on macOS", async () => {
    Object.defineProperty(process, "platform", { value: "darwin" });

    // Mock child_process.execFile for vm_stat
    const { execFile } = await import("node:child_process");
    vi.mock("node:child_process", () => ({
      execFile: vi.fn((cmd, args, callback) => {
        if (cmd === "vm_stat") {
          callback(null, `Mach Virtual Memory Statistics: (page size of 4096 bytes)
Pages free:                               100000.
Pages active:                             200000.
Pages inactive:                           150000.
Pages speculative:                        10000.
Pages throttled:                          0.
Pages wired down:                         50000.
Pages purgeable:                          20000.`, "");
        }
      }),
    }));

    const result = await getRAMInfo();
    expect(result).toHaveProperty("totalMB");
    expect(result).toHaveProperty("disponibleMB");
    expect(result).toHaveProperty("umbralMB");
    expect(result).toHaveProperty("modeloRecomendado");
    expect(typeof result.totalMB).toBe("number");
    expect(typeof result.disponibleMB).toBe("number");
    expect(typeof result.umbralMB).toBe("number");
    expect(result.umbralMB).toBe(Math.floor(result.totalMB * 0.2));
    expect(result.modeloRecomendado === null || typeof result.modeloRecomendado === "string").toBe(true);
  });

  it("returns RAMInfo with correct structure on Linux", async () => {
    Object.defineProperty(process, "platform", { value: "linux" });

    const { readFile } = await import("node:fs/promises");
    vi.mock("node:fs/promises", () => ({
      readFile: vi.fn().mockResolvedValue(`MemTotal:       16384000 kB
MemFree:         4096000 kB
MemAvailable:    8192000 kB
Buffers:          512000 kB
Cached:          3072000 kB
SwapTotal:             0 kB
SwapFree:              0 kB`),
    }));

    const result = await getRAMInfo();
    expect(result).toHaveProperty("totalMB");
    expect(result).toHaveProperty("disponibleMB");
    expect(result).toHaveProperty("umbralMB");
    expect(result).toHaveProperty("modeloRecomendado");
    expect(result.totalMB).toBe(16000);
    expect(result.disponibleMB).toBe(8000);
    expect(result.umbralMB).toBe(3200);
    expect(result.modeloRecomendado).toBe("bonsai-9b");
  });

  it("throws on unsupported platform", async () => {
    Object.defineProperty(process, "platform", { value: "win32" });

    await expect(getRAMInfo()).rejects.toThrow(/plataforma no soportada/i);
  });

  it("handles command execution errors on macOS", async () => {
    Object.defineProperty(process, "platform", { value: "darwin" });

    vi.mock("node:child_process", () => ({
      execFile: vi.fn((cmd, args, callback) => {
        callback(new Error("command not found"), null, "");
      }),
    }));

    await expect(getRAMInfo()).rejects.toThrow();
  });

  it("handles file read errors on Linux", async () => {
    Object.defineProperty(process, "platform", { value: "linux" });

    vi.mock("node:fs/promises", () => ({
      readFile: vi.fn().mockRejectedValue(new Error("ENOENT")),
    }));

    await expect(getRAMInfo()).rejects.toThrow();
  });
});
