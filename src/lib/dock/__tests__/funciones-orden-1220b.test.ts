import { describe, it, expect } from "vitest";
import {
  CONFIG_DEFAULTS,
  FUNCIONES_DEFAULTS_VERSION,
  getFuncionesZona,
  normalizarConfigFunciones,
  type ConfigFuncionBasica,
} from "../funciones-basicas";

// DCK1220B · Orden pedido por Maggasukha el 20-12: Editar funciones, Portapapeles, y a su derecha Atrás, Deshacer, Rehacer.
const NUEVO = ["editor", "portapapeles", "atras", "deshacer", "rehacer"];

/** La configuración de fábrica de la v2, tal como quedó guardada en los aparatos. */
const FABRICA_V2: ConfigFuncionBasica[] = [
  { id: "atras", visible: true, zona: "izquierda", orden: 0 },
  { id: "deshacer", visible: true, zona: "izquierda", orden: 1 },
  { id: "rehacer", visible: true, zona: "izquierda", orden: 2 },
  { id: "portapapeles", visible: true, zona: "izquierda", orden: 3 },
  { id: "editor", visible: true, zona: "izquierda", orden: 4 },
  { id: "adelante", visible: false, zona: "izquierda", orden: 5 },
  { id: "control-directo", visible: false, zona: "centro", orden: 0 },
  { id: "captura", visible: false, zona: "derecha", orden: 0 },
  { id: "buscar", visible: false, zona: "derecha", orden: 1 },
  { id: "nota-rapida", visible: false, zona: "derecha", orden: 2 },
];

describe("DCK1220B · orden de las funciones rápidas", () => {
  it("de fábrica: Editar funciones, Portapapeles, Atrás, Deshacer, Rehacer", () => {
    expect(FUNCIONES_DEFAULTS_VERSION).toBe(4);
    expect(getFuncionesZona(CONFIG_DEFAULTS, "izquierda").map((c) => c.id)).toEqual(NUEVO);
  });

  it("quien guardó el orden de fábrica de la v2 pasa al nuevo", () => {
    const r = normalizarConfigFunciones({ version: 2, funciones: FABRICA_V2 });
    expect(r.changed).toBe(true);
    expect(getFuncionesZona(r.config, "izquierda").map((c) => c.id)).toEqual(NUEVO);
  });

  it("un orden elegido a mano en la v2 se respeta", () => {
    const propio = FABRICA_V2.map((c) => (c.id === "rehacer" ? { ...c, orden: 0 } : c.id === "atras" ? { ...c, orden: 2 } : c));
    const r = normalizarConfigFunciones({ version: 2, funciones: propio });
    expect(getFuncionesZona(r.config, "izquierda").map((c) => c.id)).toEqual(["rehacer", "deshacer", "atras", "portapapeles", "editor"]);
  });

  it("lo que el usuario ocultó sigue oculto tras el cambio de orden", () => {
    const oculto = FABRICA_V2.map((c) => (c.id === "deshacer" ? { ...c, visible: false } : c));
    const r = normalizarConfigFunciones({ version: 2, funciones: oculto });
    expect(getFuncionesZona(r.config, "izquierda").map((c) => c.id)).toEqual(["editor", "portapapeles", "atras", "rehacer"]);
  });

  it("una configuración ya en v4 no se toca", () => {
    const r = normalizarConfigFunciones({ version: 4, funciones: FABRICA_V2 });
    expect(r.changed).toBe(false);
    expect(getFuncionesZona(r.config, "izquierda")[0].id).toBe("atras");
  });

  it("CUR1221B: una v3 recibe «Cursor y clic» oculta y conserva su orden", () => {
    const r = normalizarConfigFunciones({ version: 3, funciones: FABRICA_V2 });
    expect(r.changed).toBe(true);
    expect(getFuncionesZona(r.config, "izquierda")[0].id).toBe("atras");
    const cursor = r.config.find((c) => c.id === "cursor");
    expect(cursor).toMatchObject({ visible: false, zona: "derecha" });
  });
});
