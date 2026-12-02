/**
 * eleccion-enlace — qué enlace usa el transporte universal y cómo reparte un archivo (2026-10-10).
 * ═══════════════════════════════════════════════════════════════════════════════════════════
 * Módulo PURO (sin red, sin DOM, sin `node:*`): lo importan el transporte universal, la interfaz
 * y las pruebas. Contrato: `architecture/transporte-universal-sin-internet.md`.
 *
 * ORDEN (del más directo al menos directo; Alex: «el más directo y eficiente»):
 *   0 · enlace LOCAL emparejado sin internet (código/QR, o abierto solo entre dos apps nativas por su
 *       canal local) y el canal local de la APP NATIVA (`nativo:<ip>`, TCP 47071 con una neurona
 *       vinculada, MLT1107A). Dentro del rango 0 va antes el WebRTC (más rápido); el TCP es el respaldo.
 *   1 · canal WebRTC de la malla de la cuenta o de un vínculo entre cuentas cuya ruta MEDIDA es la
 *       red local (host↔host): se señalizó por internet, pero el tráfico ya va por el Wi-Fi.
 *   2 · ese mismo canal por internet directo (NAT atravesado) o con ruta aún sin medir.
 *   3 · ese mismo canal reenviado por un servidor TURN.
 *   4 · relé cifrado del servidor del OS (solo mensajes).
 *   5 · radio LoRa (Meshtastic): solo mensajes CORTOS.
 * Dentro del mismo rango gana la menor latencia medida y luego la mayor capacidad medida.
 *
 * REPARTO MULTITRAYECTO: adapta la política «masivo» del planificador CAMR
 * (`ai/astraura/mesh/camr/planificador.ts`): por capacidad, troceado, nunca por LoRa. El número de
 * trozos sale de `fragmentosPorMtu` del propio CAMR y el reparto es proporcional a la capacidad
 * MEDIDA de cada enlace; si un enlace no tiene medida, cuenta como la mediana de los medidos (o
 * todos iguales si no hay ninguna). Nada se inventa: sin medida no se finge velocidad.
 *
 * LOCALSEND (§2 de `architecture/repos-libreria-1020d.md`): su protocolo v2 (multidifusión y un
 * HTTPS propio de cada aparato) solo existe en la app nativa y en los servidores —un navegador no
 * lo habla—, solo dentro de la red local y solo para ARCHIVOS. Un enlace local con
 * `protocolo: "localsend"` se descarta para mensajes y flujos, si no se declara el medio emisor
 * (nada se supone) y, para datos privados, si el destino no es de la misma cuenta ni hay vínculo
 * consentido. El motivo del descarte lo dice.
 */

import { fragmentosPorMtu } from "@/ai/astraura/mesh/camr/planificador";
import type { ClaseRuta } from "@/lib/network/estadisticas-enlace";
import { evaluarEnlaces } from "./conectores/planificador-vias";

// (BLE1108A) `ble`: Bluetooth directo entre dos apps nativas (`ble:<id>`, bluetooth-directo-motor.ts).
export type TipoEnlace = "local" | "nativo" | "ble" | "cuenta" | "par" | "rele" | "lora";
export type ClaseEnvio = "mensaje" | "archivo" | "flujo";

/** Protocolo con el que habla el enlace. Ausente = «starseed», el de siempre. */
export type ProtocoloEnlace = "starseed" | "localsend";

/** Dónde corre el extremo que envía. LocalSend solo existe en la app nativa y los servidores. */
export type MedioEmisor = "navegador" | "app-nativa" | "servidor";

/** LoRa (Meshtastic) lleva ~230 B por paquete; dejamos margen para la cabecera del OS. */
export const LORA_MAX_BYTES = 200;

/** A quién va un envío. Basta con UNA identidad que algún enlace alcance. */
export interface DestinoTransporte {
  /** Un enlace concreto (p. ej. «local:ab12»). Si se da, manda sobre todo lo demás. */
  enlaceId?: string;
  /** Aparato de destino (id de sincronización: malla de la cuenta y vínculos). */
  syncDeviceId?: string;
  /** Aparato de destino (id de neurona). */
  neuronDeviceId?: string;
  /** Persona de destino (cuenta): sirve cualquiera de sus aparatos enlazados. */
  uid?: string;
  /** Identidad de malla (huella) para el relé cifrado del servidor. */
  identidadRele?: string;
  /** Número de nodo Meshtastic para LoRa. */
  nodoLora?: number;
}

/** Lo que un enlace sabe del otro extremo (para enrutar; nunca para dar permisos). */
export interface AlcanceEnlace {
  syncDeviceId?: string;
  neuronDeviceId?: string;
  uid?: string;
  /** El enlace llega a cualquier destinatario que se nombre (relé, radio LoRa). */
  difusion?: boolean;
}

export interface EnlaceDisponible {
  id: string;
  tipo: TipoEnlace;
  etiqueta: string;
  alcanza: AlcanceEnlace;
  abierto: boolean;
  /** ¿Funciona ahora mismo sin internet? (medido por la ruta, no supuesto). */
  sinInternet: boolean;
  /** Ruta medida del canal WebRTC (null = sin medir). */
  ruta?: ClaseRuta | null;
  rttMs?: number | null;
  capacidadKbps?: number | null;
  /** Tamaño máximo de un envío por este enlace (bytes). */
  maxBytes?: number;
  admite: Record<ClaseEnvio, boolean>;
  /** Protocolo del enlace (ausente = StarSeed). LocalSend solo vale como enlace local de archivos. */
  protocolo?: ProtocoloEnlace;
  /** Vínculo aceptado con un gesto en persona (código/QR): consentimiento para ESE enlace. */
  consentido?: boolean;
  /**
   * (CIF1108A) Cifrado de punta a punta del enlace: «cifrado», «pendiente» (acordando la sesión) o
   * «sin-cifrar» (el otro lado es una app anterior). Ausente: el enlace lleva su propio cifrado (WebRTC) o no lo dice.
   */
  cifrado?: "cifrado" | "sin-cifrar" | "pendiente";
}

export interface EnlaceElegido {
  enlace: EnlaceDisponible;
  rango: number;
  motivo: string;
}

export interface Descartado {
  id: string;
  tipo: TipoEnlace;
  motivo: string;
}

export interface Eleccion {
  elegidos: EnlaceElegido[];
  descartados: Descartado[];
}

/** Rango de un enlace (0 = el más directo). Ver la cabecera. */
export function rangoEnlace(e: EnlaceDisponible): number {
  switch (e.tipo) {
    case "local":
    case "nativo":
    // (BLE1108A) Directo entre antenas, sin router: rango 0, detrás del WebRTC local y del TCP (más rápidos).
    case "ble":
      return 0;
    case "cuenta":
    case "par":
      if (e.ruta === "misma-red-local") return 1;
      if (e.ruta === "reenviado-turn") return 3;
      return 2;
    case "rele":
      return 4;
    case "lora":
      return 5;
    default:
      return 9;
  }
}

/** Frase corta y honesta de por qué un enlace ocupa su sitio. */
export function motivoRango(e: EnlaceDisponible): string {
  switch (rangoEnlace(e)) {
    case 0:
      if (e.tipo === "nativo" && /^nativo:(awdl:|fe[89ab][0-9a-f]:)/i.test(e.id)) return "Wi‑Fi P2P sin router ni hotspot (AWDL o Wi‑Fi Aware): antes que Bluetooth para lo pesado"; // WFA1109A
      if (e.tipo === "nativo") return "red local de la app nativa (neurona vinculada, sin internet)";
      if (e.tipo === "ble") return "Bluetooth directo entre las dos apps nativas (sin router ni internet)";
      if (e.id.startsWith("local:nativo-")) return "enlace directo por la red local (lo abrieron solas las dos apps nativas)";
      return "enlace directo sin internet (emparejado en persona)";
    case 1:
      return "canal P2P por la red local (ruta medida)";
    case 2:
      return e.ruta === "internet-directo" ? "canal P2P por internet" : "canal P2P (ruta aún sin medir)";
    case 3:
      return "canal P2P reenviado por un servidor TURN";
    case 4:
      return "relé cifrado del servidor del OS";
    case 5:
      return "radio LoRa (solo mensajes cortos)";
    default:
      return "enlace";
  }
}

/** ¿Este enlace llega a ese destino? Puro. */
export function alcanzaDestino(e: EnlaceDisponible, d: DestinoTransporte): boolean {
  if (d.enlaceId) return e.id === d.enlaceId;
  if (e.tipo === "rele") return !!e.alcanza.difusion && !!d.identidadRele;
  if (e.tipo === "lora") return !!e.alcanza.difusion && typeof d.nodoLora === "number";
  const a = e.alcanza;
  if (d.syncDeviceId && a.syncDeviceId === d.syncDeviceId) return true;
  if (d.neuronDeviceId && a.neuronDeviceId === d.neuronDeviceId) return true;
  if (d.uid && a.uid === d.uid) return true;
  return false;
}

/**
 * Orden DENTRO del rango 0: el enlace WebRTC directo (código/QR o abierto por las apps nativas) antes
 * que el canal TCP de la app nativa, que es su respaldo (va al ritmo que marca el limitador del otro).
 */
export function ordenEnRango(e: EnlaceDisponible): number {
  // (BLE1108A) El Bluetooth directo, el último del rango 0: es el que queda cuando no hay router.
  return e.tipo === "ble" ? 2 : e.tipo === "nativo" ? 1 : 0;
}

/**
 * (BLE1108A) Rango de un enlace PARA UN ENVÍO: un archivo de más de 256 KiB por Bluetooth (decenas de
 * KB/s) va detrás de cualquier P2P más rápido, también por internet o TURN; si no hay otro, va por él. Puro.
 */
export function rangoParaEnvio(e: EnlaceDisponible, clase: ClaseEnvio, bytes: number): number {
  if (e.tipo === "ble" && clase === "archivo" && bytes > ARCHIVO_BLE_PREFERENTE_BYTES) return 3.5;
  return rangoEnlace(e);
}

/** (BLE1108A) Por encima de esto un archivo prefiere otro P2P al Bluetooth (`bluetooth-directo.ts`). */
export const ARCHIVO_BLE_PREFERENTE_BYTES = 256 * 1024;

/**
 * Por qué este enlace LocalSend no puede llevar el envío (null = sí puede). Puro.
 * LocalSend v2 solo vale por un enlace local, solo para archivos, solo desde la app nativa o un
 * servidor, y lo privado solo a la misma cuenta o por un vínculo consentido.
 */
export function motivoNoLocalSend(
  e: EnlaceDisponible,
  clase: ClaseEnvio,
  opciones?: Pick<OpcionesEleccion, "clase" | "medioEmisor" | "miUid">,
): string | null {
  if (e.protocolo !== "localsend") return null;
  if (e.tipo !== "local") return "LocalSend solo vale por un enlace local";
  if (clase !== "archivo") {
    return clase === "flujo"
      ? "LocalSend no lleva audio ni vídeo: solo archivos"
      : "LocalSend solo lleva archivos, no mensajes";
  }
  if (opciones?.medioEmisor !== "app-nativa" && opciones?.medioEmisor !== "servidor") {
    return "LocalSend solo desde la app nativa o un servidor: un navegador no habla su protocolo";
  }
  const privado = opciones?.clase === "privado" || opciones?.clase === "interno";
  if (privado) {
    const mismaCuenta = !!opciones?.miUid && e.alcanza.uid === opciones.miUid;
    if (!mismaCuenta && !e.consentido) {
      return "lo privado por LocalSend solo va a aparatos de la misma cuenta o con vínculo consentido";
    }
  }
  return null;
}

/** Frase corta y honesta del enlace LocalSend cuando sí vale. */
export function motivoLocalSend(e: EnlaceDisponible): string {
  return e.consentido
    ? "LocalSend por la red local (vínculo consentido): solo archivos"
    : "LocalSend por la red local (solo archivos; app nativa o servidor)";
}

export interface OpcionesEleccion {
  clase?: "interno" | "privado" | "publico";
  /** Dónde corre este extremo. Sin declararlo, LocalSend no se usa: no se supone. */
  medioEmisor?: MedioEmisor;
  /** Cuenta de este aparato, para reconocer «misma cuenta» en LocalSend. */
  miUid?: string;
  puntuar?: (e: EnlaceDisponible) => number;
}

/**
 * elegirEnlaces — candidatos ORDENADOS para un envío de `clase` y `bytes` a `destino`, con el
 * motivo de cada descarte (para decirlo en la interfaz). Pura y determinista.
 */
export function elegirEnlaces(
  enlaces: EnlaceDisponible[],
  destino: DestinoTransporte,
  clase: ClaseEnvio,
  bytes = 0,
  opciones?: OpcionesEleccion
): Eleccion {
  // (MED1108B) La regla vive en el planificador único de vías; el resultado es el mismo de siempre.
  return evaluarEnlaces(enlaces, destino, clase, bytes, opciones);
}

/** ¿Dos enlaces llegan al MISMO aparato? (por id de sincronización o de neurona). Puro. */
export function mismoAparato(a: AlcanceEnlace, b: AlcanceEnlace): boolean {
  if (a.syncDeviceId && b.syncDeviceId) return a.syncDeviceId === b.syncDeviceId;
  if (a.neuronDeviceId && b.neuronDeviceId) return a.neuronDeviceId === b.neuronDeviceId;
  return false;
}

/**
 * Enlaces P2P que pueden llevar trozos del MISMO archivo a la vez: nunca relé ni LoRa, y solo los
 * que llegan al mismo aparato que el mejor (un destino «persona» puede tener varios aparatos, y
 * repartir un archivo entre aparatos distintos lo rompería). El mejor va primero.
 *
 * El canal TCP de la app nativa (`nativo`) NUNCA reparte con otros: va a su propio ritmo (el limitador
 * del otro) y frenaría a un canal WebRTC. Si es el mejor y hay un canal WebRTC al MISMO aparato, el
 * archivo va por el WebRTC; si no lo hay, va solo por el TCP.
 */
export function enlacesParaReparto(eleccion: Eleccion): EnlaceDisponible[] {
  const p2p = eleccion.elegidos
    .map((x) => x.enlace)
    .filter((e) => e.tipo === "local" || e.tipo === "nativo" || e.tipo === "ble" || e.tipo === "cuenta" || e.tipo === "par");
  if (p2p.length <= 1) return p2p;
  const primero = p2p[0];
  // (BLE1108A) El Bluetooth directo nunca reparte (a decenas de KB/s frenaría a los demás): si es el mejor
  // —archivo pequeño, o ningún P2P más rápido llega—, va solo por él; si no, se queda fuera del reparto.
  if (primero.tipo === "ble") return [primero];
  if (p2p.some((e) => e.tipo === "ble")) return enlacesParaReparto({ ...eleccion, elegidos: eleccion.elegidos.filter((x) => x.enlace.tipo !== "ble") });
  const webrtc = p2p.filter((e) => e.tipo !== "nativo");
  const candidatos = primero.tipo === "nativo" ? webrtc.filter((e) => mismoAparato(primero.alcanza, e.alcanza)) : webrtc;
  if (!candidatos.length) return [primero];
  const [mejor, ...resto] = candidatos;
  return [mejor, ...resto.filter((e) => mismoAparato(mejor.alcanza, e.alcanza))];
}

/** Peso de cada enlace para el reparto: su capacidad medida, o la mediana de los medidos, o 1. */
export function pesosPorCapacidad(enlaces: Array<{ id: string; capacidadKbps?: number | null }>): Array<{ id: string; peso: number }> {
  const medidas = enlaces
    .map((e) => e.capacidadKbps)
    .filter((c): c is number => typeof c === "number" && Number.isFinite(c) && c > 0)
    .sort((a, b) => a - b);
  const mediana = medidas.length ? medidas[Math.floor((medidas.length - 1) / 2)] : 1;
  return enlaces.map((e) => {
    const c = e.capacidadKbps;
    return { id: e.id, peso: typeof c === "number" && Number.isFinite(c) && c > 0 ? c : mediana };
  });
}

/**
 * planReparto — cuántos trozos de `bytes` (en trozos de `tamTrozo`) lleva cada enlace, en
 * proporción a su peso (método del mayor resto). Siempre suma el total. Puro.
 */
export function planReparto(
  bytes: number,
  tamTrozo: number,
  enlaces: Array<{ id: string; capacidadKbps?: number | null }>,
): { trozos: number; porEnlace: Record<string, number> } {
  const trozos = Math.max(bytes > 0 ? 1 : 0, fragmentosPorMtu(bytes, tamTrozo));
  const porEnlace: Record<string, number> = {};
  if (!enlaces.length || trozos === 0) return { trozos, porEnlace };
  const pesos = pesosPorCapacidad(enlaces);
  const total = pesos.reduce((s, p) => s + p.peso, 0);
  const cuotas = pesos.map((p) => ({ id: p.id, exacta: (trozos * p.peso) / total }));
  let asignados = 0;
  for (const c of cuotas) {
    porEnlace[c.id] = Math.floor(c.exacta);
    asignados += porEnlace[c.id];
  }
  const restos = [...cuotas].sort((a, b) => b.exacta - Math.floor(b.exacta) - (a.exacta - Math.floor(a.exacta)) || (a.id < b.id ? -1 : 1));
  for (let i = 0; asignados < trozos; i = (i + 1) % restos.length) {
    porEnlace[restos[i].id] += 1;
    asignados += 1;
  }
  return { trozos, porEnlace };
}

/**
 * Selector ponderado suave (el de nginx): reparte en el ORDEN de envío intercalando enlaces según
 * su peso (con 3:1 sale A A B A A A B A…, no AAA…B). `excluir` salta enlaces llenos o caídos en esa
 * vuelta sin perder la proporción del resto. Determinista.
 */
export interface SelectorPonderado {
  siguiente(excluir?: ReadonlySet<string>): string | null;
}

export function crearSelectorPonderado(pesos: Array<{ id: string; peso: number }>): SelectorPonderado {
  const estado = pesos
    .filter((p) => Number.isFinite(p.peso) && p.peso > 0)
    .map((p) => ({ id: p.id, peso: p.peso, actual: 0 }));
  return {
    siguiente(excluir) {
      const vivos = estado.filter((e) => !excluir?.has(e.id));
      if (!vivos.length) return null;
      const total = vivos.reduce((s, e) => s + e.peso, 0);
      let mejor = vivos[0];
      for (const e of vivos) {
        e.actual += e.peso;
        if (e.actual > mejor.actual) mejor = e;
      }
      mejor.actual -= total;
      return mejor.id;
    },
  };
}

/* ══════════════════════════════════════════════════════════════════════════════════════════════
 * SELECTOR UNIFICADO DE CAMINOS (MAL1201A · 2026-12-02)
 * ═════════════════════════════════════════════════════════════════════════════════════════════
 * Un solo elector para el control (y reutilizable por archivos, llamadas, internet compartido y
 * apps en nodos): mide a la vez todos los carriles disponibles de la pareja (latencia, caudal,
 * pérdidas) y asigna cada función a su mejor carril — entrada y órdenes al de menor latencia,
 * vídeo al de más caudal, fragmentado por varios carriles a la vez cuando uno no basta —,
 * con preferencia por lo directo cuando los aparatos están cerca y el router solo cuando gana
 * claramente o no hay otro; reevalúa en marcha y cambia sin cortar la sesión.
 *
 * Usa `decidirPareja` de `matriz-enlaces.ts` como base (orden AWDL > WiFi-Aware > WiFi-Direct >
 * BLE-L2CAP > BLE-GATT > LAN-TCP) y mide los carriles que la matriz dice que caben.
 */

import { decidirPareja, type Lana, type NeuronaLanas, type DecisionPareja } from "./matriz-enlaces";

/** Medida instantánea de un carril (solo para el selector; la medición real la hace el transporte). */
export interface MedidaCarril {
  lana: Lana;
  rttMs: number | null;       // null = no medido
  caudalKbps: number | null;  // null = no medido
  perdidasPct: number | null; // null = no medido
}

/** Resultado de la elección para una función concreta. */
export interface EleccionFuncion {
  lana: Lana;
  /** Qué carril ganó (para el registro honesto). */
  motivo: string;
  /** Medidas que se tuvieron en cuenta (para el registro). */
  medidas: MedidaCarril;
}

/** Registro honesto de una sesión: qué carriles había, cuáles se midieron, por qué ganó cada uno. */
export interface RegistroSesion {
  carrilesDisponibles: Lana[];
  carrilesMedidos: Array<{ lana: Lana; rttMs: number | null; caudalKbps: number | null; perdidasPct: number | null }>;
  eleccion: {
    ordenes: EleccionFuncion | null;
    video: EleccionFuncion | null;
    multitrayecto: Array<{ lana: Lana; porcentaje: number; motivo: string }>;
  };
}

/** Opciones para el selector unificado. */
export interface OpcionesSelectorUnificado {
  /** Neurona local (con sus lanas ya calculadas). */
  yo: NeuronaLanas;
  /** Neurona remota (con sus lanas anunciadas o inferidas). */
  remota: NeuronaLanas;
  /** ¿Están en la misma red local? (undefined = condicional). */
  mismaRed?: boolean;
  /** Carriles que fallaron hace poco con esta pareja (en espera): salen y entra el siguiente. */
  caidas?: ReadonlySet<Lana> | readonly Lana[];
  /** Medidas actuales de los carriles (las mide el transporte; aquí solo se usan). */
  medidas?: ReadonlyMap<Lana, MedidaCarril>;
  /** Umbral para considerar que el router "gana claramente" (fracción de mejora en latencia/caudal). */
  umbralRouterClaro?: number; // 0.3 = 30% mejor
}

/**
 * selectorUnificado — el elector único de caminos para el control (y reutilizable).
 * Devuelve qué carril lleva cada función y el registro honesto de la decisión.
 * Puro y determinista (las medidas vienen de fuera; sin medida, el carril cuenta como "sin medir").
 */
export function selectorUnificado(opts: OpcionesSelectorUnificado): {
  ordenes: EleccionFuncion | null;
  video: EleccionFuncion | null;
  multitrayecto: Array<{ lana: Lana; porcentaje: number; motivo: string }>;
  registro: RegistroSesion;
} {
  const { yo, remota, mismaRed, caidas, medidas = new Map(), umbralRouterClaro = 0.3 } = opts;

  // 1) Preguntar a la matriz qué carriles directos caben entre ESTAS dos neuronas, en orden.
  const decision: DecisionPareja = decidirPareja(yo, remota, { mismaRed, caidas });
  const carrilesDisponibles = decision.lanas.map((d) => d.lana);

  // 2) Preparar medidas para los carriles disponibles (los que no tienen medida, null).
  const carrilesConMedida: MedidaCarril[] = carrilesDisponibles.map((lana) => {
    const m = medidas.get(lana);
    return {
      lana,
      rttMs: m?.rttMs ?? null,
      caudalKbps: m?.caudalKbps ?? null,
      perdidasPct: m?.perdidasPct ?? null,
    };
  });

  // 3) Elegir carril para ÓRDENES: el de MENOR latencia medida.
  //    Sin medir: cuenta como RTT_SIN_MEDIR_MS (peor que cualquiera medido razonable).
  const RTT_SIN_MEDIR_MS = 400;
  const mejorOrdenes = carrilesConMedida.reduce((mejor, actual) => {
    const rttMejor = mejor.rttMs ?? RTT_SIN_MEDIR_MS;
    const rttActual = actual.rttMs ?? RTT_SIN_MEDIR_MS;
    if (rttActual < rttMejor) return actual;
    if (rttActual === rttMejor && (actual.caudalKbps ?? 0) > (mejor.caudalKbps ?? 0)) return actual;
    return mejor;
  }, carrilesConMedida[0]);

  const eleccionOrdenes: EleccionFuncion = {
    lana: mejorOrdenes.lana,
    motivo: mejorOrdenes.rttMs !== null
      ? `menor latencia medida (${mejorOrdenes.rttMs} ms)`
      : "menor latencia (sin medir, por orden de matriz)",
    medidas: mejorOrdenes,
  };

  // 4) Elegir carril para VÍDEO: el de MAYOR caudal medido.
  //    Sin medir: cuenta como 0 (peor que cualquiera medido).
  const mejorVideo = carrilesConMedida.reduce((mejor, actual) => {
    const capMejor = mejor.caudalKbps ?? 0;
    const capActual = actual.caudalKbps ?? 0;
    if (capActual > capMejor) return actual;
    if (capActual === capMejor && (actual.rttMs ?? RTT_SIN_MEDIR_MS) < (mejor.rttMs ?? RTT_SIN_MEDIR_MS)) return actual;
    return mejor;
  }, carrilesConMedida[0]);

  const eleccionVideo: EleccionFuncion = {
    lana: mejorVideo.lana,
    motivo: mejorVideo.caudalKbps !== null
      ? `mayor caudal medido (${mejorVideo.caudalKbps} kbps)`
      : "mayor caudal (sin medir, por orden de matriz)",
    medidas: mejorVideo,
  };

  // 5) MULTITRAYECTO: usar todos los carriles directos que midan algo (WiFi P2P + Bluetooth + LAN).
  //    Reparto proporcional a la capacidad medida (peso = caudal / (1 + latencia/250)).
  //    Ver `canal-multitrayecto-vias.ts` para la lógica completa.
  const multitrayecto = carrilesConMedida
    .filter((m) => m.caudalKbps !== null && m.caudalKbps > 0)
    .map((m) => ({
      lana: m.lana,
      peso: m.caudalKbps! / (1 + (m.rttMs ?? 0) / 250),
    }))
    .sort((a, b) => b.peso - a.peso);

  const totalPeso = multitrayecto.reduce((s, m) => s + m.peso, 0);
  const repartoMultitrayecto = multitrayecto.length > 1
    ? multitrayecto.map((m) => ({
        lana: m.lana,
        porcentaje: Math.round((m.peso / totalPeso) * 100),
        motivo: `multitrayecto por caudal (${m.peso.toFixed(0)} peso)`,
      }))
    : [];

  // 6) Registro honesto.
  const registro: RegistroSesion = {
    carrilesDisponibles,
    carrilesMedidos: carrilesConMedida.map((m) => ({
      lana: m.lana,
      rttMs: m.rttMs,
      caudalKbps: m.caudalKbps,
      perdidasPct: m.perdidasPct,
    })),
    eleccion: {
      ordenes: eleccionOrdenes,
      video: eleccionVideo,
      multitrayecto: repartoMultitrayecto,
    },
  };

  return {
    ordenes: eleccionOrdenes,
    video: eleccionVideo,
    multitrayecto: repartoMultitrayecto,
    registro,
  };
}

/**
 * Evalúa si el router (lan-tcp) gana claramente sobre el mejor carril directo.
 * Se usa para decidir si saltar a la red local aunque haya carriles directos.
 */
export function routerGanaClaro(
  mejorDirecto: MedidaCarril,
  router: MedidaCarril,
  umbral: number = 0.3
): boolean {
  if (router.rttMs === null || mejorDirecto.rttMs === null) return false;
  const mejoraLatencia = (mejorDirecto.rttMs - router.rttMs) / mejorDirecto.rttMs;
  const mejoraCaudal = router.caudalKbps !== null && mejorDirecto.caudalKbps !== null
    ? (router.caudalKbps - mejorDirecto.caudalKbps) / mejorDirecto.caudalKbps
    : 0;
  return mejoraLatencia >= umbral || mejoraCaudal >= umbral;
}
