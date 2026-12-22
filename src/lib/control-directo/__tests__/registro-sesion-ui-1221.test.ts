/**
 * FRE1221D · Guardar cada sesión del control directo en el registro local (FF-TAR-12, FF-TAR-13..19, FF-APP-84).
 * Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { ControladorControlUI } from "../control-ui";
import type { ControlDirecto, OpcionesControlDirecto } from "../crear-control";
import type { EventoSesion } from "../sesion";
import { ajustesPorDefecto } from "../perfil";
import { AlmacenRegistro, type BackendRegistro, type OpcionesAlmacen, type ResumenSesion } from "../registro-almacen";

const T0 = Date.UTC(2026, 11, 20);

function memoria() {
  const mapa = new Map<string, unknown>();
  const backend: BackendRegistro = {
    leer: async (k) => mapa.get(k),
    crear: async (k, v) => {
      if (mapa.has(k)) throw new Error("ya existe");
      mapa.set(k, v);
    },
    escribir: async (k, v) => void mapa.set(k, v),
    borrar: async (k) => void mapa.delete(k),
    claves: async () => [...mapa.keys()],
  };
  return { mapa, backend };
}

function ajustes(guardar = true) {
  const a = ajustesPorDefecto();
  a.historial.guardar = guardar;
  return a;
}

function crearControlConAlEvento(final: "done" | "error" = "done") {
  return (opciones: OpcionesControlDirecto) => {
    const alEvento = opciones.alEvento;
    return {
      ejecutar: async () => {
        alEvento?.({ tipo: "turno", turno: 1 });
        alEvento?.({ tipo: "final", final, mensaje: final === "done" ? "Listo." : "Error.", motivo: undefined });
        return { final, mensaje: final === "done" ? "Listo." : "Error.", plan: [], dicho: [], tokens: 7 };
      },
      confirmar: vi.fn(),
      reanudar: vi.fn(),
      detener: vi.fn(),
      registrarEsc: vi.fn(() => false),
      registrarEntradaUsuario: vi.fn(),
    } as unknown as ControlDirecto;
  };
}

function crearUI(opciones: { ajustes?: ReturnType<typeof ajustes>; almacen?: AlmacenRegistro; backend?: BackendRegistro; controlFactory?: (opciones: OpcionesControlDirecto) => ControlDirecto } = {}) {
  const a = opciones.ajustes ?? ajustes();
  return new ControladorControlUI({
    leerAjustes: () => a,
    guardarAjustes: () => a,
    objetivo: () => null,
    crear: opciones.controlFactory ?? crearControlConAlEvento(),
    almacenRegistro: opciones.almacen,
    backendRegistro: opciones.backend,
  });
}

describe("FRE1221D · registro de sesión en la interfaz de control directo", () => {
  it("con almacén falso, una sesión termina y hay 1 entrada con su estado final", async () => {
    const { backend, mapa } = memoria();
    const opciones: OpcionesAlmacen = { backend, historial: { guardar: true, dias: 14 }, ahora: () => Date.now() };
    const almacen = new AlmacenRegistro(opciones);
    const ui = crearUI({ almacen });

    await ui.pedir("pulsa Enviar");
    await vi.waitFor(async () => expect(await almacen.listar()).toHaveLength(1));

    const lista = await almacen.listar();
    expect(lista[0]).toMatchObject<Partial<ResumenSesion>>({ estado: "done" });
    expect(mapa.has(`sesion:${lista[0].id}`)).toBe(true);
  });

  it("con historial.guardar:false no se guarda nada", async () => {
    const { backend, mapa } = memoria();
    const ui = crearUI({ ajustes: ajustes(false), backend });

    await ui.pedir("pulsa Enviar");
    // Esperar un poco para asegurar que no se guarde nada
    await new Promise((r) => setTimeout(r, 50));

    expect(mapa.size).toBe(0);
  });

  it("un almacén que lanza no cambia el resultado de la sesión", async () => {
    const { backend } = memoria();
    const roto = { ...backend, escribir: async () => Promise.reject(new Error("disco lleno")) };
    const opciones: OpcionesAlmacen = { backend: roto, historial: { guardar: true, dias: 14 }, ahora: () => Date.now() };
    const almacen = new AlmacenRegistro(opciones);
    const ui = crearUI({ almacen });

    const resultado = await ui.pedir("pulsa Enviar");

    expect(resultado).not.toBeNull();
    expect(resultado?.final).toBe("done");
    await vi.waitFor(() => expect(ui.getSnapshot().mensaje).toContain("No se pudo guardar el registro en esta neurona"));
  });

  it("el resultado de la sesión no se ve afectado aunque el guardado falle después", async () => {
    const { backend, mapa } = memoria();
    let debeFallar = true;
    const inestable: BackendRegistro = {
      ...backend,
      escribir: async (k, v) => {
        if (debeFallar) {
          debeFallar = false;
          throw new Error("fallo temporal");
        }
        await backend.escribir(k, v);
      },
    };
    const opciones: OpcionesAlmacen = { backend: inestable, historial: { guardar: true, dias: 14 }, ahora: () => Date.now() };
    const almacen = new AlmacenRegistro(opciones);
    const ui = crearUI({ almacen });

    const r1 = await ui.pedir("primera");
    expect(r1?.final).toBe("done");

    // Segunda sesión: el almacén ya no falla
    const r2 = await ui.pedir("segunda");
    expect(r2?.final).toBe("done");

    // La primera sesión no se guardó (falló), la segunda sí
    await vi.waitFor(async () => expect(await almacen.listar()).toHaveLength(1));

    const lista = await almacen.listar();
    expect(lista).toHaveLength(1);
    expect(lista[0].estado).toBe("done");
  });
});
