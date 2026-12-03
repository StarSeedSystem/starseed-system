/**
 * Guía de introducción · la puerta común `abrirGuia` y reglas del modo invitado
 * (§5 de `architecture/guias-introduccion.md`).
 * 
 * Módulo PURO, probado aquí en Node. El nombre del evento se compara leyendo el
 * TEXTO de `src/components/onboarding/aurora-guide.tsx`, sin importarlo (no se monta React).
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  EVENTO_ABRIR_GUIA,
  ETIQUETA_SOLO_CUENTA,
  abrirGuia,
  accionesDelPaso,
  modoGuia,
  unirVistas,
  zGuia,
  Z_GUIA_HOY,
  Z_GUIA_SOBRE_ACCESO,
  VENTANAS_ACCESO,
  ORIGENES_GUIA,
} from "../guia-acceso";

const leer = (ruta: string) => readFileSync(join(process.cwd(), ruta), "utf8");

/** El evento que el componente escucha, extraído de su código fuente (sin montarlo). */
const eventoDeAurora = /OPEN_GUIDE_EVENT\s*=\s*"([^"]+)"/.exec(
  leer("src/components/onboarding/aurora-guide.tsx"),
)?.[1];

/** Un destino capturador: guarda el detalle de cada evento sin difundirlo. */
const capturador = (detalles: Array<Record<string, unknown>>): EventTarget => {
  const objetivo = new EventTarget();
  objetivo.addEventListener(EVENTO_ABRIR_GUIA, (e) =>
    detalles.push((e as CustomEvent).detail as Record<string, unknown>));
  return objetivo;
};

describe("EVENTO_ABRIR_GUIA · la misma puerta que escucha la guía", () => {
  it("coincide con OPEN_GUIDE_EVENT de aurora-guide, leído de su texto", () => {
    expect(eventoDeAurora).toBe("starseed:open-guide");
    expect(EVENTO_ABRIR_GUIA).toBe(eventoDeAurora);
  });
});

describe("abrirGuia · la puerta única", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("sin window (SSR, Node) no lanza, no despacha nada y dice false", () => {
    expect(typeof window).toBe("undefined");
    expect(() => abrirGuia({ desde: "login" })).not.toThrow();
    expect(abrirGuia({ desde: "login" })).toBe(false);
  });

  it("despacha el evento con el detalle: origen y tema inicial", () => {
    const detalles: Array<Record<string, unknown>> = [];
    vi.stubGlobal("window", capturador(detalles));
    expect(abrirGuia({ desde: "bienvenida", temaInicial: "malla" })).toBe(true);
    expect(detalles).toEqual([{ desde: "bienvenida", temaInicial: "malla" }]);
  });

  it("sin tema inicial, el detalle lleva solo el origen", () => {
    const detalles: Array<Record<string, unknown>> = [];
    expect(abrirGuia({ desde: "aviso" }, capturador(detalles))).toBe(true);
    expect(detalles).toEqual([{ desde: "aviso" }]);
  });

  it("si el destino impide el despacho, devuelve false y no lanza", () => {
    const roto = {
      dispatchEvent() {
        throw new Error("sin permiso");
      },
    } as unknown as EventTarget;
    expect(() => abrirGuia({ desde: "boton" }, roto)).not.toThrow();
    expect(abrirGuia({ desde: "boton" }, roto)).toBe(false);
  });
});

describe("reglas de modo invitado (§5)", () => {
  describe("modoGuia", () => {
    it("sesión → cuenta, sin sesión → invitado, null/undefined → cuenta", () => {
      expect(modoGuia(true)).toBe("cuenta");
      expect(modoGuia(false)).toBe("invitado");
      expect(modoGuia(null)).toBe("cuenta");
      expect(modoGuia(undefined)).toBe("cuenta");
    });
  });

  describe("accionesDelPaso", () => {
    it("en invitado no hay «Ir» ni «Hazlo por mí»: la etiqueta honesta los reserva a la cuenta", () => {
      const paso = accionesDelPaso("invitado");
      expect(paso.puedeIr).toBe(false);
      expect(paso.puedeHazloPorMi).toBe(false);
      expect(paso.etiqueta).toBe(ETIQUETA_SOLO_CUENTA);
    });

    it("con cuenta, la guía de siempre: acciones reales y sin etiqueta sustituta", () => {
      expect(accionesDelPaso("cuenta")).toEqual({
        puedeIr: true,
        puedeHazloPorMi: true,
        etiqueta: null,
      });
    });
  });
});

describe("zGuia", () => {
  it("la capa de acceso es 240, por encima de AuthGate (200) y la bienvenida (210)", () => {
    expect(Z_GUIA_SOBRE_ACCESO).toBe(240);
    expect(Z_GUIA_SOBRE_ACCESO).toBeGreaterThan(Z_GUIA_HOY);
  });

  it("las ventanas de acceso son login, bienvenida y aviso (§5)", () => {
    expect([...VENTANAS_ACCESO].sort()).toEqual(["aviso", "bienvenida", "login"]);
    for (const desde of VENTANAS_ACCESO) expect(ORIGENES_GUIA).toContain(desde);
  });

  it("desde ventana de acceso o sin sesión, pinta por encima de todo", () => {
    for (const desde of ["login", "bienvenida", "aviso"] as const) {
      expect(zGuia(desde, true)).toBe(Z_GUIA_SOBRE_ACCESO);
      expect(zGuia(desde, false)).toBe(Z_GUIA_SOBRE_ACCESO);
    }
    expect(zGuia("boton", false)).toBe(Z_GUIA_SOBRE_ACCESO);
  });

  it("con sesión, fuera de ventana, pinta en su capa de HOY", () => {
    expect(zGuia("boton", true)).toBe(Z_GUIA_HOY);
    expect(zGuia("ajustes", true)).toBe(Z_GUIA_HOY);
  });
});

describe("unirVistas", () => {
  it("lo visto como invitado se une a la marca de la cuenta sin perder nada ni repetir", () => {
    expect(unirVistas(["malla", "proto"], ["proto", "genesis"])).toEqual([
      "proto",
      "genesis",
      "malla",
    ]);
  });

  it("acepta marcas que aún no existen sin romper", () => {
    expect(unirVistas(null, undefined)).toEqual([]);
    expect(unirVistas(["malla"], null)).toEqual(["malla"]);
  });
});

describe("pureza · módulo sin Node, sin Supabase, sin componentes", () => {
  it("ningún import de valor en tiempo de ejecución", () => {
    const fuente = leer("src/lib/onboarding/guia-acceso.ts");
    expect(fuente).not.toMatch(/(from\s+"node:|createClient|from\s+"@\/components)/);
    const deValor = fuente
      .split("\n")
      .filter((l) => /^\s*import\s/.test(l) && !/^\s*import\s+type\s/.test(l));
    expect(deValor, "solo imports de tipo").toEqual([]);
  });
});
