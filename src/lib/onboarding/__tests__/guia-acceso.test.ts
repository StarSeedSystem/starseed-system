/**
 * GUI1021I (Ola 1021G, §5 de architecture/guias-introduccion.md) — puerta
 * común `abrirGuia` y reglas del modo invitado. Todo son funciones puras: la
 * coincidencia del evento se comprueba LEYENDO el texto de
 * `aurora-guide.tsx` (sin importarlo, para no tirar el componente al grafo de
 * la prueba) y el despacho se comprueba con un `EventTarget` de verdad como
 * `window` (sin jsdom, sin archivos del navegador).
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
  unirVistas,
  zGuia,
} from "../guia-acceso";

const RAIZ = join(__dirname, "..", "..", "..", "..");
const leer = (ruta: string) => readFileSync(join(RAIZ, ruta), "utf-8");

/** El texto de la guía (leído, sin importarla: no se monta React en la prueba). */
const TEXTO_AURORA = leer("src/components/onboarding/aurora-guide.tsx");

const VALOR_AURORA = /OPEN_GUIDE_EVENT\s*=\s*"([^"]+)"/.exec(TEXTO_AURORA)?.[1];
const VALOR_MODULO = /EVENTO_ABRIR_GUIA\s*=\s*"([^"]+)"/.exec(
  leer("src/lib/onboarding/guia-acceso.ts"),
)?.[1];

describe("EVENTO_ABRIR_GUIA", () => {
  it("es la misma puerta que OPEN_GUIDE_EVENT de aurora-guide (leído del texto, sin importarlo)", () => {
    expect(VALOR_AURORA).toBe("starseed:open-guide");
    expect(VALOR_MODULO).toBe(VALOR_AURORA);
  });

  it("la constante exportada vale exactamente la puerta de siempre", () => {
    expect(EVENTO_ABRIR_GUIA).toBe("starseed:open-guide");
    expect(EVENTO_ABRIR_GUIA).toBe(VALOR_MODULO);
  });
});

describe("abrirGuia", () => {
  it("sin window (SSR, Node) no lanza y no despacha nada", () => {
    expect(typeof window).toBe("undefined");
    expect(() => abrirGuia({ desde: "login" })).not.toThrow();
    expect(abrirGuia({ desde: "login" })).toBe(false);
  });

  it("despacha el evento de siempre con el detalle (desde y temaInicial)", () => {
    const recibidas: string[] = [];
    const detalles: Array<Record<string, unknown>> = [];
    const ventana = new EventTarget();
    ventana.addEventListener(EVENTO_ABRIR_GUIA, (e) => {
      recibidas.push(e.type);
      detalles.push((e as CustomEvent).detail as Record<string, unknown>);
    });
    vi.stubGlobal("window", ventana);
    const ok = abrirGuia({ desde: "bienvenida", temaInicial: "malla" });
    vi.unstubAllGlobals();
    expect(ok).toBe(true);
    expect(recibidas).toEqual(["starseed:open-guide"]);
    expect(detalles).toEqual([{ desde: "bienvenida", temaInicial: "malla" }]);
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

  afterEach(() => {
    vi.unstubAllGlobals();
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

  it("la etiqueta es la misma en cualquier paso y solo la hay en modo invitado", () => {
    expect(ETIQUETA_SOLO_CUENTA).toBe("Disponible al entrar");
    expect(accionesDelPaso("invitado").etiqueta).toBe(ETIQUETA_SOLO_CUENTA);
    expect(accionesDelPaso("cuenta").etiqueta).toBeNull();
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

  it("los orígenes son los cinco de §5: login, bienvenida, ajustes, aviso y botón", () => {
    expect([...ORIGENES_GUIA]).toEqual(["login", "bienvenida", "ajustes", "aviso", "boton"]);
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

  it("nunca inventa una capa: solo la de hoy (95) o la de acceso (240)", () => {
    for (const desde of ORIGENES_GUIA) {
      for (const sesion of [true, false, null, undefined]) {
        expect([Z_GUIA_HOY, Z_GUIA_SOBRE_ACCESO]).toContain(zGuia(desde, sesion));
      }
    }
  });
});

describe("unirVistas", () => {
  it("lo visto como invitado se une a la marca de la cuenta sin perder nada ni repetir", () => {
    expect(unirVistas(["malla", "protomolecula"], ["protomolecula", "genesis"])).toEqual([
      "protomolecula",
      "genesis",
      "malla",
    ]);
  });

  it("no pierde ninguna marca: unión de lo de la cuenta y lo local", () => {
    const cuenta = ["protomolecula", "genesis"];
    const local = ["malla", "protomolecula"];
    const unidas = unirVistas(local, cuenta);
    for (const vista of [...cuenta, ...local]) expect(unidas).toContain(vista);
    expect(unidas.length).toBe(new Set([...cuenta, ...local]).size);
  });

  it("soporta listas vacías, huecos y espacios (idempotente)", () => {
    expect(unirVistas([], [])).toEqual([]);
    expect(unirVistas([" genesis "], [null as unknown as string, "genesis"])).toEqual(["genesis"]);
    const contado = unirVistas([Z_GUIA_HOY, Z_GUIA_SOBRE_ACCESO].map(String), []);
    const otraVez = unirVistas(contado, contado);
    expect(otraVez).toEqual(contado);
  });

  it("acepta marcas que aún no existen (null/undefined) sin romper ni perder", () => {
    expect(unirVistas(null, undefined)).toEqual([]);
    expect(unirVistas(["malla"], null)).toEqual(["malla"]);
    expect(unirVistas(null, ["genesis"])).toEqual(["genesis"]);
  });

  it("no muta las listas que recibe", () => {
    const local = ["malla", "malla"];
    const cuenta = ["genesis"];
    unirVistas(local, cuenta);
    expect(local).toEqual(["malla", "malla"]);
    expect(cuenta).toEqual(["genesis"]);
  });
});

describe("las reglas viven en un solo sitio", () => {
  it("la guía de Aurora usa el modo, las acciones y la capa que decide este módulo", () => {
    expect(TEXTO_AURORA).toContain('from "@/lib/onboarding/guia-acceso"');
    expect(TEXTO_AURORA).toMatch(/modoGuia\(/);
    expect(TEXTO_AURORA).toMatch(/accionesDelPaso\(/);
    expect(TEXTO_AURORA).toMatch(/zGuia\(/);
  });
});

describe("pureza del módulo", () => {
  it("guia-acceso.ts no importa node:*, ni Supabase, ni componentes, ni nada de valor en tiempo de ejecución", () => {
    const fuente = leer("src/lib/onboarding/guia-acceso.ts");
    expect(fuente).not.toMatch(/from\s+"node:/);
    expect(fuente).not.toMatch(/from\s+"(?!node:)[^"]*"/);
    expect(fuente).not.toContain("createClient");
    const deValor = fuente
      .split("\n")
      .filter((linea) => /^\s*import\s/.test(linea) && !/^\s*import\s+type\s/.test(linea));
    expect(deValor, "nada de valor: solo imports de tipo").toEqual([]);
  });

  it("la puerta no guarda estado ni toca el rito: solo emite el evento (nadie queda en bucle)", () => {
    const fuente = leer("src/lib/onboarding/guia-acceso.ts");
    expect(fuente).not.toMatch(/localStorage|sessionStorage|document\.|onboarding_state/);
  });
});
