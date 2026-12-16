import { describe, it, expect } from "vitest";
import type { Edificio, Piso, PiezaEjecutable, ContextoPermisos } from "../tipos";
import { planEjecucionPieza } from "../ejecucion";

const crearEdificioBase = (): Edificio => ({
  id: "edificio-1",
  nombre: "Edificio Test",
  descripcion: "Descripción",
  dueno: "usuario-dueno",
  ambito: "libre",
  pisos: [],
  vinculos: [],
  creadoEn: Date.now(),
  actualizadoEn: Date.now(),
});

const crearPisoBase = (overrides: Partial<Piso> = {}): Piso => ({
  id: "piso-1",
  edificioId: "edificio-1",
  nombre: "Piso Test",
  funcion: "libre",
  descripcion: "Descripción",
  carpetas: [],
  archivos: [],
  piezas: [],
  permisos: { ver: "privado", editar: "privado", ejecutar: "privado" },
  asignacion: { nodosIds: [], neuronasIds: [], capaTransmision: "organos" },
  vista: "2d",
  creadoEn: Date.now(),
  actualizadoEn: Date.now(),
  ...overrides,
});

const crearPiezaBase = (overrides: Partial<PiezaEjecutable> = {}): PiezaEjecutable => ({
  id: "pieza-1",
  pisoId: "piso-1",
  nombre: "Pieza Test",
  tipo: "bot",
  comando: "echo hola",
  permiso: "privado",
  creadoEn: Date.now(),
  ...overrides,
});

describe("planEjecucionPieza", () => {
  it("rechaza si la pieza no existe", () => {
    const edificio = crearEdificioBase();
    const piso = crearPisoBase();
    edificio.pisos = [piso];

    const resultado = planEjecucionPieza(edificio, "pieza-inexistente", { usuarioId: "usuario-dueno", esDueno: true });

    expect(resultado).toEqual({ ok: false, motivo: "Esa pieza no existe." });
  });

  it("rechaza si el piso de la pieza no existe", () => {
    const edificio = crearEdificioBase();
    const piso = crearPisoBase({ id: "piso-1" });
    const pieza = crearPiezaBase({ pisoId: "piso-inexistente" });
    piso.piezas = [pieza];
    edificio.pisos = [piso];

    const resultado = planEjecucionPieza(edificio, "pieza-1", { usuarioId: "usuario-dueno", esDueno: true });

    expect(resultado).toEqual({ ok: false, motivo: "Su piso ya no existe." });
  });

  it("permite al dueño ejecutar", () => {
    const edificio = crearEdificioBase();
    const piso = crearPisoBase();
    const pieza = crearPiezaBase();
    piso.piezas = [pieza];
    edificio.pisos = [piso];

    const resultado = planEjecucionPieza(edificio, "pieza-1", { usuarioId: "usuario-dueno", esDueno: true });

    expect(resultado.ok).toBe(true);
    if (resultado.ok) {
      expect(resultado.orden.piezaId).toBe("pieza-1");
      expect(resultado.orden.pisoId).toBe("piso-1");
      expect(resultado.orden.tipo).toBe("bot");
      expect(resultado.orden.titulo).toBe("Ejecutar Pieza Test (Piso Test)");
      expect(resultado.orden.comando).toBe("echo hola");
      expect(resultado.pideConfirmar).toBe(false);
    }
  });

  it("rechaza a un extraño sin grupo cuando el piso es privado", () => {
    const edificio = crearEdificioBase();
    const piso = crearPisoBase({ permisos: { ver: "privado", editar: "privado", ejecutar: "privado" } });
    const pieza = crearPiezaBase();
    piso.piezas = [pieza];
    edificio.pisos = [piso];

    const resultado = planEjecucionPieza(edificio, "pieza-1", { usuarioId: "extraño", esDueno: false, gruposUsuario: [] });

    expect(resultado).toEqual({ ok: false, motivo: "No tienes permiso para ejecutar esto." });
  });

  it("permite a un usuario del grupo cuando el piso es grupo", () => {
    const edificio = crearEdificioBase();
    const piso = crearPisoBase({ permisos: { ver: "grupo", editar: "grupo", ejecutar: "grupo" } });
    const pieza = crearPiezaBase();
    piso.piezas = [pieza];
    edificio.pisos = [piso];

    const resultado = planEjecucionPieza(edificio, "pieza-1", { usuarioId: "usuario-grupo", esDueno: false, gruposUsuario: ["grupo-1"] });

    expect(resultado.ok).toBe(true);
  });

  it("rechaza si el comando está vacío", () => {
    const edificio = crearEdificioBase();
    const piso = crearPisoBase();
    const pieza = crearPiezaBase({ comando: "" });
    piso.piezas = [pieza];
    edificio.pisos = [piso];

    const resultado = planEjecucionPieza(edificio, "pieza-1", { usuarioId: "usuario-dueno", esDueno: true });

    expect(resultado).toEqual({ ok: false, motivo: "La pieza no tiene comando." });
  });

  it("rechaza si el comando solo tiene espacios", () => {
    const edificio = crearEdificioBase();
    const piso = crearPisoBase();
    const pieza = crearPiezaBase({ comando: "   " });
    piso.piezas = [pieza];
    edificio.pisos = [piso];

    const resultado = planEjecucionPieza(edificio, "pieza-1", { usuarioId: "usuario-dueno", esDueno: true });

    expect(resultado).toEqual({ ok: false, motivo: "La pieza no tiene comando." });
  });

  it("rechaza si el comando tiene caracteres de control", () => {
    const edificio = crearEdificioBase();
    const piso = crearPisoBase();
    const pieza = crearPiezaBase({ comando: "echo hola\x00mundo" });
    piso.piezas = [pieza];
    edificio.pisos = [piso];

    const resultado = planEjecucionPieza(edificio, "pieza-1", { usuarioId: "usuario-dueno", esDueno: true });

    expect(resultado.ok).toBe(false);
    if (!resultado.ok) {
      expect(resultado.motivo).toContain("caracteres de control");
    }
  });

  it("rechaza si el comando supera 500 caracteres", () => {
    const edificio = crearEdificioBase();
    const piso = crearPisoBase();
    const comandoLargo = "a".repeat(501);
    const pieza = crearPiezaBase({ comando: comandoLargo });
    piso.piezas = [pieza];
    edificio.pisos = [piso];

    const resultado = planEjecucionPieza(edificio, "pieza-1", { usuarioId: "usuario-dueno", esDueno: true });

    expect(resultado.ok).toBe(false);
    if (!resultado.ok) {
      expect(resultado.motivo).toContain("500");
    }
  });

  it("pide confirmar para tipo comando", () => {
    const edificio = crearEdificioBase();
    const piso = crearPisoBase();
    const pieza = crearPiezaBase({ tipo: "comando", comando: "ls -la" });
    piso.piezas = [pieza];
    edificio.pisos = [piso];

    const resultado = planEjecucionPieza(edificio, "pieza-1", { usuarioId: "usuario-dueno", esDueno: true });

    expect(resultado.ok).toBe(true);
    if (resultado.ok) {
      expect(resultado.pideConfirmar).toBe(true);
    }
  });

  it("pide confirmar para tipo programa", () => {
    const edificio = crearEdificioBase();
    const piso = crearPisoBase();
    const pieza = crearPiezaBase({ tipo: "programa", comando: "python script.py" });
    piso.piezas = [pieza];
    edificio.pisos = [piso];

    const resultado = planEjecucionPieza(edificio, "pieza-1", { usuarioId: "usuario-dueno", esDueno: true });

    expect(resultado.ok).toBe(true);
    if (resultado.ok) {
      expect(resultado.pideConfirmar).toBe(true);
    }
  });

  it("pide confirmar si el comando contiene sudo", () => {
    const edificio = crearEdificioBase();
    const piso = crearPisoBase();
    const pieza = crearPiezaBase({ tipo: "bot", comando: "sudo apt update" });
    piso.piezas = [pieza];
    edificio.pisos = [piso];

    const resultado = planEjecucionPieza(edificio, "pieza-1", { usuarioId: "usuario-dueno", esDueno: true });

    expect(resultado.ok).toBe(true);
    if (resultado.ok) {
      expect(resultado.pideConfirmar).toBe(true);
    }
  });

  it("pide confirmar si el comando contiene rm", () => {
    const edificio = crearEdificioBase();
    const piso = crearPisoBase();
    const pieza = crearPiezaBase({ tipo: "bot", comando: "rm -rf /tmp/test" });
    piso.piezas = [pieza];
    edificio.pisos = [piso];

    const resultado = planEjecucionPieza(edificio, "pieza-1", { usuarioId: "usuario-dueno", esDueno: true });

    expect(resultado.ok).toBe(true);
    if (resultado.ok) {
      expect(resultado.pideConfirmar).toBe(true);
    }
  });

  it("pide confirmar si el comando contiene curl", () => {
    const edificio = crearEdificioBase();
    const piso = crearPisoBase();
    const pieza = crearPiezaBase({ tipo: "bot", comando: "curl http://example.com" });
    piso.piezas = [pieza];
    edificio.pisos = [piso];

    const resultado = planEjecucionPieza(edificio, "pieza-1", { usuarioId: "usuario-dueno", esDueno: true });

    expect(resultado.ok).toBe(true);
    if (resultado.ok) {
      expect(resultado.pideConfirmar).toBe(true);
    }
  });

  it("pide confirmar si el comando contiene pipe", () => {
    const edificio = crearEdificioBase();
    const piso = crearPisoBase();
    const pieza = crearPiezaBase({ tipo: "bot", comando: "cat archivo | grep test" });
    piso.piezas = [pieza];
    edificio.pisos = [piso];

    const resultado = planEjecucionPieza(edificio, "pieza-1", { usuarioId: "usuario-dueno", esDueno: true });

    expect(resultado.ok).toBe(true);
    if (resultado.ok) {
      expect(resultado.pideConfirmar).toBe(true);
    }
  });

  it("no pide confirmar para bot con comando inofensivo", () => {
    const edificio = crearEdificioBase();
    const piso = crearPisoBase();
    const pieza = crearPiezaBase({ tipo: "bot", comando: "echo hola mundo" });
    piso.piezas = [pieza];
    edificio.pisos = [piso];

    const resultado = planEjecucionPieza(edificio, "pieza-1", { usuarioId: "usuario-dueno", esDueno: true });

    expect(resultado.ok).toBe(true);
    if (resultado.ok) {
      expect(resultado.pideConfirmar).toBe(false);
    }
  });

  it("no pide confirmar para agente con comando inofensivo", () => {
    const edificio = crearEdificioBase();
    const piso = crearPisoBase();
    const pieza = crearPiezaBase({ tipo: "agente", comando: "procesar datos" });
    piso.piezas = [pieza];
    edificio.pisos = [piso];

    const resultado = planEjecucionPieza(edificio, "pieza-1", { usuarioId: "usuario-dueno", esDueno: true });

    expect(resultado.ok).toBe(true);
    if (resultado.ok) {
      expect(resultado.pideConfirmar).toBe(false);
    }
  });

  it("no pide confirmar para cerebro con comando inofensivo", () => {
    const edificio = crearEdificioBase();
    const piso = crearPisoBase();
    const pieza = crearPiezaBase({ tipo: "cerebro", comando: "pensar" });
    piso.piezas = [pieza];
    edificio.pisos = [piso];

    const resultado = planEjecucionPieza(edificio, "pieza-1", { usuarioId: "usuario-dueno", esDueno: true });

    expect(resultado.ok).toBe(true);
    if (resultado.ok) {
      expect(resultado.pideConfirmar).toBe(false);
    }
  });

  it("genera el título correcto con nombre de pieza y piso", () => {
    const edificio = crearEdificioBase();
    const piso = crearPisoBase({ nombre: "Mi Piso Especial" });
    const pieza = crearPiezaBase({ nombre: "Mi Pieza Especial" });
    piso.piezas = [pieza];
    edificio.pisos = [piso];

    const resultado = planEjecucionPieza(edificio, "pieza-1", { usuarioId: "usuario-dueno", esDueno: true });

    expect(resultado.ok).toBe(true);
    if (resultado.ok) {
      expect(resultado.orden.titulo).toBe("Ejecutar Mi Pieza Especial (Mi Piso Especial)");
    }
  });
});