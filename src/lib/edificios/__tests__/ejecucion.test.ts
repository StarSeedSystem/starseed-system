/**
 * Tests del módulo puro de ejecución de piezas en Edificios (EDI1214C).
 * Módulo PURO: sin `node:*`, sin red, sin React.
 */
import { describe, it, expect } from "vitest";
import { planEjecucionPieza } from "../ejecucion";
import type { Edificio, Piso, PiezaEjecutable } from "../tipos";
import type { ContextoPermisos } from "../permisos";

const AHORA = 1_750_000_000_000;

function edificioBase(dueno = "maggasukha"): Edificio {
  return {
    id: "edificio-1",
    nombre: "Edificio Central",
    descripcion: "",
    dueno,
    ambito: "libre",
    pisos: [],
    vinculos: [],
    creadoEn: AHORA,
    actualizadoEn: AHORA,
  };
}

function pisoBase(piezas: PiezaEjecutable[] = [], permisos: Piso["permisos"] = { ver: "privado", editar: "privado", ejecutar: "privado" }): Piso {
  return {
    id: "piso-1",
    edificioId: "edificio-1",
    nombre: "Planta Baja",
    funcion: "operaciones",
    descripcion: "",
    carpetas: [],
    archivos: [],
    piezas,
    permisos,
    asignacion: { nodosIds: [], neuronasIds: [], capaTransmision: "organos" },
    vista: "3d",
    creadoEn: AHORA,
    actualizadoEn: AHORA,
  };
}

describe("planEjecucionPieza", () => {
  it("devuelve error si la pieza no existe", () => {
    const edificio = edificioBase();
    edificio.pisos = [pisoBase([])];
    const ctx: ContextoPermisos = { esDueno: true };
    const res = planEjecucionPieza(edificio, "pieza-inexistente", ctx);
    expect(res).toEqual({ ok: false, motivo: "Esa pieza no existe." });
  });

  it("devuelve error si el dueño ejecuta una pieza existente", () => {
    const pieza: PiezaEjecutable = {
      id: "pieza-1",
      pisoId: "piso-1",
      nombre: "Bot Sincronizador",
      tipo: "bot",
      comando: "sincronizar --rapido",
      permiso: "privado",
      creadoEn: AHORA,
    };
    const edificio = edificioBase();
    edificio.pisos = [pisoBase([pieza])];
    const ctx: ContextoPermisos = { esDueno: true };
    const res = planEjecucionPieza(edificio, "pieza-1", ctx);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.orden.piezaId).toBe("pieza-1");
      expect(res.orden.pisoId).toBe("piso-1");
      expect(res.orden.tipo).toBe("bot");
      expect(res.orden.titulo).toBe("Ejecutar Bot Sincronizador (Planta Baja)");
      expect(res.orden.comando).toBe("sincronizar --rapido");
      expect(res.pideConfirmar).toBe(false);
    }
  });

  it("rechaza a un extraño sin permiso de ejecución", () => {
    const pieza: PiezaEjecutable = {
      id: "pieza-1",
      pisoId: "piso-1",
      nombre: "Bot Secreto",
      tipo: "bot",
      comando: "estado",
      permiso: "privado",
      creadoEn: AHORA,
    };
    const edificio = edificioBase("maggasukha");
    edificio.pisos = [pisoBase([pieza], { ver: "privado", editar: "privado", ejecutar: "privado" })];
    const ctx: ContextoPermisos = { usuarioId: "extrano" };
    const res = planEjecucionPieza(edificio, "pieza-1", ctx);
    expect(res).toEqual({ ok: false, motivo: "No tienes permiso para ejecutar esto." });
  });

  it("rechaza comando vacío o con solo espacios", () => {
    const piezaVacia: PiezaEjecutable = {
      id: "pieza-vacia",
      pisoId: "piso-1",
      nombre: "Bot Vacío",
      tipo: "bot",
      comando: "   ",
      permiso: "publico",
      creadoEn: AHORA,
    };
    const edificio = edificioBase();
    edificio.pisos = [pisoBase([piezaVacia], { ver: "publico", editar: "publico", ejecutar: "publico" })];
    const ctx: ContextoPermisos = { usuarioId: "cualquiera" };
    const res = planEjecucionPieza(edificio, "pieza-vacia", ctx);
    expect(res).toEqual({ ok: false, motivo: "La pieza no tiene comando." });
  });

  it("pide confirmar si el tipo es comando o programa", () => {
    const piezaCmd: PiezaEjecutable = {
      id: "pieza-cmd",
      pisoId: "piso-1",
      nombre: "Consola",
      tipo: "comando",
      comando: "echo hola",
      permiso: "privado",
      creadoEn: AHORA,
    };
    const edificio = edificioBase();
    edificio.pisos = [pisoBase([piezaCmd])];
    const ctx: ContextoPermisos = { esDueno: true };
    const res = planEjecucionPieza(edificio, "pieza-cmd", ctx);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.pideConfirmar).toBe(true);
    }
  });

  it("pide confirmar si el comando contiene sudo, rm, curl o pipe", () => {
    const comandosPeligrosos = [
      "sudo apt update",
      "rm -rf /tmp/foo",
      "curl https://example.com",
      "cat log.txt | grep error",
    ];

    for (const [idx, cmd] of comandosPeligrosos.entries()) {
      const pieza: PiezaEjecutable = {
        id: `pieza-${idx}`,
        pisoId: "piso-1",
        nombre: `Pieza ${idx}`,
        tipo: "bot",
        comando: cmd,
        permiso: "privado",
        creadoEn: AHORA,
      };
      const edificio = edificioBase();
      edificio.pisos = [pisoBase([pieza])];
      const ctx: ContextoPermisos = { esDueno: true };
      const res = planEjecucionPieza(edificio, `pieza-${idx}`, ctx);
      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.pideConfirmar).toBe(true);
      }
    }
  });

  it("rechaza comandos que exceden 500 caracteres o tienen caracteres de control", () => {
    const cmdLargo = "a".repeat(501);
    const piezaLarga: PiezaEjecutable = {
      id: "pieza-larga",
      pisoId: "piso-1",
      nombre: "Larga",
      tipo: "bot",
      comando: cmdLargo,
      permiso: "privado",
      creadoEn: AHORA,
    };
    const piezaControl: PiezaEjecutable = {
      id: "pieza-control",
      pisoId: "piso-1",
      nombre: "Control",
      tipo: "bot",
      comando: "echo \u0001",
      permiso: "privado",
      creadoEn: AHORA,
    };
    const edificio = edificioBase();
    edificio.pisos = [pisoBase([piezaLarga, piezaControl])];
    const ctx: ContextoPermisos = { esDueno: true };

    const resLarga = planEjecucionPieza(edificio, "pieza-larga", ctx);
    expect(resLarga).toEqual({ ok: false, motivo: "El comando excede los 500 caracteres permitidos." });

    const resControl = planEjecucionPieza(edificio, "pieza-control", ctx);
    expect(resControl).toEqual({ ok: false, motivo: "El comando contiene caracteres de control no permitidos." });
  });
});
