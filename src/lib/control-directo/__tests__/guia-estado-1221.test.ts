/**
 * Pruebas de la guía de control directo (FGU1221B).
 * Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar).
 */

import { describe, it, expect, vi } from "vitest";
import { GuiaControlDirecto, EstadoGuiaControl, PasoGuiaControl } from "../guia-estado";

describe("GuiaControlDirecto", () => {
  it("no permite avanzar desde privacidad sin decisión", async () => {
    const guia = new GuiaControlDirecto({ paso: "privacidad" });
    expect(guia.puedeSeguir()).toBe(false);
    await guia.siguiente();
    expect(guia.obtenerEstado().paso).toBe("privacidad");
  });

  it("permite avanzar desde privacidad con 'solo local'", async () => {
    const guia = new GuiaControlDirecto({ paso: "privacidad" });
    await guia.decidirPrivacidad(false, true);
    expect(guia.puedeSeguir()).toBe(true);
    await guia.siguiente();
    expect(guia.obtenerEstado().paso).toBe("permisos");
  });

  it("permite avanzar desde privacidad aceptando receptores", async () => {
    const guia = new GuiaControlDirecto({ paso: "privacidad" });
    await guia.decidirPrivacidad(true, false);
    expect(guia.puedeSeguir()).toBe(true);
    await guia.siguiente();
    expect(guia.obtenerEstado().paso).toBe("permisos");
  });

  it("reanudar vuelve al paso guardado", async () => {
    const guia = new GuiaControlDirecto();
    const guardado: EstadoGuiaControl = {
      paso: "seguridad",
      privacidadAceptada: false,
      soloLocal: false,
      permisosPendientes: [],
      fasePrimerUso: "pendiente"
    };
    await guia.reanudar(guardado);
    expect(guia.obtenerEstado().paso).toBe("seguridad");
  });

  it("saltar en permisos deja 'permisos' en pendientes", async () => {
    const guia = new GuiaControlDirecto({ paso: "permisos" });
    await guia.saltar();
    const estado = guia.obtenerEstado();
    expect(estado.paso).toBe("voz");
    expect(estado.permisosPendientes).toContain("permisos");
  });

  it("ir atrás retrocede un paso", async () => {
    const guia = new GuiaControlDirecto({ paso: "modos" });
    await guia.atras();
    expect(guia.obtenerEstado().paso).toBe("capas");
  });

  it("avanzar desde 'primera-mirada' a 'capas' cambia fase a 'ensayado'", async () => {
    const guia = new GuiaControlDirecto({ paso: "primera-mirada", fasePrimerUso: "pendiente" });
    await guia.siguiente();
    const estado = guia.obtenerEstado();
    expect(estado.paso).toBe("capas");
    expect(estado.fasePrimerUso).toBe("ensayado");
  });

  it("avanzar al paso 'final' cambia fase a 'elegido'", async () => {
    const guia = new GuiaControlDirecto({ paso: "practica", fasePrimerUso: "ensayado" });
    await guia.siguiente();
    const estado = guia.obtenerEstado();
    expect(estado.paso).toBe("final");
    expect(estado.fasePrimerUso).toBe("elegido");
  });

  it("el flujo completo funciona correctamente", async () => {
    const guia = new GuiaControlDirecto();
    expect(guia.obtenerEstado().paso).toBe("bienvenida");
    
    await guia.siguiente(); // a primera-mirada
    expect(guia.obtenerEstado().paso).toBe("primera-mirada");
    
    await guia.siguiente(); // a capas (cambia a ensayado)
    expect(guia.obtenerEstado().paso).toBe("capas");
    expect(guia.obtenerEstado().fasePrimerUso).toBe("ensayado");
    
    await guia.siguiente(); // a modos
    await guia.siguiente(); // a seguridad
    await guia.siguiente(); // a privacidad
    expect(guia.obtenerEstado().paso).toBe("privacidad");
    
    // Bloqueado en privacidad
    await guia.siguiente();
    expect(guia.obtenerEstado().paso).toBe("privacidad");
    
    await guia.decidirPrivacidad(true, false);
    await guia.siguiente(); // a permisos
    expect(guia.obtenerEstado().paso).toBe("permisos");
    
    await guia.saltar(); // a voz, marcas pendiente
    expect(guia.obtenerEstado().paso).toBe("voz");
    expect(guia.obtenerEstado().permisosPendientes).toContain("permisos");
    
    await guia.siguiente(); // a practica
    await guia.siguiente(); // a final (cambia a elegido)
    expect(guia.obtenerEstado().paso).toBe("final");
    expect(guia.obtenerEstado().fasePrimerUso).toBe("elegido");
  });
});
