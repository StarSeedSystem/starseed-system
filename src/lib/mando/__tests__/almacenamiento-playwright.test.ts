/**
 * La caché `ms-playwright` es el navegador de Lemo-Opuscar y otros renders:
 * se ve en la lista, pero marcada como no segura, y nunca se borra por id.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mkdir, mkdtemp, rm, stat } from "node:fs/promises";
import os, { tmpdir } from "node:os";
import path from "node:path";

import { limpiarRegenerables, medirRegenerables } from "../almacenamiento";

let casa: string;
let navegadores: string;

beforeEach(async () => {
    casa = await mkdtemp(path.join(tmpdir(), "almacen-playwright-"));
    navegadores = path.join(casa, "Library", "Caches", "ms-playwright");
    await mkdir(navegadores, { recursive: true });
    vi.spyOn(os, "homedir").mockReturnValue(casa);
});

afterEach(async () => {
    vi.restoreAllMocks();
    await rm(casa, { recursive: true, force: true });
});

describe("navegadores de Playwright", () => {
    it("se listan con seguro:false y el motivo", async () => {
        const entrada = (await medirRegenerables(casa)).find((r) => r.id === "playwright");
        expect(entrada?.seguro).toBe(false);
        expect(entrada?.descripcion).toContain("Lemo-Opuscar");
    });

    it("limpiarRegenerables no los borra aunque se pidan", async () => {
        const r = await limpiarRegenerables(["playwright"]);
        expect(r.ok).toBe(false);
        expect(r.limpiados).toEqual([]);
        expect((await stat(navegadores)).isDirectory()).toBe(true);
    });
});
