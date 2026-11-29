/**
 * Escena de prueba RAD1129 — copia fiel (con datos de mentira) de lo que el radar enseñaba el 29-11 en la
 * ventana de 1210 px: 15 señales de 6 aparatos + 2 faros sin identidad. La usan las pruebas de la
 * agrupación y el banco visual. Las direcciones son de documentación (RFC 5737), no reales.
 */
import { ANTENNA_COLOR, ANTENNA_LABEL, placeByRf, placeBySector, type AntennaKind, type DetectedSignal, type StarseedIdentity } from "@/ai/astraura/mesh/signals";
import { reubicar } from "@/lib/senales/escalas";
import { crearMedio } from "@/lib/senales/medios";
import { ETIQUETA_CLASE } from "@/lib/senales/enlaces";
import { AHORA, medioPresencia, SENALES_MEDIO } from "@/lib/senales/__fixtures__/vivo";
import type { ClaseEnlace, EntradaYo, EnlaceMapa, EstadoAparato, VivoMapa } from "@/lib/senales/tipos-vivo";
import type { ContextoAgrupar } from "../agrupar-por-aparato";

export const MI_NEURONA = "n-book";
export const PERFIL_RAD1129 = { nombre: "Maggasukha Kumbhamakara Vistāradvādaśa", usuario: "maggasukha" };

function base(id: string, antenna: AntennaKind, label: string, quality: number | null, o: Partial<DetectedSignal> = {}): DetectedSignal {
  return {
    id, antenna, antennaLabel: ANTENNA_LABEL[antenna], signalType: "prueba", label, detail: "Escena de prueba RAD1129.",
    quality, qualityDetail: "calidad de prueba", metrics: [], compatible: true, compatDetail: "compatible (prueba)",
    starseed: null, placement: placeBySector(antenna, id, quality), lastHeard: AHORA - 20_000, actions: [],
    simulated: false, color: ANTENNA_COLOR[antenna], ...o,
  };
}

function registro(id: string, nombre: string, q: number, o: Partial<StarseedIdentity> = {}, extra: Partial<DetectedSignal> = {}): DetectedSignal {
  return base(`neuron:${id}`, "account", nombre, q, {
    signalType: "Neurona StarSeed · registro de cuenta",
    starseed: { via: "neuron-registry", sourceId: id, name: nombre, ownAccount: true, capabilities: [], syncDeviceId: `sync-${id}`, online: true, lastSeenMs: AHORA - 60_000, ...o },
    lastHeard: o.lastSeenMs ?? AHORA - 60_000,
    ...extra,
  });
}

function lan(ip: string, q: number, neurona?: string, nombre?: string): DetectedSignal {
  const id = `lan:${ip}`;
  return base(id, "ip", nombre ?? "Neurona de tu cuenta en esta red", q, {
    signalType: "Faro StarSeed · red local (app nativa)",
    metrics: [{ label: "Dirección en esta red", value: ip }, { label: "Tipo de aparato", value: "desktop" }],
    starseed: { via: "direct-link", sourceId: id, neuronId: neurona, name: nombre ?? null, ownAccount: true, capabilities: [], online: true, lastSeenMs: AHORA - 15_000 },
    lastHeard: AHORA - 15_000,
  });
}

function bt(clave: string, q: number, metros: number, neurona: string, nombre: string): DetectedSignal {
  const id = `ble-directo:${clave}`;
  return reubicar(base(id, "ble", nombre, q, {
    signalType: "Bluetooth directo · neurona StarSeed (app nativa)",
    metrics: [{ label: "Señal", value: `${Math.round(-110 + q * 70)} dBm` }],
    placement: placeByRf("ble", id, metros, q),
    starseed: { via: "direct-link", sourceId: id, neuronId: neurona, name: nombre, ownAccount: true, capabilities: ["Bluetooth directo"], lastSeenMs: AHORA - 4_000 },
    lastHeard: AHORA - 4_000,
  }));
}

export interface EscenaRad1129 {
  senales: DetectedSignal[];
  vivo: VivoMapa;
  yo: EntradaYo;
  contexto: ContextoAgrupar;
}

export function escenaRad1129(foto: string | null = null): EscenaRad1129 {
  const senales: DetectedSignal[] = [
    // Maggabox: registro + Red IP + Bluetooth
    registro("box", "Maggabox", 1, { platform: "linux", deviceKind: "server" }),
    lan("192.0.2.40", 1, "box", "Maggabox"),
    bt("b1", 0.66, 2, "box", "Maggabox"),
    // Maggaphone: registro + Bluetooth (77 · 1 m) + Red IP
    registro("phone", "Maggaphone", 1, { platform: "android", deviceKind: "mobile" }),
    bt("p1", 0.77, 1, "phone", "Maggaphone"),
    lan("192.0.2.41", 0.95, "phone", "Maggaphone"),
    // Maggaboard: registro (desconectada) + Red IP
    registro("board", "Maggaboard", 0.31, { platform: "android", deviceKind: "tablet", online: false, lastSeenMs: AHORA - 3 * 3_600_000 }),
    lan("192.0.2.44", 0.6, "board", "Maggaboard"),
    // iseed (iOS): registro + Bluetooth + Red IP
    registro("iseed", "iseed", 0.9, { platform: "ios", deviceKind: "mobile" }),
    bt("i1", 0.55, 4, "iseed", "iseed"),
    lan("192.0.2.47", 0.8, "iseed", "iseed"),
    // Aparato hermano: comparte la neurona de MaggaBook (la etiqueta cruda que salía en el mapa)
    base(`aparato:${MI_NEURONA}:ap-eb89`, "account", "macos (@aparato-eb89)", 0.95, {
      signalType: "Aparato vinculado · misma neurona",
      metrics: [{ label: "Neurona (apellido)", value: "MaggaBook" }, { label: "Plataforma", value: "macos" }],
      starseed: {
        via: "neuron-registry", sourceId: MI_NEURONA, neuronId: MI_NEURONA, name: "macos", ownAccount: true, platform: "macos", deviceKind: "laptop",
        capabilities: [], syncDeviceId: "ap-eb89", online: true, lastSeenMs: AHORA - 120_000, aparatoHermano: true,
        aparatos: [{ id: "ap-eb89", nombre: "macos", idUnico: "aparato-eb89", color: "#c084fc" }],
      },
      color: "#c084fc",
    }),
    // Router de la red externa
    base("ip:external", "ip", "Red externa", 0.86, {
      signalType: "Wi-Fi · router local",
      metrics: [{ label: "Tipo", value: "Wi-Fi" }, { label: "RTT", value: "38 ms" }],
      lastHeard: AHORA,
    }),
    // Dos faros de tu cuenta sin vínculo: no dicen qué neurona son
    lan("192.0.2.52", 1),
    lan("192.0.2.77", 0.92),
  ];

  const enlace = (clase: ClaseEnlace, latenciaMs: number | null): EnlaceMapa => ({ clase, etiqueta: ETIQUETA_CLASE[clase], latenciaMs });
  const estados = new Map<string, EstadoAparato>([
    ["neuron:box", "activa"], ["neuron:phone", "en-linea"], ["neuron:board", "desconectada"], ["neuron:iseed", "segundo-plano"],
  ]);
  const enlaces = new Map<string, EnlaceMapa>([
    ["neuron:box", enlace("p2p-red-local", 12)], ["neuron:phone", enlace("rele", null)],
    ["neuron:board", enlace("sin-enlace", null)], ["neuron:iseed", enlace("p2p-internet", 48)],
  ]);
  const medios = [
    crearMedio(medioPresencia(MI_NEURONA, "m-app", { tipo: "app-nativa", etiqueta: "StarSeed OS · app nativa (macOS)", visible: false, sid: "ap-eb89" }), "yo", true, false, AHORA),
    crearMedio(medioPresencia("box", "m-box", { etiqueta: "Firefox 140 · maggabox.local:9002", plataforma: "Linux" }), "neuron:box", false, true, AHORA),
  ];
  const vivo: VivoMapa = { enlaces, estados, medios, extras: [], oidas: new Map([["neuron:box", 3]]), presenciaConectada: true };

  const yo: EntradaYo = {
    neuronaId: MI_NEURONA, nombre: "MaggaBook", plataforma: "macOS",
    medio: { id: "m-chrome", tipo: "navegador", etiqueta: "Chrome 156 · localhost:9002" },
    senales: SENALES_MEDIO,
    radio: { estado: "sin-radio", transporte: null, nodos: 0, region: null, gps: false, simulador: false },
  };

  return {
    senales,
    vivo,
    yo,
    contexto: { miNeuronaId: MI_NEURONA, vivo, nombreYo: "MaggaBook", plataformaYo: "macOS", perfilPropio: { ...PERFIL_RAD1129, foto } },
  };
}
