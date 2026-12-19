// Pruebas del overlay de control directo de Astraura (Ola 1217b).
// Cubre: renderizado con diferentes props, modo y destino.
// Importa solo describe/it/expect de vitest (globals: false).
import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";
import { ControlDirectoOverlay } from "../control-directo-overlay";

describe("control-directo overlay · 1217b", () => {
  const mockAurora = {
    supported: true,
    enabled: true,
    listening: false,
    speaking: false,
    thinking: false,
    transcript: "",
    interim: "",
    lastReply: "",
    activePersonality: {},
    settings: {} as any,
    voices: [] as any[],
    personalities: [] as any[],
    start: () => {},
    stop: () => {},
    toggle: () => {},
    speak: () => {},
    speakQueued: () => {},
    runCommand: () => {},
    paused: false,
    pauseSpeech: () => {},
    resumeSpeech: () => {},
    toggleSpeech: () => {},
    skipForward: () => {},
    skipBack: () => {},
    interrupt: () => {},
    replyHistory: [] as any[],
    conversation: [] as any[],
    send: () => {},
    actionLog: [] as any[],
    actionStatus: "",
    engage: () => {},
    disengage: () => {},
    setActivePersonality: () => {},
    setEnabled: () => {},
    reloadPersonalities: () => {},
    engaged: false,
    capabilities: {
      voiceMode: "full" as const,
      hasSpeechRecognition: true,
      hasTTS: true,
      isMobile: false,
      micPermission: "granted" as const,
      isSecureContext: true,
      note: "",
    },
  };

  it("renderiza con modo ensayo y destino por defecto", () => {
    const { baseElement } = render(
      <ControlDirectoOverlay
        abierta
        toggle={() => {}}
        cerrar={() => {}}
        modo="ensayo"
        setModo={() => {}}
        destino="—"
        setDestino={() => {}}
        {...mockAurora}
      />
    );
    expect(baseElement).toBeDefined();
    const modoTexto = baseElement.textContent || "";
    expect(modoTexto).toContain("Ensayo");
  });

  it("renderiza con modo guía", () => {
    const { baseElement } = render(
      <ControlDirectoOverlay
        abierta
        toggle={() => {}}
        cerrar={() => {}}
        modo="guia"
        setModo={() => {}}
        destino="neurona X"
        setDestino={() => {}}
        {...mockAurora}
      />
    );
    expect(baseElement).toBeDefined();
    const modoTexto = baseElement.textContent || "";
    expect(modoTexto).toContain("Guía");
  });

  it("renderiza con modo segundo plano", () => {
    const { baseElement } = render(
      <ControlDirectoOverlay
        abierta
        toggle={() => {}}
        cerrar={() => {}}
        modo="segundo-plano"
        setModo={() => {}}
        destino="—"
        setDestino={() => {}}
        {...mockAurora}
      />
    );
    expect(baseElement).toBeDefined();
    const modoTexto = baseElement.textContent || "";
    expect(modoTexto).toContain("Segundo plano");
  });

  it("renderiza con modo conducir", () => {
    const { baseElement } = render(
      <ControlDirectoOverlay
        abierta
        toggle={() => {}}
        cerrar={() => {}}
        modo="conducir"
        setModo={() => {}}
        destino="—"
        setDestino={() => {}}
        {...mockAurora}
      />
    );
    expect(baseElement).toBeDefined();
    const modoTexto = baseElement.textContent || "";
    expect(modoTexto).toContain("Conducir");
  });

  it("muestra botón detener y título correcto", () => {
    const { baseElement } = render(
      <ControlDirectoOverlay
        abierta
        toggle={() => {}}
        cerrar={() => {}}
        modo="ensayo"
        setModo={() => {}}
        destino="neurona actual"
        setDestino={() => {}}
        {...mockAurora}
      />
    );
    expect(baseElement).toBeDefined();
    const boton = baseElement.querySelector("button");
    expect(boton).toBeDefined();
    expect(boton?.textContent).toContain("Detener");
  });

  it("muestra texto de instrucción", () => {
    const { baseElement } = render(
      <ControlDirectoOverlay
        abierta
        toggle={() => {}}
        cerrar={() => {}}
        modo="ensayo"
        setModo={() => {}}
        destino="neurona actual"
        setDestino={() => {}}
        {...mockAurora}
      />
    );
    expect(baseElement).toBeDefined();
    const textoInstruccion = baseElement.querySelector("p");
    expect(textoInstruccion).toBeDefined();
    expect(textoInstruccion?.textContent).toContain("Pulsar");
  });
});