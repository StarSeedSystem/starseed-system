import { describe, it, expect } from "vitest";
import {
  HERRAMIENTAS_DISENO_ABIERTO,
  SUPERFICIES_CREATIVAS,
  FORMATOS_CREATIVOS,
  herramientasParaSuperficie,
  herramientasParaFormato,
} from "../puente-herramientas-creativas";
import { CATALOGO_PROTOMOLECULA } from "@/lib/protomolecula/catalogo-herramientas";

const IDS_HERRAMIENTA = HERRAMIENTAS_DISENO_ABIERTO.map((h) => h.id);

describe("Puente puro entre formatos creativos y herramientas abiertas", () => {
  it("el catálogo reúne las 13 herramientas con id único", () => {
    expect(HERRAMIENTAS_DISENO_ABIERTO.length).toBe(13);
    expect(new Set(IDS_HERRAMIENTA).size).toBe(IDS_HERRAMIENTA.length);
  });

  it("cada id del puente existe en el catálogo de la Protomolécula", () => {
    const idsProto = new Set(CATALOGO_PROTOMOLECULA.map((h) => h.id));
    for (const id of IDS_HERRAMIENTA) {
      expect(idsProto.has(id), `el id ${id} no está en Protomolécula`).toBe(true);
    }
  });

  it("toda herramienta declara al menos un formato y una superficie válidos", () => {
    for (const h of HERRAMIENTAS_DISENO_ABIERTO) {
      expect(h.formatos.length, `formatos de ${h.id}`).toBeGreaterThan(0);
      expect(h.superficies.length, `superficies de ${h.id}`).toBeGreaterThan(0);
      for (const f of h.formatos) expect(FORMATOS_CREATIVOS).toContain(f);
      for (const s of h.superficies) expect(SUPERFICIES_CREATIVAS).toContain(s);
    }
  });

  it("herramientasParaSuperficie solo devuelve herramientas que declaran esa superficie", () => {
    for (const s of SUPERFICIES_CREATIVAS) {
      const resultado = herramientasParaSuperficie(s);
      expect(resultado.length, `ninguna herramienta para la superficie ${s}`).toBeGreaterThan(0);
      for (const h of resultado) expect(h.superficies).toContain(s);
    }
  });

  it("herramientasParaFormato solo devuelve herramientas que declaran ese formato", () => {
    for (const f of FORMATOS_CREATIVOS) {
      const resultado = herramientasParaFormato(f);
      expect(resultado.length, `ninguna herramienta para el formato ${f}`).toBeGreaterThan(0);
      for (const h of resultado) expect(h.formatos).toContain(f);
    }
  });

  it("herramientasParaFormato('pizarra') devuelve tldraw y Excalidraw", () => {
    const ids = herramientasParaFormato("pizarra").map((h) => h.id).sort();
    expect(ids).toEqual(["excalidraw", "tldraw"]);
  });
});