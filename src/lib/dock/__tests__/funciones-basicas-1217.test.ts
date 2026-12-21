// Pruebas del módulo de funciones básicas del dock (Ola 1217b).
// Cubre: valores por defecto, validación de carga/guardado y movimiento entre zonas.
import { describe, it, expect } from "vitest";
import {
  CATALOGO_FUNCIONES_BASICAS,
  CONFIG_DEFAULTS,
  FUNCIONES_DEFAULTS_VERSION,
  normalizarConfigFunciones,
  parseFuncionesPayload,
  toFuncionesPayload,
  moverFuncion,
  reordenarFuncion,
  toggleVisible,
  setIconoPersonalizado,
  getIconoEfectivo,
  getFuncionesZona,
  type ConfigFuncionBasica,
  type AccionBasica,
} from "../funciones-basicas";

describe("catálogo de funciones básicas · forma", () => {
  it("tiene las 11 acciones definidas en el contrato", () => {
    expect(CATALOGO_FUNCIONES_BASICAS).toHaveLength(11);
    const ids = CATALOGO_FUNCIONES_BASICAS.map((f) => f.id);
    expect(new Set(ids).size).toBe(11);
    expect(ids).toEqual([
      "atras",
      "adelante",
      "deshacer",
      "rehacer",
      "portapapeles",
      "editor",
      "control-directo",
      "captura",
      "buscar",
      "nota-rapida",
      "cursor",
    ]);
  });

  it("cada entrada tiene etiqueta, icono de lucide y acción coincidente", () => {
    for (const f of CATALOGO_FUNCIONES_BASICAS) {
      expect(f.etiqueta.trim().length).toBeGreaterThan(1);
      expect(f.icono).toMatch(/^[A-Z][A-Za-z0-9]+$/); // nombre de componente Lucide
      expect(f.accion).toBe(f.id);
    }
  });

  it("no usa el nombre viejo del producto (guardia nombre-genesis)", () => {
    const VIEJO = ["Man", "do"].join("");
    const NOMBRE_VIEJO = new RegExp(`(?:Puente de|Centro de) ${VIEJO}|\\b${VIEJO}\\b`);
    for (const f of CATALOGO_FUNCIONES_BASICAS) {
      expect(f.etiqueta).not.toMatch(NOMBRE_VIEJO);
    }
  });
});

describe("configuración por defecto (CONFIG_DEFAULTS)", () => {
  it("tiene una entrada por cada acción del catálogo", () => {
    expect(CONFIG_DEFAULTS).toHaveLength(11);
    const ids = CONFIG_DEFAULTS.map((c) => c.id);
    expect(new Set(ids).size).toBe(11);
  });

  it("atrás, deshacer, rehacer, portapapeles y editor están visibles y en zona izquierda", () => {
    const basicasIzq = ["atras", "deshacer", "rehacer", "portapapeles", "editor"];
    for (const id of basicasIzq) {
      const cfg = CONFIG_DEFAULTS.find((c) => c.id === id);
      expect(cfg, `falta ${id}`).toBeDefined();
      expect(cfg!.visible).toBe(true);
      expect(cfg!.zona).toBe("izquierda");
    }
  });

  it("el orden en izquierda es secuencial 0..4 (solo visibles)", () => {
    const izquierda = CONFIG_DEFAULTS.filter((c) => c.zona === "izquierda" && c.visible).sort((a, b) => a.orden - b.orden);
    expect(izquierda.map((c) => c.orden)).toEqual([0, 1, 2, 3, 4]);
  });

  it("adelante está apagada en izquierda, control-directo en centro, captura/buscar/nota-rapida en derecha", () => {
    const adel = CONFIG_DEFAULTS.find((c) => c.id === "adelante")!;
    expect(adel.visible).toBe(false);
    expect(adel.zona).toBe("izquierda");

    const cd = CONFIG_DEFAULTS.find((c) => c.id === "control-directo")!;
    expect(cd.visible).toBe(false);
    expect(cd.zona).toBe("centro");

    for (const id of ["captura", "buscar", "nota-rapida"]) {
      const c = CONFIG_DEFAULTS.find((x) => x.id === id)!;
      expect(c.visible).toBe(false);
      expect(c.zona).toBe("derecha");
    }
  });
});

describe("parseFuncionesPayload", () => {
  it("devuelve config null y version 0 ante entrada inválida", () => {
    expect(parseFuncionesPayload(null)).toEqual({ config: null, version: 0 });
    expect(parseFuncionesPayload("no-json")).toEqual({ config: null, version: 0 });
    expect(parseFuncionesPayload({})).toEqual({ config: null, version: 0 });
    expect(parseFuncionesPayload({ version: 1, funciones: "no-array" })).toEqual({ config: null, version: 0 });
  });

  it("entiende el sobre versionado válido", () => {
    const payload = { version: FUNCIONES_DEFAULTS_VERSION, funciones: CONFIG_DEFAULTS };
    const r = parseFuncionesPayload(payload);
    expect(r.version).toBe(FUNCIONES_DEFAULTS_VERSION);
    expect(r.config).toHaveLength(11);
  });

  it("rechaza items con campos inválidos", () => {
    const malo = { version: 1, funciones: [{ id: "atras", visible: "sí", zona: "izquierda", orden: 0 }] };
    expect(parseFuncionesPayload(malo).config).toBeNull();
  });
});

describe("normalizarConfigFunciones · payload sin versionar o viejo", () => {
  it("devuelve defaults clonados si no hay config guardada", () => {
    const r = normalizarConfigFunciones(null);
    expect(r.hadConfig).toBe(false);
    expect(r.changed).toBe(false);
    expect(r.config).toHaveLength(11);
    expect(r.config).not.toBe(CONFIG_DEFAULTS); // clon, no misma referencia
  });

  it("fusiona config vieja con defaults y estampa versión", () => {
    const vieja: ConfigFuncionBasica[] = [
      { id: "atras", visible: false, zona: "izquierda", orden: 0 }, // usuario la apagó
      { id: "deshacer", visible: true, zona: "centro", orden: 0 }, // usuario la movió
    ];
    const r = normalizarConfigFunciones(vieja);
    expect(r.changed).toBe(true);
    expect(r.hadConfig).toBe(true);
    expect(r.config.find((c) => c.id === "atras")!.visible).toBe(false); // se respeta apagado
    expect(r.config.find((c) => c.id === "deshacer")!.zona).toBe("centro"); // se respeta movimiento
    // Las demás vienen de defaults
    expect(r.config.find((c) => c.id === "rehacer")!.visible).toBe(true);
    expect(r.config.find((c) => c.id === "rehacer")!.zona).toBe("izquierda");
  });

  it("no duplica ni pierde acciones", () => {
    const r = normalizarConfigFunciones([{ id: "atras", visible: false, zona: "izquierda", orden: 0 }]);
    const ids = r.config.map((c) => c.id).sort();
    expect(ids).toEqual(CATALOGO_FUNCIONES_BASICAS.map((f) => f.id).sort());
  });
});

describe("normalizarConfigFunciones · payload ya versionado", () => {
  it("respeta config personalizada íntegra (personalizable de verdad)", () => {
    const personalizada: ConfigFuncionBasica[] = [
      { id: "atras", visible: false, zona: "derecha", orden: 5 },
      { id: "deshacer", visible: false, zona: "izquierda", orden: 0 },
      ...CONFIG_DEFAULTS.filter((c) => !["atras", "deshacer"].includes(c.id)),
    ];
    const r = normalizarConfigFunciones({ version: FUNCIONES_DEFAULTS_VERSION, funciones: personalizada });
    expect(r.changed).toBe(false);
    expect(r.config.find((c) => c.id === "atras")!.visible).toBe(false);
    expect(r.config.find((c) => c.id === "atras")!.zona).toBe("derecha");
    expect(r.config.find((c) => c.id === "atras")!.orden).toBe(5);
  });

  it("es idempotente: normalizar dos veces no cambia nada", () => {
    const primera = normalizarConfigFunciones({ version: FUNCIONES_DEFAULTS_VERSION, funciones: CONFIG_DEFAULTS });
    const payloadVersionado = { version: FUNCIONES_DEFAULTS_VERSION, funciones: primera.config };
    const segunda = normalizarConfigFunciones(payloadVersionado);
    expect(segunda.changed).toBe(false);
    expect(segunda.config).toEqual(primera.config);
  });
});

describe("toFuncionesPayload", () => {
  it("construye el sobre con versión por defecto", () => {
    const payload = toFuncionesPayload(CONFIG_DEFAULTS);
    expect(payload.version).toBe(FUNCIONES_DEFAULTS_VERSION);
    expect(payload.funciones).toHaveLength(11);
  });

  it("permite especificar versión", () => {
    const payload = toFuncionesPayload(CONFIG_DEFAULTS, 5);
    expect(payload.version).toBe(5);
  });
});

describe("moverFuncion", () => {
  const base = CONFIG_DEFAULTS.map((c) => ({ ...c }));

  it("mueve una función a otra zona y posición", () => {
    const r = moverFuncion(base, "atras", "centro", 0);
    const movida = r.find((c) => c.id === "atras")!;
    expect(movida.zona).toBe("centro");
    expect(movida.orden).toBe(0);
  });

  it("compacta órdenes en la zona de origen (solo visibles)", () => {
    const r = moverFuncion(base, "atras", "centro", 0);
    const izquierda = r.filter((c) => c.zona === "izquierda" && c.visible).sort((a, b) => a.orden - b.orden);
    expect(izquierda.map((c) => c.orden)).toEqual([0, 1, 2, 3]); // 0..3 sin huecos
  });

  it("reordena zona destino insertando en la posición", () => {
    const r = moverFuncion(base, "atras", "centro", 1);
    const centro = r.filter((c) => c.zona === "centro").sort((a, b) => a.orden - b.orden);
    expect(centro.map((c) => c.id)).toEqual(["control-directo", "atras"]); // insertado en 1
    expect(centro.map((c) => c.orden)).toEqual([0, 1]);
  });

  it("clampa orden fuera de rango al final", () => {
    const r = moverFuncion(base, "atras", "centro", 99);
    const centro = r.filter((c) => c.zona === "centro").sort((a, b) => a.orden - b.orden);
    expect(centro[centro.length - 1].id).toBe("atras");
  });

  it("devuelve misma referencia si no hay cambio", () => {
    const r = moverFuncion(base, "editor", "izquierda", 0) // DCK1220B: editor va primero;
    expect(r).toBe(base);
  });

  it("devuelve config original si id no existe", () => {
    const r = moverFuncion(base, "no-existe" as AccionBasica, "centro", 0);
    expect(r).toBe(base);
  });
});

describe("reordenarFuncion", () => {
  it("reordena dentro de la misma zona (solo visibles)", () => {
    const base = CONFIG_DEFAULTS.map((c) => ({ ...c }));
    const r = reordenarFuncion(base, "deshacer", 0); // mover al principio
    const izq = r.filter((c) => c.zona === "izquierda" && c.visible).sort((a, b) => a.orden - b.orden);
    expect(izq[0].id).toBe("deshacer");
    expect(izq.map((c) => c.orden)).toEqual([0, 1, 2, 3, 4]);
  });
});

describe("toggleVisible", () => {
  it("apaga una función visible", () => {
    const base = CONFIG_DEFAULTS.map((c) => ({ ...c }));
    const r = toggleVisible(base, "atras");
    expect(r.find((c) => c.id === "atras")!.visible).toBe(false);
  });

  it("enciende una función apagada y la pone al final de su zona", () => {
    const base = CONFIG_DEFAULTS.map((c) => ({ ...c }));
    // adelante está apagada en izquierda
    const r = toggleVisible(base, "adelante");
    const adel = r.find((c) => c.id === "adelante")!;
    expect(adel.visible).toBe(true);
    const izqVisibles = r.filter((c) => c.zona === "izquierda" && c.visible).sort((a, b) => a.orden - b.orden);
    expect(izqVisibles[izqVisibles.length - 1].id).toBe("adelante");
  });
});

describe("setIconoPersonalizado y getIconoEfectivo", () => {
  it("establece y recupera icono personalizado", () => {
    const base = CONFIG_DEFAULTS.map((c) => ({ ...c }));
    const r = setIconoPersonalizado(base, "atras", "ArrowLeftCircle");
    expect(getIconoEfectivo(r, "atras")).toBe("ArrowLeftCircle");
  });

  it("usa icono del catálogo si no hay personalizado", () => {
    const base = CONFIG_DEFAULTS.map((c) => ({ ...c }));
    expect(getIconoEfectivo(base, "atras")).toBe("ArrowLeft");
  });

  it("devuelve fallback si ni catálogo ni personalizado", () => {
    const base = CONFIG_DEFAULTS.map((c) => ({ ...c }));
    expect(getIconoEfectivo(base, "no-existe" as AccionBasica)).toBe("LayoutGrid");
  });
});

describe("getFuncionesZona", () => {
  it("devuelve solo visibles de la zona, ordenadas", () => {
    const base = CONFIG_DEFAULTS.map((c) => ({ ...c }));
    const izq = getFuncionesZona(base, "izquierda");
    expect(izq.every((c) => c.visible)).toBe(true);
    expect(izq.map((c) => c.orden)).toEqual([0, 1, 2, 3, 4]);
    expect(izq.map((c) => c.id)).toEqual(["editor", "portapapeles", "atras", "deshacer", "rehacer"]); // DCK1220B
  });

  it("devuelve array vacío para zona sin visibles", () => {
    const base = CONFIG_DEFAULTS.map((c) => ({ ...c }));
    expect(getFuncionesZona(base, "centro")).toHaveLength(0);
    expect(getFuncionesZona(base, "derecha")).toHaveLength(0);
  });
});