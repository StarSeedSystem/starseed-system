/**
 * Guía de acceso · pruebas de `guia-acceso.ts` (rescate RTAGF1023G).
 * Casos adaptados de la rama archivada `nube/40288124804` a la API de hoy.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  EVENTO_ABRIR_GUIA,
  ETIQUETA_SOLO_CUENTA,
  ORIGENES_GUIA,
  VENTANAS_ACCESO,
  Z_GUIA_HOY,
  Z_GUIA_SOBRE_ACCESO,
  abrirGuia,
  accionesDelPaso,
  modoGuia,
  type PeticionGuia,
  unirVistas,
  zGuia,
} from "../guia-acceso";

const RAIZ = process.cwd();
const leerRelativo = (ruta: string) => readFileSync(join(RAIZ, ruta), "utf8");
const fuenteAuroraGuia = leerRelativo("src/components/onboarding/aurora-guide.tsx");

function destinoQueCaptura(detalles: Array<Record<string, unknown>>): EventTarget {
  const objetivo = new EventTarget();
  objetivo.addEventListener(EVENTO_ABRIR_GUIA, (evento) => {
    const detalle = (evento as CustomEvent<Record<string, unknown>>).detail;
    detalles.push({ ...detalle });
  });
  return objetivo;
}

describe("guia-acceso", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("coincide con `OPEN_GUIDE_EVENT` de aurora-guide, leído del texto del archivo", () => {
    const declarado = /OPEN_GUIDE_EVENT\s*=\s*"([^"]+)"/.exec(fuenteAuroraGuia);
    expect(declarado, "aurora-guide declara su evento").toBeTruthy();
    const { EVENTO_ABRIR_GUIA: OPEN_GUIDE_EVENT_DE_AURORA } = { EVENTO_ABRIR_GUIA: declarado![1] };
    expect(OPEN_GUIDE_EVENT_DE_AURORA).toBe("starseed:open-guide");
    expect(EVENTO_ABRIR_GUIA).toBe(OPEN_GUIDE_EVENT_DE_AURORA);
  });

  it("la constante exportada vale exactamente la puerta de siempre", () => {
    expect(EVENTO_ABRIR_GUIA).toBe("starseed:open-guide");
  });

  it("sin dónde lanzar el evento devuelve false y no lanza", () => {
    vi.stubGlobal("window", undefined);
    expect(() => abrirGuia({ desde: "login" })).not.toThrow();
    expect(abrirGuia({ desde: "login" })).toBe(false);
  });

  it("despacha el evento de siempre con el detalle (desde y temaInicial)", () => {
    const detalles: Array<Record<string, unknown>> = [];
    const ventana = destinoQueCaptura(detalles);
    vi.stubGlobal("window", ventana);
    const ok = abrirGuia({ desde: "bienvenida", temaInicial: "malla" });
    vi.unstubAllGlobals();
    expect(ok).toBe(true);
    expect(detalles).toEqual([{ desde: "bienvenida", temaInicial: "malla" }]);
  });

  it("con origen y tema inicial", () => {
    const detalles: Array<Record<string, unknown>> = [];
    const ventana = destinoQueCaptura(detalles);
    vi.stubGlobal("window", ventana);
    const peticion: PeticionGuia = { desde: "bienvenida", temaInicial: "malla" };
    expect(abrirGuia(peticion)).toBe(true);
    expect(detalles).toEqual([{ desde: "bienvenida", temaInicial: "malla" }]);
  });

  it("sin tema inicial, el detalle lleva solo el origen", () => {
    const detalles: Array<Record<string, unknown>> = [];
    const ventana = destinoQueCaptura(detalles);
    expect(abrirGuia({ desde: "aviso" }, ventana)).toBe(true);
    expect(detalles).toEqual([{ desde: "aviso" }]);
  });

  it("si el navegador impide el despacho, devuelve false y no lanza", () => {
    const roto = {
      dispatchEvent() {
        throw new Error("sin permiso");
      },
    } as unknown as EventTarget;
    expect(() => abrirGuia({ desde: "boton" }, roto)).not.toThrow();
    expect(abrirGuia({ desde: "boton" }, roto)).toBe(false);
    expect(abrirGuia({ desde: "boton" }, null)).toBe(false);
  });

  it("sin temaInicial no viaja la clave (ni un undefined) y acepta un destino inyectado", () => {
    const detalles: Array<Record<string, unknown>> = [];
    const ventana = new EventTarget();
    ventana.addEventListener(EVENTO_ABRIR_GUIA, (e) => {
      detalles.push((e as CustomEvent).detail as Record<string, unknown>);
    });
    const ok = abrirGuia({ desde: "ajustes" }, ventana);
    expect(ok).toBe(true);
    expect(detalles).toEqual([{ desde: "ajustes" }]);
    expect(Object.keys(detalles[0])).toEqual(["desde"]);
  });
});

describe("modoGuia", () => {
  it("sesión → cuenta, sin sesión → invitado", () => {
    expect(modoGuia(true)).toBe("cuenta");
    expect(modoGuia(false)).toBe("invitado");
  });

  it("mientras no se sepa si hay sesión (null/undefined), no se le quita nada: solo un «no» claro es invitado (§6.3)", () => {
    expect(modoGuia(null)).toBe("cuenta");
    expect(modoGuia(undefined)).toBe("cuenta");
  });
});

describe("accionesDelPaso", () => {
  it("en invitado no hay «Ir» ni «Hazlo por mí»: la etiqueta honesta los reserva a la cuenta", () => {
    const paso = accionesDelPaso("invitado");
    expect(paso.puedeIr).toBe(false);
    expect(paso.puedeHazloPorMi).toBe(false);
    expect(paso.etiqueta).toBe("Disponible al entrar");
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

describe("zGuia", () => {
  it("la capa de acceso es 240, por encima de AuthGate (200) y la bienvenida (210)", () => {
    expect(Z_GUIA_SOBRE_ACCESO).toBe(240);
    expect(Z_GUIA_SOBRE_ACCESO).toBeGreaterThan(Z_GUIA_HOY);
  });

  it("las ventanas de acceso son login, bienvenida y aviso (§5)", () => {
    expect([...VENTANAS_ACCESO].sort()).toEqual(["aviso", "bienvenida", "login"]);
    for (const desde of VENTANAS_ACCESO) expect(ORIGENES_GUIA).toContain(desde);
  });

  it("desde cualquier ventana de acceso, pinta por encima de AuthGate y la bienvenida", () => {
    for (const desde of ["login", "bienvenida", "aviso"] as const) {
      expect(zGuia(desde, true)).toBe(Z_GUIA_SOBRE_ACCESO);
      expect(zGuia(desde, false)).toBe(Z_GUIA_SOBRE_ACCESO);
    }
  });

  it("sin sesión también, aunque se abra desde un botón o Ajustes", () => {
    expect(zGuia("boton", false)).toBe(Z_GUIA_SOBRE_ACCESO);
    expect(zGuia("ajustes", false)).toBe(Z_GUIA_SOBRE_ACCESO);
  });

  it("con sesión, abierta a mano o desde Ajustes, queda en su capa de HOY", () => {
    expect(zGuia("boton", true)).toBe(Z_GUIA_HOY);
    expect(zGuia("ajustes", true)).toBe(Z_GUIA_HOY);
  });

  it("con la sesión aún desconocida (null/undefined), también pinta por encima de todo (§6.3)", () => {
    expect(zGuia("ajustes", null)).toBe(Z_GUIA_SOBRE_ACCESO);
    expect(zGuia("boton", undefined)).toBe(Z_GUIA_SOBRE_ACCESO);
  });
});

describe("pureza del módulo", () => {
  it("guia-acceso.ts no importa node:*, ni Supabase, ni componentes, ni nada de valor en tiempo de ejecución", () => {
    const fuente = leerRelativo("src/lib/onboarding/guia-acceso.ts");
    expect(fuente).not.toMatch(/from\s+"node:/);
    expect(fuente).not.toMatch(/from\s+"(?!node:)[^"]*"/);
    expect(fuente).not.toContain("createClient");
    const deValor = fuente
      .split("\n")
      .filter((linea) => /^\s*import\s/.test(linea) && !/^\s*import\s+type\s/.test(linea));
    expect(deValor, "nada de valor: solo imports de tipo").toEqual([]);
  });
});