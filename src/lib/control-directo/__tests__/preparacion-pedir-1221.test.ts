/**
 * Pruebas de la comprobación previa antes de pedir (FF-APP-96).
 *
 * Cubre:
 * 1. conducir sobre neurona-propia sin puerta → no se llama a `crear` y el mensaje dice «falta la puerta nativa»;
 * 2. ensayo con los mismos datos → sí empieza;
 * 3. destino `os` → no comprueba permisos nativos.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import { comprobarPreparacionPedir, obtenerEstadoPreparacionNativo } from "../preparacion-pedir";
import type { EstadoPreparacion } from "../preparacion";

describe("comprobarPreparacionPedir (FF-APP-96)", () => {
  const estadoConPuerta: EstadoPreparacion = {
    plataforma: "macos",
    permisos: {
      accesibilidad: "si",
      grabacion: "si",
      microfono: "si",
    },
    puertaPropia: true,
    ultimoCuadroMs: Date.now(),
    atajoRegistrado: true,
  };

  const estadoSinPuerta: EstadoPreparacion = {
    plataforma: "macos",
    permisos: {
      accesibilidad: "si",
      grabacion: "si",
      microfono: "si",
    },
    puertaPropia: false,
    ultimoCuadroMs: 0,
    atajoRegistrado: false,
  };

  const estadoSinPermisoAccesibilidad: EstadoPreparacion = {
    plataforma: "macos",
    permisos: {
      accesibilidad: "no",
      grabacion: "si",
      microfono: "si",
    },
    puertaPropia: false,
    ultimoCuadroMs: 0,
    atajoRegistrado: false,
  };

  const estadoMicrofonoDenegado: EstadoPreparacion = {
    plataforma: "macos",
    permisos: {
      accesibilidad: "si",
      grabacion: "si",
      microfono: "no",
    },
    puertaPropia: true,
    ultimoCuadroMs: Date.now(),
    atajoRegistrado: true,
  };

  beforeEach(() => {
    vi.resetModules();
  });

  it("1. conducir sobre neurona-propia sin puerta → mensaje dice «falta la puerta nativa»", async () => {
    const resultado = await comprobarPreparacionPedir({
      modo: "conducir",
      destino: "neurona-propia",
      porVoz: false,
      estadoPreparacion: estadoSinPuerta,
    });

    expect(resultado.ok).toBe(false);
    expect(resultado.mensaje).toContain("puerta nativa propia está apagada");
    expect(resultado.botonRevisar).toBe(true);
    expect(resultado.queFalta).toBe("puerta-nativa");
  });

  it("2. ensayo con los mismos datos (neurona-propia, sin puerta) → sí empieza", async () => {
    const resultado = await comprobarPreparacionPedir({
      modo: "ensayo",
      destino: "neurona-propia",
      porVoz: false,
      estadoPreparacion: estadoSinPuerta,
    });

    expect(resultado.ok).toBe(true);
  });

  it("3. guía con los mismos datos (neurona-propia, sin puerta) → sí empieza", async () => {
    const resultado = await comprobarPreparacionPedir({
      modo: "guia",
      destino: "neurona-propia",
      porVoz: false,
      estadoPreparacion: estadoSinPuerta,
    });

    expect(resultado.ok).toBe(true);
  });

  it("3. destino os → no comprueba permisos nativos", async () => {
    const resultado = await comprobarPreparacionPedir({
      modo: "conducir",
      destino: "os",
      porVoz: false,
      estadoPreparacion: estadoSinPuerta,
    });

    expect(resultado.ok).toBe(true);
  });

  it("conducir sobre neurona-propia sin permiso de accesibilidad → mensaje dice «Falta el permiso de Accesibilidad»", async () => {
    const resultado = await comprobarPreparacionPedir({
      modo: "conducir",
      destino: "neurona-propia",
      porVoz: false,
      estadoPreparacion: estadoSinPermisoAccesibilidad,
    });

    expect(resultado.ok).toBe(false);
    expect(resultado.mensaje).toContain("Falta el permiso de Accesibilidad");
    expect(resultado.botonRevisar).toBe(true);
    expect(resultado.queFalta).toBe("permiso-sistema");
  });

  it("conducir sobre neurona-propia con puerta pero micrófono denegado y porVoz → bloquea", async () => {
    const resultado = await comprobarPreparacionPedir({
      modo: "conducir",
      destino: "neurona-propia",
      porVoz: true,
      estadoPreparacion: estadoMicrofonoDenegado,
    });

    expect(resultado.ok).toBe(false);
    expect(resultado.mensaje).toContain("micrófono está denegado");
    expect(resultado.botonRevisar).toBe(true);
    expect(resultado.queFalta).toBe("microfono");
  });

  it("destino os con micrófono denegado y porVoz → bloquea", async () => {
    const resultado = await comprobarPreparacionPedir({
      modo: "conducir",
      destino: "os",
      porVoz: true,
      estadoPreparacion: estadoMicrofonoDenegado,
    });

    expect(resultado.ok).toBe(false);
    expect(resultado.mensaje).toContain("micrófono está denegado");
    expect(resultado.botonRevisar).toBe(true);
    expect(resultado.queFalta).toBe("microfono");
  });

  it("destino os con micrófono denegado y porVoz=false → no bloquea", async () => {
    const resultado = await comprobarPreparacionPedir({
      modo: "conducir",
      destino: "os",
      porVoz: false,
      estadoPreparacion: estadoMicrofonoDenegado,
    });

    expect(resultado.ok).toBe(true);
  });

  it("fondo sobre neurona-propia sin puerta → bloquea (fondo actúa)", async () => {
    const resultado = await comprobarPreparacionPedir({
      modo: "fondo",
      destino: "neurona-propia",
      porVoz: false,
      estadoPreparacion: estadoSinPuerta,
    });

    expect(resultado.ok).toBe(false);
    expect(resultado.mensaje).toContain("puerta nativa propia está apagada");
    expect(resultado.queFalta).toBe("puerta-nativa");
  });

  it("conducir sobre neurona-propia con puerta y permisos ok → empieza", async () => {
    const resultado = await comprobarPreparacionPedir({
      modo: "conducir",
      destino: "neurona-propia",
      porVoz: false,
      estadoPreparacion: estadoConPuerta,
    });

    expect(resultado.ok).toBe(true);
  });

  it("otros destinos remotos (neurona-cuenta) → no bloquea", async () => {
    const resultado = await comprobarPreparacionPedir({
      modo: "conducir",
      destino: "neurona-cuenta",
      porVoz: false,
      estadoPreparacion: estadoSinPuerta,
    });

    expect(resultado.ok).toBe(true);
  });
});

describe("obtenerEstadoPreparacionNativo", () => {
  it("en entorno web (sin Tauri) devuelve null", async () => {
    const resultado = await obtenerEstadoPreparacionNativo();
    expect(resultado).toBeNull();
  });
});