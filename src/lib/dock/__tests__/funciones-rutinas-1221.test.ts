// @vitest-environment jsdom
// FTA1221G · Rutinas del control directo en las funciones rápidas del dock (FF-TAR-07).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { aplicar, type EntornoCompleto } from "@/lib/nucleo/entorno-completo";
import { isNeverSyncedKey } from "@/lib/settings-sync";
import {
  CATALOGO_FUNCIONES_BASICAS, CONFIG_DEFAULTS, FUNCIONES_DEFAULTS_VERSION, FUNCIONES_STORAGE_KEY, RUTINAS_STORAGE_KEY,
  activarRutina, conRutinas, esAccionRutina, estadoFuncionBasica, guardarRutina, iconoParaDock, loadFuncionesBasicas,
  moverFuncion, normalizarConfigFunciones, saveFuncionesBasicas, setIconoPersonalizado, toFuncionesPayload, toggleVisible,
} from "../funciones-basicas";
import { DOCK_ICON_MAP } from "@/components/layout/dock-config";
import { repetirRutina, rutinaDeSesion } from "../../control-directo/rutinas";

const CTX = { puedeAtras: true, puedeAdelante: true, deshacer: { posible: true }, rehacer: { posible: true }, portapapeles: true };
const ABRIR = { nombre: "Abrir notas", pasos: ["click 10 20", "press tab", "done"] };
const BUSCAR = { nombre: "Buscar", pasos: ["click 30 40"] };
const entradas = () => CATALOGO_FUNCIONES_BASICAS.filter((f) => esAccionRutina(f.id));

beforeEach(() => {
  localStorage.clear();
  loadFuncionesBasicas(); // sin rutinas guardadas, el catálogo vuelve a ser el de fábrica
});

describe("FTA1221G · catálogo", () => {
  it("con 2 rutinas guardadas trae 2 entradas nuevas con su nombre, ocultas hasta que se fijan", () => {
    expect(entradas()).toEqual([]);
    guardarRutina(ABRIR);
    guardarRutina(BUSCAR);
    const config = loadFuncionesBasicas();
    expect(entradas().map((f) => f.etiqueta)).toEqual(["Rutina: Abrir notas", "Rutina: Buscar"]);
    expect(config.filter((c) => esAccionRutina(c.id)).map((c) => c.visible)).toEqual([false, false]);
    expect(config).toHaveLength(CATALOGO_FUNCIONES_BASICAS.length);
    for (const f of entradas()) {
      expect(DOCK_ICON_MAP).toHaveProperty(f.icono);
      expect(estadoFuncionBasica(f.id, CTX).titulo).toContain(f.etiqueta);
    }
    loadFuncionesBasicas(); // releer no duplica
    expect(entradas()).toHaveLength(2);
  });

  it("guardar otra vez el mismo nombre la sustituye y avisa al dock", () => {
    const aviso = vi.fn();
    window.addEventListener("starseed:dock", aviso);
    guardarRutina(ABRIR);
    guardarRutina({ ...ABRIR, pasos: ["done"] });
    window.removeEventListener("starseed:dock", aviso);
    expect(aviso).toHaveBeenCalledTimes(2);
    expect(JSON.parse(localStorage.getItem(RUTINAS_STORAGE_KEY)!)).toEqual([{ ...ABRIR, pasos: ["done"] }]);
  });

  it("un almacén roto no rompe el dock ni inventa rutinas", () => {
    for (const roto of ["{", "null", '[{"nombre":"x"},{"nombre":"","pasos":[]},3]']) {
      localStorage.setItem(RUTINAS_STORAGE_KEY, roto);
      expect(loadFuncionesBasicas()).toEqual(CONFIG_DEFAULTS);
      expect(entradas()).toEqual([]);
    }
  });
});

describe("FTA1221G · el editor las trata como las demás", () => {
  it("se fija, se mueve, cambia de icono y se conserva al recargar", () => {
    guardarRutina(ABRIR);
    const id = "rutina:Abrir notas" as const;
    let config = toggleVisible(loadFuncionesBasicas(), id);
    config = setIconoPersonalizado(moverFuncion(config, id, "derecha", 0), id, "Zap");
    saveFuncionesBasicas(config);
    const fila = loadFuncionesBasicas().find((c) => c.id === id)!;
    expect(fila).toMatchObject({ visible: true, zona: "derecha", orden: 0, iconoPersonalizado: "Zap" });
    expect(iconoParaDock(fila, Object.keys(DOCK_ICON_MAP))).toBe("Zap");
  });

  it("restaurar de fábrica no borra las rutinas del editor", () => {
    guardarRutina(ABRIR);
    loadFuncionesBasicas();
    expect(conRutinas(CONFIG_DEFAULTS).some((c) => c.id === "rutina:Abrir notas")).toBe(true);
  });

  it("no sube la versión y una migración conserva la rutina fijada por la cuenta", () => {
    expect(FUNCIONES_DEFAULTS_VERSION).toBe(4);
    const fila = { id: "rutina:Buscar" as const, visible: true, zona: "izquierda" as const, orden: 9 };
    const guardado = toFuncionesPayload([...CONFIG_DEFAULTS, fila], FUNCIONES_DEFAULTS_VERSION - 1);
    expect(normalizarConfigFunciones(guardado).config).toContainEqual(fila);
    localStorage.setItem(FUNCIONES_STORAGE_KEY, JSON.stringify(guardado));
    expect(loadFuncionesBasicas()).toContainEqual(fila);
  });
});

describe("FTA1221G · las rutinas son de esta neurona", () => {
  it("no viajan con la cuenta y un entorno compartido no puede colar una en el dock", () => {
    expect(isNeverSyncedKey(RUTINAS_STORAGE_KEY)).toBe(true);
    const ajena = { ajustes: { [RUTINAS_STORAGE_KEY]: JSON.stringify([ABRIR]) } } as unknown as EntornoCompleto;
    const escribir = vi.fn();
    expect(aplicar(ajena, { leer: () => null, escribir }).cambios).toEqual([]);
    expect(escribir).not.toHaveBeenCalled();
  });

  it("la copia de la lista que usa la app nativa también la lleva", () => {
    const fuente = readFileSync(join(process.cwd(), "native/servidor-local/migracion-origen.js"), "utf8");
    expect(fuente).toContain(`"${RUTINAS_STORAGE_KEY}"`);
  });
});

describe("FTA1221G · activar", () => {
  it("llama a repetirRutina en ensayo y abre la caja", async () => {
    guardarRutina(ABRIR);
    const abrirCaja = vi.fn();
    const repetir = vi.fn(repetirRutina);
    const mensaje = await activarRutina("rutina:Abrir notas", abrirCaja, repetir);
    expect(repetir).toHaveBeenCalledWith(ABRIR, { modo: "ensayo" });
    expect(abrirCaja).toHaveBeenCalledTimes(1);
    expect(mensaje).toMatch(/^Ensayo de «Abrir notas», sin tocar nada: recorrí todos los pasos/);
  });

  it("si la rutina ya no está, lo dice y no abre nada", async () => {
    const abrirCaja = vi.fn();
    const repetir = vi.fn(repetirRutina);
    expect(await activarRutina("rutina:Perdida", abrirCaja, repetir)).toMatch(/ya no está guardada/);
    expect(repetir).not.toHaveBeenCalled();
    expect(abrirCaja).not.toHaveBeenCalled();
  });

  it("una clave escrita en la sesión no llega a la rutina, ni en los pasos ni en el nombre", () => {
    const clave = ["gh", "p_", "a1B2c3D4e5F6g7H8"].join(""); // se monta al correr: no es una clave de nadie
    const base = { turno: 1, indice: 1, origen: "planificador" as const, veredicto: "permitir" as const, ejecutada: true, simulada: false };
    const plan = ["click 10 20", `type "${clave}"`].map((linea) => ({ ...base, linea }));
    const rutina = rutinaDeSesion({ plan }, `escribe ${clave}`);
    expect(rutina.pasos).toHaveLength(1);
    expect(JSON.stringify(rutina)).not.toContain(clave);
  });

  it("repetirRutina recorre una vez cada paso, también con más de 6 y sin «done» al final", async () => {
    for (const total of [2, 8]) {
      const pasos = Array.from({ length: total }, (_, i) => `click ${10 + i} 20`);
      const r = await repetirRutina({ nombre: "larga", pasos }, { modo: "ensayo" });
      expect(r.final).toBe("done");
      expect(r.plan.map((l) => l.linea)).toEqual([...pasos, "done"]);
      expect(r.plan.some((l) => l.ejecutada)).toBe(false);
    }
  });
});
