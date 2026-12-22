/**
 * Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar)
 * Vectores: app/Tests/FreefallClientTests/SpokenReplyTests.swift
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { hablarRespuesta, ajustesVozEfectivos } from "../voz-respuesta";
import type { AjustesVozControl, AjustesControlDirecto } from "../perfil";

describe("voz-respuesta-1221 · hablarRespuesta", () => {
  const ajustesBase: AjustesVozControl = {
    pulsarParaHablar: true,
    idioma: "es",
    soloLocal: true,
    hablarRespuestas: true,
    motorVoz: null,
    velocidadVoz: 1.2,
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("1. con hablarRespuestas:false no se llama a hablar", async () => {
    const hablarMock = vi.fn().mockResolvedValue(true);
    const ajustes: AjustesVozControl = { ...ajustesBase, hablarRespuestas: false };

    await hablarRespuesta("listo", ajustes, { hablar: hablarMock });

    expect(hablarMock).not.toHaveBeenCalled();
  });

  it("2. say \"listo\" con el ajuste activo llama a hablar con el texto y la velocidad del ajuste", async () => {
    const hablarMock = vi.fn().mockResolvedValue(true);

    await hablarRespuesta("listo", ajustesBase, { hablar: hablarMock });

    expect(hablarMock).toHaveBeenCalledTimes(1);
    expect(hablarMock).toHaveBeenCalledWith("listo", 1.2);
  });

  it("3. un texto con forma de clave no se habla", async () => {
    const hablarMock = vi.fn().mockResolvedValue(true);
    const claveApi = "sk-abcdefghijklmnopqrstuvwxyz123456";

    await hablarRespuesta(claveApi, ajustesBase, { hablar: hablarMock });

    expect(hablarMock).not.toHaveBeenCalled();
  });

  it("4. dos say seguidos: el primero se cancela (se llama a stopConfiguredEngine antes del segundo)", async () => {
    const { stopConfiguredEngine } = await import("@/lib/aurora/tts-oss/speak-router");
    const stopMock = vi.spyOn(await import("@/lib/aurora/tts-oss/speak-router"), "stopConfiguredEngine");
    const hablarMock = vi.fn().mockResolvedValue(true);

    await hablarRespuesta("primero", ajustesBase, { hablar: hablarMock });
    await hablarRespuesta("segundo", ajustesBase, { hablar: hablarMock });

    expect(stopMock).toHaveBeenCalledTimes(2);
    expect(hablarMock).toHaveBeenCalledTimes(2);
  });
});

describe("voz-respuesta-1221 · ajustesVozEfectivos", () => {
  const ajustesControlBase: AjustesControlDirecto = {
    version: 1,
    modo: "ensayo",
    primerUso: "elegido",
    conducirPermitido: false,
    orbe: { pulsar: "control-directo", mantener: "menu-astraura" },
    confirmaciones: {
      "esta-neurona": true,
      "neurona-cuenta": true,
      "nodo-privado": true,
      "nodo-publico": true,
      "servidor-privado": true,
      "servidor-publico": true,
    },
    cuentaAtras: 10,
    capas: { reflejo: "local", decisor: "local", anclaje: "local", planificador: "starseed" },
    umbralDecisor: 0.6,
    limites: { turnos: 6, segundos: 120 },
    destinos: {
      "esta-neurona": "controlar",
      "neurona-cuenta": "controlar",
      "nodo-privado": "ver",
      "nodo-publico": "ninguno",
      "servidor-privado": "ver",
      "servidor-publico": "ninguno",
    },
    transporte: "auto",
    companero: { mostrar: true, velocidad: "normal" },
    consentimiento: { receptores: [], aceptadoEn: null },
    voz: {
      pulsarParaHablar: true,
      idioma: "es",
      soloLocal: false,
      hablarRespuestas: true,
      motorVoz: null,
      velocidadVoz: 1.0,
    },
    atajos: {
      hablar: "say",
      abrir: "open",
      pararTodo: "esc esc",
      paradaExtra: null,
      confirmar: "enter",
      cancelar: "esc",
    },
    entrada: { tolerancia: "estandar", velocidad: "normal" },
    tinta: { dibujar: true, verDibujos: false, seguirCursor: true },
    privacidad: { soloLocal: false, compartir: "pantalla", seccion: null, appsExcluidas: [] },
    historial: { guardar: true, dias: 14 },
  };

  it("respeta soloLocal de privacidad aunque voz.soloLocal sea false", () => {
    const ajustes: AjustesControlDirecto = {
      ...ajustesControlBase,
      privacidad: { ...ajustesControlBase.privacidad, soloLocal: true },
      voz: { ...ajustesControlBase.voz, soloLocal: false },
    };

    const efectivos = ajustesVozEfectivos(ajustes);

    expect(efectivos.soloLocal).toBe(true);
  });

  it("respeta soloLocal de voz cuando privacidad.soloLocal es false", () => {
    const ajustes: AjustesControlDirecto = {
      ...ajustesControlBase,
      privacidad: { ...ajustesControlBase.privacidad, soloLocal: false },
      voz: { ...ajustesControlBase.voz, soloLocal: true },
    };

    const efectivos = ajustesVozEfectivos(ajustes);

    expect(efectivos.soloLocal).toBe(true);
  });

  it("copia el resto de ajustes de voz", () => {
    const ajustes: AjustesControlDirecto = {
      ...ajustesControlBase,
      voz: {
        pulsarParaHablar: false,
        idioma: "en",
        soloLocal: false,
        hablarRespuestas: false,
        motorVoz: "kokoro",
        velocidadVoz: 1.5,
      },
    };

    const efectivos = ajustesVozEfectivos(ajustes);

    expect(efectivos.pulsarParaHablar).toBe(false);
    expect(efectivos.idioma).toBe("en");
    expect(efectivos.hablarRespuestas).toBe(false);
    expect(efectivos.motorVoz).toBe("kokoro");
    expect(efectivos.velocidadVoz).toBe(1.5);
  });
});
