// @vitest-environment node
/**
 * FOR1221A · Los ajustes del control directo viajan con la cuenta (y nunca llevan claves).
 */
import { describe, expect, it } from "vitest";
import { SYNCED_KEYS, isNeverSyncedKey } from "@/lib/settings-sync";
import { isSyncedKey } from "@/lib/sync/realtime-sync";
import { CLAVE_AJUSTES_CONTROL, ajustesPorDefecto } from "../perfil";

describe("ajustes del control directo · sincronía de cuenta", () => {
  it("la clave está en la lista sincronizada y no en la de nunca", () => {
    expect((SYNCED_KEYS as readonly string[]).includes(CLAVE_AJUSTES_CONTROL)).toBe(true);
    expect(isSyncedKey(CLAVE_AJUSTES_CONTROL)).toBe(true);
    expect(isNeverSyncedKey(CLAVE_AJUSTES_CONTROL)).toBe(false);
  });
  it("lo que viaja no tiene campos con forma de secreto", () => {
    const claves = JSON.stringify(ajustesPorDefecto()).match(/"([^"]+)":/g) ?? [];
    expect(claves.some((k) => /key|token|secret|password|clave/i.test(k))).toBe(false);
  });
});
