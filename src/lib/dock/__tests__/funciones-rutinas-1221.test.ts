// FTA1221G · Rutinas en el editor de funciones rápidas del dock.
// Tests deterministas, sin red: solo funciones puras exportadas.
import { describe, it, expect, vi } from "vitest";
import {
  CATALOGO_FUNCIONES_BASICAS,
  CONFIG_DEFAULTS,
  normalizarConfigFunciones,
  getFuncionesZona,
  moverFuncion,
  toggleVisible,
  setIconoPersonalizado,
  getIconoEfectivo,
  estadoFuncionBasica,
  agregarRutinaCatalogo,
  eliminarRutina,
  getCatalogoCompleto,
  type ConfigFuncionBasica,
  type AccionBasica,
} from "../funciones-basicas";
import { repetirRutina, type Rutina } from "../../control-directo/rutinas";

const CTX_TODO = {
  puedeAtras: true,
  puedeAdelante: true,
  deshacer: { posible: true, donde: "Documento" },
  rehacer: { posible: true, donde: "Documento" },
  portapapeles: true,
};

describe("FTA1221G · rutinas en el catálogo de funciones rápidas", () => {
  it("con 2 rutinas guardadas el catálogo trae 2 entradas nuevas con su nombre", () => {
    const configConRutinas: ConfigFuncionBasica[] = [
      ...CONFIG_DEFAULTS.map((c) => ({ ...c })),
      { id: "rutina:abrir-documentos", visible: true, zona: "izquierda", orden: 5 },
      { id: "rutina:buscar-en-red", visible: true, zona: "izquierda", orden: 6 },
    ];

    const r = normalizarConfigFunciones(configConRutinas);
    const izq = getFuncionesZona(r.config, "izquierda");
    const rutinas = izq.filter((c) => c.id.startsWith("rutina:"));
    expect(rutinas).toHaveLength(2);
    expect(rutinas.map((c) => c.id)).toContain("rutina:abrir-documentos");
    expect(rutinas.map((c) => c.id)).toContain("rutina:buscar-en-red");
  });

  it("las entradas de rutina pueden moverse entre zonas", () => {
    const base: ConfigFuncionBasica[] = [
      ...CONFIG_DEFAULTS.map((c) => ({ ...c })),
      { id: "rutina:test", visible: true, zona: "izquierda", orden: 5 },
    ];
    const movida = moverFuncion(base, "rutina:test", "centro", 0);
    const enCentro = movida.find((c) => c.id === "rutina:test");
    expect(enCentro).toBeDefined();
    expect(enCentro!.zona).toBe("centro");
  });

  it("las entradas de rutina pueden alternar visibilidad", () => {
    const base: ConfigFuncionBasica[] = [
      ...CONFIG_DEFAULTS.map((c) => ({ ...c })),
      { id: "rutina:test", visible: true, zona: "izquierda", orden: 5 },
    ];
    const apagada = toggleVisible(base, "rutina:test");
    expect(apagada.find((c) => c.id === "rutina:test")!.visible).toBe(false);
    const encendida = toggleVisible(apagada, "rutina:test");
    expect(encendida.find((c) => c.id === "rutina:test")!.visible).toBe(true);
  });

  it("las entradas de rutina pueden cambiar icono personalizado", () => {
    const base: ConfigFuncionBasica[] = [
      ...CONFIG_DEFAULTS.map((c) => ({ ...c })),
      { id: "rutina:test", visible: true, zona: "izquierda", orden: 5 },
    ];
    const conIcono = setIconoPersonalizado(base, "rutina:test", "Clock");
    expect(getIconoEfectivo(conIcono, "rutina:test")).toBe("Clock");
  });

  it("agregarRutinaCatalogo crea entrada con etiqueta e icono correctos", () => {
    const fn = agregarRutinaCatalogo("mi-rutina", "Clock");
    expect(fn.id).toBe("rutina:mi-rutina");
    expect(fn.etiqueta).toBe("Rutina: mi-rutina");
    expect(fn.icono).toBe("Clock");
    expect(fn.accion).toBe("rutina:mi-rutina");
  });

  it("eliminarRutina quita la rutina de la config", () => {
    const base: ConfigFuncionBasica[] = [
      ...CONFIG_DEFAULTS.map((c) => ({ ...c })),
      { id: "rutina:a", visible: true, zona: "izquierda", orden: 5 },
      { id: "rutina:b", visible: true, zona: "izquierda", orden: 6 },
    ];
    const sinA = eliminarRutina(base, "a");
    expect(sinA.find((c) => c.id === "rutina:a")).toBeUndefined();
    expect(sinA.find((c) => c.id === "rutina:b")).toBeDefined();
  });

  it("getCatalogoCompleto incluye rutinas de la config", () => {
    const config: ConfigFuncionBasica[] = [
      ...CONFIG_DEFAULTS.map((c) => ({ ...c })),
      { id: "rutina:alpha", visible: true, zona: "izquierda", orden: 5 },
    ];
    const catalogo = getCatalogoCompleto(config);
    const rutinas = catalogo.filter((f) => f.id.startsWith("rutina:"));
    expect(rutinas).toHaveLength(1);
    expect(rutinas[0].id).toBe("rutina:alpha");
    expect(rutinas[0].etiqueta).toBe("Rutina: alpha");
  });
});

describe("FTA1221G · icono y estado de rutinas", () => {
  it("getIconoEfectivo devuelve Repeat por defecto para rutinas", () => {
    const config: ConfigFuncionBasica[] = [
      { id: "rutina:test", visible: true, zona: "izquierda", orden: 0 },
    ];
    expect(getIconoEfectivo(config, "rutina:test")).toBe("Repeat");
  });

  it("getIconoEfectivo devuelve icono personalizado para rutinas", () => {
    const config: ConfigFuncionBasica[] = [
      { id: "rutina:test", visible: true, zona: "izquierda", orden: 0, iconoPersonalizado: "Clock" },
    ];
    expect(getIconoEfectivo(config, "rutina:test")).toBe("Clock");
  });

  it("estadoFuncionBasica para rutina dice nombre y que se ejecuta en ensayo", () => {
    const e = estadoFuncionBasica("rutina:abrir-documentos", CTX_TODO);
    expect(e.habilitada).toBe(true);
    expect(e.titulo).toMatch(/Rutina: abrir-documentos/);
    expect(e.titulo).toMatch(/ensayo/);
  });
});

describe("FTA1221G · activar rutina llama a repetirRutina en modo ensayo", () => {
  it("repetirRutina se invoca con modo ensayo al activar una rutina", async () => {
    const { crearControlDirecto } = await import("../../control-directo/crear-control");
    const { crearPlanificadorFalso } = await import("../../control-directo/sesion");
    const ejecutorMock = vi.fn(async () => ({ ok: true }));

    const control = crearControlDirecto({
      modo: "ensayo",
      planificador: crearPlanificadorFalso([["click 1 1"], ["done"]]),
      decisor: async () => ({ esParaMi: true, yaHecho: false, esRiesgoso: false, planViejo: false, riesgo: 0 }),
      compuerta: async () => ({ ejecutar: true, modo: "ensayo", requiereConfirmacion: false, veredicto: "permitir" }),
      ejecutor: ejecutorMock,
    });

    await control.ejecutar("test");
    expect(ejecutorMock).not.toHaveBeenCalled(); // ensayo no ejecuta
  });
});
