// Pruebas de las fichas instalables de Higgsfield CLI y Blender (HGF1129H).
// Comprueban el catálogo como datos puros: sin red, sin disco y sin lanzar el CLI.

import { describe, expect, it } from "vitest";
import { allPackages, findPackage } from "../packages";

const ID_HIGGSFIELD = "iatool-higgsfield-cli";
const ID_BLENDER = "iatool-blender";

type Plataforma = Record<string, unknown>;

function payloadDe(id: string): Record<string, unknown> {
  const paquete = findPackage(id);
  expect(paquete, `falta la ficha ${id}`).toBeDefined();
  return paquete!.payload;
}

function plataformasDe(id: string): Plataforma[] {
  const plataformas = payloadDe(id).plataformas;
  expect(Array.isArray(plataformas), `la ficha ${id} no declara plataformas`).toBe(true);
  return plataformas as Plataforma[];
}

describe("Biblioteca · Higgsfield CLI instalable en cualquier medio", () => {
  it("la ficha existe como herramienta gratuita y apunta al CLI oficial", () => {
    const paquete = findPackage(ID_HIGGSFIELD);
    expect(paquete).toBeDefined();
    expect(paquete?.kind).toBe("tool");
    expect(paquete?.free).toBe(true);
    expect(paquete?.version).toBe("1.2.2");
    expect(paquete?.payload.externalUrl).toBe("https://github.com/higgsfield-ai/cli");
    expect(paquete?.payload.npm).toBe("@higgsfield/cli");
    expect(String(paquete?.payload.categoria)).toBe("produccion");
  });

  it("declara macOS, Linux y Windows en x64 y arm64", () => {
    const pares = new Set(plataformasDe(ID_HIGGSFIELD).map((p) => `${p.os}:${p.arch}`));
    expect(pares).toEqual(new Set([
      "macos:x64",
      "macos:arm64",
      "linux:x64",
      "linux:arm64",
      "windows:x64",
      "windows:arm64",
    ]));
  });

  it("cada binario sigue el patrón hf_<v>_<os>_<arch>.tar.gz", () => {
    const patron = /^hf_1\.2\.2_(macos|linux|windows)_(x64|arm64)\.tar\.gz$/;
    for (const p of plataformasDe(ID_HIGGSFIELD)) {
      expect(String(p.binario), `binario de ${p.os}/${p.arch}`).toMatch(patron);
    }
  });

  it("instala por npm o por binario y verifica el sha256 de checksums.json", () => {
    const instalacion = payloadDe(ID_HIGGSFIELD).instalacion as Record<string, unknown>;
    expect(instalacion).toBeDefined();
    expect(String(instalacion.npm)).toContain("@higgsfield/cli");
    expect(String(instalacion.binario)).toMatch(/hf_.*\.tar\.gz/);
    expect(String(instalacion.checksums)).toMatch(/checksums\.json/);
    expect(String(instalacion.checksums)).toMatch(/sha256/i);
  });

  it("tras instalar deja la guardia, el inicio de sesión y el workspace", () => {
    const payload = payloadDe(ID_HIGGSFIELD);
    expect(String(payload.guardia)).toMatch(/higgsfield-guardia\.sh/);
    expect(String(payload.auth)).toMatch(/auth login/);
    expect(String(payload.auth)).toMatch(/8765/);
    expect(String(payload.workspace)).toMatch(/workspace set/);
    expect(String(payload.instaladorNodo)).toBe("scripts/puente/instalar_higgsfield.py");
  });

  it("avisa que gastar créditos requiere la aprobación de Maggasukha", () => {
    const aviso = String(payloadDe(ID_HIGGSFIELD).aviso);
    expect(aviso).toMatch(/créditos/i);
    expect(aviso).toMatch(/Maggasukha/);
    expect(aviso).toMatch(/aprobación/i);
  });
});

describe("Biblioteca · Blender gratis y GPL, enlazado a Poly Haven", () => {
  it("la ficha instalable existe, es gratuita y declara la GPL", () => {
    const paquete = findPackage(ID_BLENDER);
    expect(paquete).toBeDefined();
    expect(paquete?.kind).toBe("tool");
    expect(paquete?.free).toBe(true);
    const licencia = String(paquete?.payload.licencia);
    expect(licencia).toMatch(/GPL/);
    expect(licencia).toMatch(/3\.0/);
  });

  it("enlaza Poly Haven como fuente CC0 de texturas, HDRI, modelos y escenarios", () => {
    const payload = payloadDe(ID_BLENDER);
    expect(payload.polyhavenUrl).toBe("https://polyhaven.com");
    const polyhaven = payload.polyhaven as Record<string, unknown>;
    expect(polyhaven).toBeDefined();
    expect(String(polyhaven.licencia)).toMatch(/CC0/);
    expect(String(polyhaven.uso)).toMatch(/HDRI/i);
    expect(String(polyhaven.uso)).toMatch(/texturas/i);
  });

  it("declara los seis medios y su instalador por nodo", () => {
    const pares = new Set(plataformasDe(ID_BLENDER).map((p) => `${p.os}:${p.arch}`));
    expect(pares.size).toBe(6);
    expect(payloadDe(ID_BLENDER).instaladorNodo).toBe("scripts/puente/instalar_blender_nodo.py");
  });
});

describe("Biblioteca · las fichas nuevas no duplican ids", () => {
  it("cada id aparece una sola vez en todo el catálogo", () => {
    const ids = allPackages().map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.filter((id) => id === ID_HIGGSFIELD)).toHaveLength(1);
    expect(ids.filter((id) => id === ID_BLENDER)).toHaveLength(1);
  });
});
