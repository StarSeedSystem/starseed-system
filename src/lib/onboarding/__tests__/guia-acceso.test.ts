<<<<<<< HEAD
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

=======
// GUI1021I · puerta común `abrirGuia` y reglas del modo invitado. El evento se
// compara leyendo el texto de `aurora-guide.tsx` (sin importar el componente).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { EVENTO_ABRIR_GUIA, ETIQUETA_SOLO_CUENTA, Z_GUIA_HOY, Z_GUIA_SOBRE_ACCESO } from "../guia-acceso";
import { abrirGuia, accionesDelPaso, modoGuia, unirVistas, zGuia } from "../guia-acceso";

const leer = (ruta: string) => readFileSync(join(process.cwd(), ruta), "utf-8");
>>>>>>> e05ea6e20 (salvavidas · GUI1021Id-d1: trabajo del agente antes de las puertas (tsc / vitest))
const VALOR_AURORA = /OPEN_GUIDE_EVENT\s*=\s*"([^"]+)"/.exec(
  leer("src/components/onboarding/aurora-guide.tsx"),
)?.[1];
const VALOR_MODULO = /EVENTO_ABRIR_GUIA\s*=\s*"([^"]+)"/.exec(
  leer("src/lib/onboarding/guia-acceso.ts"),
)?.[1];

describe("EVENTO_ABRIR_GUIA", () => {
<<<<<<< HEAD
  it("es la misma puerta que OPEN_GUIDE_EVENT de aurora-guide (leído del texto, sin importarlo)", () => {
    expect(VALOR_AURORA).toBe("starseed:open-guide");
    expect(VALOR_MODULO).toBe(VALOR_AURORA);
  });

  it("la constante exportada vale exactamente la puerta de siempre", () => {
    expect(EVENTO_ABRIR_GUIA).toBe("starseed:open-guide");
    expect(EVENTO_ABRIR_GUIA).toBe(VALOR_MODULO);
  });
=======
  it("es la misma puerta que OPEN_GUIDE_EVENT de aurora-guide", () => {
    expect(VALOR_AURORA).toBe("starseed:open-guide");
    expect(VALOR_MODULO).toBe(VALOR_AURORA);
  });
>>>>>>> e05ea6e20 (salvavidas · GUI1021Id-d1: trabajo del agente antes de las puertas (tsc / vitest))
});

describe("abrirGuia", () => {
  it("sin window (SSR, Node) no lanza y no despacha nada", () => {
    expect(typeof window).toBe("undefined");
    expect(() => abrirGuia({ desde: "login" })).not.toThrow();
    expect(abrirGuia({ desde: "login" })).toBe(false);
  });

  it("despacha el evento de siempre con el detalle (desde y temaInicial)", () => {
<<<<<<< HEAD
    const recibidas: string[] = [];
    const detalles: Array<Record<string, unknown>> = [];
    const ventana = new EventTarget();
    ventana.addEventListener(EVENTO_ABRIR_GUIA, (e) => {
      recibidas.push(e.type);
      detalles.push((e as CustomEvent).detail as Record<string, unknown>);
    });
=======
    const detalles: Array<Record<string, unknown>> = [];
    const ventana = new EventTarget();
    ventana.addEventListener(EVENTO_ABRIR_GUIA, (e) =>
      detalles.push((e as CustomEvent).detail as Record<string, unknown>));
>>>>>>> e05ea6e20 (salvavidas · GUI1021Id-d1: trabajo del agente antes de las puertas (tsc / vitest))
    vi.stubGlobal("window", ventana);
    const ok = abrirGuia({ desde: "bienvenida", temaInicial: "malla" });
    vi.unstubAllGlobals();
    expect(ok).toBe(true);
<<<<<<< HEAD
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
=======
    expect(detalles).toEqual([{ desde: "bienvenida", temaInicial: "malla" }]);
  });

  it("sin tema inicial, el detalle lleva solo el origen", () => {
    const detalles: Array<Record<string, unknown>> = [];
    const ventana = new EventTarget();
    ventana.addEventListener(EVENTO_ABRIR_GUIA, (e) =>
      detalles.push((e as CustomEvent).detail as Record<string, unknown>));
    expect(abrirGuia({ desde: "aviso" }, ventana)).toBe(true);
    expect(detalles).toEqual([{ desde: "aviso" }]);
  });

  afterEach(() => vi.unstubAllGlobals());
>>>>>>> e05ea6e20 (salvavidas · GUI1021Id-d1: trabajo del agente antes de las puertas (tsc / vitest))
});

describe("modoGuia", () => {
  it("sesión → cuenta, sin sesión → invitado", () => {
    expect(modoGuia(true)).toBe("cuenta");
    expect(modoGuia(false)).toBe("invitado");
  });
});

describe("accionesDelPaso", () => {
<<<<<<< HEAD
  it("en invitado no hay «Ir» ni «Hazlo por mí»: la etiqueta honesta los reserva a la cuenta", () => {
=======
  it("en invitado no hay «Ir» ni «Hazlo por mí»: la etiqueta honesta los reserva", () => {
>>>>>>> e05ea6e20 (salvavidas · GUI1021Id-d1: trabajo del agente antes de las puertas (tsc / vitest))
    const paso = accionesDelPaso("invitado");
    expect(paso.puedeIr).toBe(false);
    expect(paso.puedeHazloPorMi).toBe(false);
    expect(paso.etiqueta).toBe("Disponible al entrar");
    expect(paso.etiqueta).toBe(ETIQUETA_SOLO_CUENTA);
  });

<<<<<<< HEAD
  it("con cuenta, la guía de siempre: acciones reales y sin etiqueta sustituta", () => {
    expect(accionesDelPaso("cuenta")).toEqual({
      puedeIr: true,
      puedeHazloPorMi: true,
      etiqueta: null,
    });
=======
  it("con cuenta, acciones reales y sin etiqueta sustituta", () => {
    expect(accionesDelPaso("cuenta")).toEqual({ puedeIr: true, puedeHazloPorMi: true, etiqueta: null });
>>>>>>> e05ea6e20 (salvavidas · GUI1021Id-d1: trabajo del agente antes de las puertas (tsc / vitest))
  });
});

describe("zGuia", () => {
<<<<<<< HEAD
  it("la capa de acceso es 240, por encima de AuthGate (200) y la bienvenida (210)", () => {
    expect(Z_GUIA_SOBRE_ACCESO).toBe(240);
    expect(Z_GUIA_SOBRE_ACCESO).toBeGreaterThan(Z_GUIA_HOY);
  });

  it("las ventanas de acceso son login, bienvenida y aviso (§5)", () => {
    expect([...VENTANAS_ACCESO].sort()).toEqual(["aviso", "bienvenida", "login"]);
    for (const desde of VENTANAS_ACCESO) expect(ORIGENES_GUIA).toContain(desde);
  });

  it("desde cualquier ventana de acceso, pinta por encima de AuthGate y la bienvenida", () => {
=======
  it("desde una ventana de acceso pinta por encima, con o sin sesión", () => {
>>>>>>> e05ea6e20 (salvavidas · GUI1021Id-d1: trabajo del agente antes de las puertas (tsc / vitest))
    for (const desde of ["login", "bienvenida", "aviso"] as const) {
      expect(zGuia(desde, true)).toBe(Z_GUIA_SOBRE_ACCESO);
      expect(zGuia(desde, false)).toBe(Z_GUIA_SOBRE_ACCESO);
    }
  });

<<<<<<< HEAD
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

describe("modo desconocido", () => {
  it("mientras no se sepa si hay sesión (null/undefined), no se le quita nada: solo un «no» claro es invitado (§6.3)", () => {
    expect(modoGuia(null)).toBe("cuenta");
    expect(modoGuia(undefined)).toBe("cuenta");
  });
});

describe("unirVistas", () => {
  it("lo visto como invitado se une a la marca de la cuenta sin perder nada ni repetir", () => {
=======
  it("sin sesión también desde botón o Ajustes; con sesión, capa de hoy", () => {
    expect(zGuia("boton", false)).toBe(Z_GUIA_SOBRE_ACCESO);
    expect(zGuia("ajustes", false)).toBe(Z_GUIA_SOBRE_ACCESO);
    expect(zGuia("boton", true)).toBe(Z_GUIA_HOY);
    expect(zGuia("ajustes", true)).toBe(Z_GUIA_HOY);
  });
});

describe("unirVistas", () => {
  it("lo visto como invitado se une a la marca de la cuenta sin perder ni repetir", () => {
>>>>>>> e05ea6e20 (salvavidas · GUI1021Id-d1: trabajo del agente antes de las puertas (tsc / vitest))
    expect(unirVistas(["malla", "protomolecula"], ["protomolecula", "genesis"])).toEqual([
      "protomolecula",
      "genesis",
      "malla",
    ]);
  });

  it("soporta listas vacías, huecos y espacios (idempotente)", () => {
    expect(unirVistas([], [])).toEqual([]);
    expect(unirVistas([" genesis "], [null as unknown as string, "genesis"])).toEqual(["genesis"]);
<<<<<<< HEAD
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
=======
    const contado = unirVistas(["malla", "genesis"], ["genesis"]);
    expect(unirVistas(contado, contado)).toEqual(contado);
>>>>>>> e05ea6e20 (salvavidas · GUI1021Id-d1: trabajo del agente antes de las puertas (tsc / vitest))
  });
});

describe("pureza del módulo", () => {
<<<<<<< HEAD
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
});


=======
  it("no importa node:*, ni Supabase, ni componentes; solo tipos puros", () => {
    const fuente = leer("src/lib/onboarding/guia-acceso.ts");
    expect(fuente).not.toMatch(/from\s+"node:/);
    expect(fuente).not.toContain("createClient");
    expect(fuente).not.toMatch(/from\s+"@\/components\//);
    const deValor = fuente
      .split("\n")
      .filter((l) => /^\s*import\s/.test(l) && !/^\s*import\s+type\s/.test(l));
    expect(deValor).toEqual([]);
  });
});
>>>>>>> e05ea6e20 (salvavidas · GUI1021Id-d1: trabajo del agente antes de las puertas (tsc / vitest))
