// DCK1220A · Una sola puerta de Deshacer/Rehacer para el dock: el editor activo (documento,
// presentación, tabla, panel…) primero y, si no tiene nada, el historial del OS.
import { describe, it, expect, beforeEach } from "vitest";
import {
  registrarPilaActiva,
  activarPila,
  estadoDeshacer,
  deshacerGlobal,
  rehacerGlobal,
  suscribirDeshacer,
  conectarHistorialOS,
  _reiniciarDeshacerActivo,
} from "../deshacer-activo";
import { crearHistorialAcciones, type AccionEntrada } from "../historial-acciones";

function pila(nombre: string, log: string[], estado = { d: true, r: false }) {
  return {
    etiqueta: nombre,
    puedeDeshacer: () => estado.d,
    puedeRehacer: () => estado.r,
    deshacer: () => log.push(`-${nombre}`),
    rehacer: () => log.push(`+${nombre}`),
  };
}

describe("deshacer activo (DCK1220A)", () => {
  beforeEach(() => _reiniciarDeshacerActivo());

  it("sin nada que deshacer lo dice con su motivo (el botón se desactiva, no calla)", () => {
    const e = estadoDeshacer();
    expect(e.deshacer.posible).toBe(false);
    expect(e.deshacer.motivo).toMatch(/nada que deshacer/i);
    expect(e.rehacer.posible).toBe(false);
    expect(e.rehacer.motivo).toMatch(/nada que rehacer/i);
    expect(deshacerGlobal()).toBe(false);
  });

  it("el editor abierto manda sobre el historial del OS", () => {
    const log: string[] = [];
    const h = crearHistorialAcciones({ tope: 10 });
    conectarHistorialOS(h);
    h.registrar({ tipo: "accion", etiqueta: "Quitar", datos: {}, deshacer: () => log.push("-os") } as AccionEntrada);
    registrarPilaActiva("doc", pila("Documento", log));
    expect(estadoDeshacer().deshacer.donde).toBe("Documento");
    expect(deshacerGlobal()).toBe(true);
    expect(log).toEqual(["-Documento"]);
  });

  it("si el editor no tiene nada, usa el historial del OS", () => {
    const log: string[] = [];
    const h = crearHistorialAcciones({ tope: 10 });
    conectarHistorialOS(h);
    h.registrar({ tipo: "accion", etiqueta: "Quitar del dock", datos: {}, deshacer: () => log.push("-os") } as AccionEntrada);
    registrarPilaActiva("doc", pila("Documento", log, { d: false, r: false }));
    expect(estadoDeshacer().deshacer.donde).toBe("Quitar del dock");
    deshacerGlobal();
    expect(log).toEqual(["-os"]);
  });

  it("el último editor activado gana y al desmontarse deja de contar", () => {
    const log: string[] = [];
    const quitarA = registrarPilaActiva("a", pila("A", log));
    registrarPilaActiva("b", pila("B", log));
    activarPila("a");
    deshacerGlobal();
    expect(log).toEqual(["-A"]);
    quitarA();
    deshacerGlobal();
    expect(log).toEqual(["-A", "-B"]);
  });

  it("rehacer va al mismo sitio y avisa a los suscriptores", () => {
    const log: string[] = [];
    let avisos = 0;
    suscribirDeshacer(() => avisos++);
    registrarPilaActiva("a", pila("A", log, { d: false, r: true }));
    expect(rehacerGlobal()).toBe(true);
    expect(log).toEqual(["+A"]);
    expect(avisos).toBeGreaterThan(0);
  });
});
