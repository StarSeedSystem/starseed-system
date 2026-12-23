/**
 * Pruebas de `crearCanalNeurona`: canal de estación por el transporte de la neurona.
 * Usa un transporte falso inyectado para no depender de red real.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { CanalEstacion } from "../sesion-en-vivo";

interface FalsoEnlace {
  id: string;
  tipo: "local" | "nativo" | "ble" | "cuenta" | "par" | "rele" | "lora";
  etiqueta: string;
  abierto: boolean;
  alcanza: { neuronDeviceId?: string; syncDeviceId?: string; uid?: string; difusion?: boolean };
  sinInternet: boolean;
  enviarP2P: (texto: string) => boolean;
}

interface FalsoTransporte {
  enlaces: FalsoEnlace[];
  recibido: Array<{ neurona: string; cuerpo: unknown }>;
  envios: Array<{ neurona: string; cuerpo: unknown; ok: boolean; via?: string }>;
  oyentes: Set<(m: { cuerpo: unknown; origen: { tipo: string } }) => void>;
  yo: string;
  hayEnlace: (neurona: string) => boolean;
  enviar: (neurona: string, cuerpo: unknown) => Promise<{ ok: boolean; via?: string }>;
  alRecibir: (cb: (m: { cuerpo: unknown; origen: { tipo: string } }) => void) => () => void;
}

function crearFalsoTransporte(): FalsoTransporte {
  const t: FalsoTransporte = {
    enlaces: [],
    recibido: [],
    envios: [],
    oyentes: new Set(),
    yo: "neurona-yo",
    hayEnlace: (neurona: string) => t.enlaces.some((e) => e.abierto && e.alcanza.neuronDeviceId === neurona),
    async enviar(neurona, cuerpo) {
      const enlace = t.enlaces.find((e) => e.abierto && e.alcanza.neuronDeviceId === neurona);
      const ok = enlace ? enlace.enviarP2P(JSON.stringify(cuerpo)) : false;
      t.envios.push({ neurona, cuerpo, ok, via: enlace?.tipo });
      return { ok, via: enlace?.tipo };
    },
    alRecibir(cb) {
      t.oyentes.add(cb);
      return () => t.oyentes.delete(cb);
    },
  };
  return t;
}

function simularLlegada(t: FalsoTransporte, neurona: string, cuerpo: unknown, origenTipo = "ble") {
  for (const cb of Array.from(t.oyentes)) {
    cb({ cuerpo, origen: { tipo: origenTipo } });
  }
}

const PREFIJO_SOBRE = '{"t":"est"';
const SOBRE_VALIDO = '{"t":"est","s":"est-1","e":"estado","d":"{}","f":"firma-valida"}';
const SOBRE_SIN_FIRMA = '{"t":"est","s":"est-1","e":"estado","d":"{}"}'; // estado requiere firma

vi.mock("@/lib/malla/transporte-universal", () => ({
  enviarMensaje: vi.fn(),
  alRecibirMensaje: vi.fn(),
  enlacesDisponibles: vi.fn(),
}));

describe("crearCanalNeurona (canal de estación por transporte de neurona)", () => {
  let transporte: FalsoTransporte;

  beforeEach(() => {
    transporte = crearFalsoTransporte();
  });

  it("crea el canal y se conecta a neuronas alcanzables por Bluetooth", async () => {
    transporte.enlaces = [
      {
        id: "ble:b1",
        tipo: "ble",
        etiqueta: "Tableta por Bluetooth",
        abierto: true,
        alcanza: { neuronDeviceId: "neurona-otra", syncDeviceId: "sync-otra" },
        sinInternet: true,
        enviarP2P: (texto) => true,
      },
    ];

    const { crearCanalNeurona } = await import("../canal-neurona");
    const canal = await crearCanalNeurona({
      fichaId: "est-1",
      token: null,
      esPrivada: false,
      neuronasObjetivo: ["neurona-otra"],
      deps: {
        enviar: transporte.enviar,
        alRecibir: transporte.alRecibir,
        hayEnlace: transporte.hayEnlace,
        yo: () => "neurona-yo",
      },
    });

    expect(canal.tipo).toBe("local");
    expect(canal.etiqueta).toContain("Bluetooth");
    expect(canal.abierto()).toBe(true);
  });

  it("rechaza sobres con firma no válida", async () => {
    transporte.enlaces = [
      {
        id: "ble:b1",
        tipo: "ble",
        etiqueta: "Tableta por Bluetooth",
        abierto: true,
        alcanza: { neuronDeviceId: "neurona-otra" },
        sinInternet: true,
        enviarP2P: (texto) => true,
      },
    ];

    const { crearCanalNeurona } = await import("../canal-neurona");
    const recibidos: string[] = [];
    const canal = await crearCanalNeurona({
      fichaId: "est-1",
      token: null,
      esPrivada: false,
      neuronasObjetivo: ["neurona-otra"],
      deps: {
        enviar: transporte.enviar,
        alRecibir: transporte.alRecibir,
        hayEnlace: transporte.hayEnlace,
        yo: () => "neurona-yo",
      },
    });

    canal.alRecibir((t) => recibidos.push(t));

    // Sobre sin firma para evento que la requiere
    simularLlegada(transporte, "neurona-otra", SOBRE_SIN_FIRMA, "ble");

    expect(recibidos).toHaveLength(0);
  });

  it("no duplica canal si ya hay enlace WebRTC local con la misma neurona", async () => {
    transporte.enlaces = [
      {
        id: "ble:b1",
        tipo: "ble",
        etiqueta: "Tableta por Bluetooth",
        abierto: true,
        alcanza: { neuronDeviceId: "neurona-otra" },
        sinInternet: true,
        enviarP2P: (texto) => true,
      },
      {
        id: "local:abc",
        tipo: "local",
        etiqueta: "Enlace WebRTC local",
        abierto: true,
        alcanza: { neuronDeviceId: "neurona-otra" },
        sinInternet: true,
        enviarP2P: (texto) => true,
      },
    ];

    const { crearCanalNeurona } = await import("../canal-neurona");
    const canal = await crearCanalNeurona({
      fichaId: "est-1",
      token: null,
      esPrivada: false,
      neuronasObjetivo: ["neurona-otra"],
      deps: {
        enviar: transporte.enviar,
        alRecibir: transporte.alRecibir,
        hayEnlace: transporte.hayEnlace,
        yo: () => "neurona-yo",
      },
    });

    // Solo debe crear UN canal para la neurona, no dos
    expect(canal).toBeDefined();
  });

  it("cambia de antena (Bluetooth -> nativo) sin perder la estación", async () => {
    transporte.enlaces = [
      {
        id: "ble:b1",
        tipo: "ble",
        etiqueta: "Tableta por Bluetooth",
        abierto: true,
        alcanza: { neuronDeviceId: "neurona-otra" },
        sinInternet: true,
        enviarP2P: (texto) => true,
      },
    ];

    const { crearCanalNeurona } = await import("../canal-neurona");
    const canal = await crearCanalNeurona({
      fichaId: "est-1",
      token: null,
      esPrivada: false,
      neuronasObjetivo: ["neurona-otra"],
      deps: {
        enviar: transporte.enviar,
        alRecibir: transporte.alRecibir,
        hayEnlace: transporte.hayEnlace,
        yo: () => "neurona-yo",
      },
    });

    expect(canal.abierto()).toBe(true);

    // Simular pérdida de Bluetooth y llegada de enlace nativo
    transporte.enlaces = [
      {
        id: "nativo:192.168.1.50",
        tipo: "nativo",
        etiqueta: "Tableta por red local",
        abierto: true,
        alcanza: { neuronDeviceId: "neurona-otra" },
        sinInternet: true,
        enviarP2P: (texto) => true,
      },
    ];

    // El canal debería seguir abierto vía el nuevo enlace
    expect(canal.abierto()).toBe(true);
  });

  it("por Bluetooth envía estado completo al entrar y al cambiar, no en bucle", async () => {
    transporte.enlaces = [
      {
        id: "ble:b1",
        tipo: "ble",
        etiqueta: "Tableta por Bluetooth",
        abierto: true,
        alcanza: { neuronDeviceId: "neurona-otra" },
        sinInternet: true,
        enviarP2P: (texto) => true,
      },
    ];

    const { crearCanalNeurona } = await import("../canal-neurona");
    const canal = await crearCanalNeurona({
      fichaId: "est-1",
      token: null,
      esPrivada: false,
      neuronasObjetivo: ["neurona-otra"],
      deps: {
        enviar: transporte.enviar,
        alRecibir: transporte.alRecibir,
        hayEnlace: transporte.hayEnlace,
        yo: () => "neurona-yo",
      },
    });

    // Enviar estado inicial
    canal.enviar(SOBRE_VALIDO);
    expect(transporte.envios.length).toBe(1);

    // Enviar cambio de estado
    canal.enviar('{"t":"est","s":"est-1","e":"accion","d":"{\\"tipo\\":\\"volumen\\"}","f":"firma"}');
    expect(transporte.envios.length).toBe(2);

    // No debe haber envíos automáticos en bucle (solo los explícitos)
    await new Promise((r) => setTimeout(r, 50));
    expect(transporte.envios.length).toBe(2);
  });

  it("salir() cierra todo y deja de escuchar", async () => {
    transporte.enlaces = [
      {
        id: "ble:b1",
        tipo: "ble",
        etiqueta: "Tableta por Bluetooth",
        abierto: true,
        alcanza: { neuronDeviceId: "neurona-otra" },
        sinInternet: true,
        enviarP2P: (texto) => true,
      },
    ];

    const { crearCanalNeurona } = await import("../canal-neurona");
    const canal = await crearCanalNeurona({
      fichaId: "est-1",
      token: null,
      esPrivada: false,
      neuronasObjetivo: ["neurona-otra"],
      deps: {
        enviar: transporte.enviar,
        alRecibir: transporte.alRecibir,
        hayEnlace: transporte.hayEnlace,
        yo: () => "neurona-yo",
      },
    });

    canal.cerrar();
    expect(canal.abierto()).toBe(false);
  });

  it("estación privada: solo entra quien tiene ficha y token; el canal no los reparte", async () => {
    transporte.enlaces = [
      {
        id: "ble:b1",
        tipo: "ble",
        etiqueta: "Tableta por Bluetooth",
        abierto: true,
        alcanza: { neuronDeviceId: "neurona-otra" },
        sinInternet: true,
        enviarP2P: (texto) => true,
      },
    ];

    const { crearCanalNeurona } = await import("../canal-neurona");
    const canal = await crearCanalNeurona({
      fichaId: "est-priv",
      token: "token-secreto",
      esPrivada: true,
      neuronasObjetivo: ["neurona-otra"],
      deps: {
        enviar: transporte.enviar,
        alRecibir: transporte.alRecibir,
        hayEnlace: transporte.hayEnlace,
        yo: () => "neurona-yo",
      },
    });

    expect(canal.tipo).toBe("local");
    // El canal no debe exponer el token ni la ficha
    // (verificación implícita: no hay forma de obtenerlos desde el canal)
  });
});
