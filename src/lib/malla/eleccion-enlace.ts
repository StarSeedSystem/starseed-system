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
import { lanaDeEnlace, type Lana } from "./matriz-enlaces";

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
  /** (MAL1201A) Registro honesto del elector de caminos cuando se pidió una `funcion`. */
  auto?: RegistroAutoenrutado;
  /** (MAL1201A) Reparto fragmentado por varios carriles cuando la funcion es vídeo o archivo. */
  reparto?: PlanFragmentado;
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
  /**
   * (MAL1201A) Función que viaja por este envío. Con ella, `elegirEnlaces` aplica el elector único de
   * caminos (directo primero, medido, con histéresis y fragmentado) en vez del orden estático.
   */
  funcion?: FuncionCamino;
  /** (MAL1201A) Carril en uso en la ronda anterior (para la histéresis). */
  previo?: PrevioCarril | null;
  /** (MAL1201A) Reloj lógico (ms epoch) para la permanencia del carril. */
  ahora?: number;
  /** (MAL1201A) Carriles que acaban de fallar: se saltan. */
  fallidos?: ReadonlySet<string>;
  /** (MAL1201A) Caudal que necesita la función (kbps): si el mejor carril no llega, fragmenta. */
  umbralKbps?: number;
}

/** (MAL1201A) Trozo por defecto del reparto fragmentado del elector (32 KiB, como el planificador). */
const TROZO_FRAGMENTACION_AUTO_BYTES = 32 * 1024;

/**
 * elegirEnlaces — candidatos ORDENADOS para un envío de `clase` y `bytes` a `destino`, con el
 * motivo de cada descarte (para decirlo en la interfaz). Pura y determinista.
 *
 * (MAL1201A) Si `opciones.funcion` viene dada, el orden lo decide el ELECTOR ÚNICO DE CAMINOS
 * (`elegirCarrilAuto`): mide lo conocido de cada carril de la pareja y prefiere lo directo, con
 * histéresis; para vídeo/archivo reparte por varios carriles cifrados cuando uno no basta
 * (`planFragmentado`) y deja un registro honesto (`registroAutoenrutado`). Sin `funcion`, el
 * resultado es exactamente el de siempre (planificador único de vías).
 */
export function elegirEnlaces(
  enlaces: EnlaceDisponible[],
  destino: DestinoTransporte,
  clase: ClaseEnvio,
  bytes = 0,
  opciones?: OpcionesEleccion
): Eleccion {
  // (MED1108B) La regla vive en el planificador único de vías; el resultado es el mismo de siempre.
  const base = evaluarEnlaces(enlaces, destino, clase, bytes, opciones);
  const funcion = opciones?.funcion;
  if (!funcion || !base.elegidos.length) return base;

  // (MAL1201A) Traducimos los enlaces elegidos a los carriles de la matriz con lo ya MEDIDO (nada se
  // inventa: sin medida, null). `lan-tcp` es el router; el resto de carriles van directos.
  const ahora = opciones.ahora ?? 0;
  const fallidos = opciones.fallidos;
  const carriles: CarrilMedido[] = [];
  for (const x of base.elegidos) {
    const lana = lanaDeEnlace(x.enlace.id, x.enlace.tipo);
    if (!lana) continue;
    const rtt = x.enlace.rttMs;
    const kbps = x.enlace.capacidadKbps;
    carriles.push({
      lana,
      enlaceId: x.enlace.id,
      directo: lana !== "lan-tcp",
      abierto: x.enlace.abierto,
      cifrado: x.enlace.cifrado === "cifrado",
      rttMs: typeof rtt === "number" && Number.isFinite(rtt) ? rtt : null,
      kbps: typeof kbps === "number" && Number.isFinite(kbps) && kbps > 0 ? kbps : null,
      perdidas: null,
    });
  }

  const asignacion = elegirCarrilAuto(carriles, funcion, opciones.previo ?? null, { ahora, fallidos });
  const reparto =
    funcion === "video" || funcion === "archivo"
      ? planFragmentado(carriles, funcion, bytes, TROZO_FRAGMENTACION_AUTO_BYTES, { ahora, fallidos, umbralKbps: opciones.umbralKbps })
      : undefined;
  const auto = registroAutoenrutado(carriles, [{ funcion, asignacion }]);

  // El carril elegido va primero; el resto conserva el orden del planificador.
  const elegidoId = asignacion.carril?.enlaceId;
  const elegido = elegidoId ? base.elegidos.find((x) => x.enlace.id === elegidoId) : undefined;
  const elegidos = elegido ? [elegido, ...base.elegidos.filter((x) => x.enlace.id !== elegidoId)] : base.elegidos;

  return { ...base, elegidos, auto, ...(reparto ? { reparto } : {}) };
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

/* ═══════════════════════════════════════════════════════════════════════════════════════════
 * ELECTOR ÚNICO DE CAMINOS — autoenrutamiento directo primero (MAL1201A · 2026-11-30).
 * ═══════════════════════════════════════════════════════════════════════════════════════════
 * Principio de Maggasukha: la malla une los aparatos DIRECTO, sin router; el router es un nodo
 * más. El elector mide a la vez TODOS los carriles de la pareja (latencia, caudal, pérdidas) y
 * asigna cada función a su mejor carril —entrada y órdenes al de MENOR latencia, vídeo y archivo
 * al de MÁS caudal—, con preferencia por lo directo: el router solo gana cuando es CLARAMENTE
 * mejor o no queda ningún carril directo. Reevalúa en marcha con histéresis (no cambia por un
 * espejo) y fragmenta por varios carriles cifrados cuando uno no basta (reusa `planReparto`).
 *
 * DIAGNÓSTICO (por qué el control no usaba el orden de la matriz, con archivo y línea):
 *   · El «automático» del control elige entre `CandidatoMedio` del transporte universal, no entre
 *     los seis carriles de `matriz-enlaces.ts`: `src/lib/control-remoto/auto-enlace.ts:77`
 *     (`enlacesAuto`) solo mira `candidatos` y descarta `relevo:*`; nunca llama a `decidirPareja`.
 *   · Un WebRTC en la MISMA red se clasifica «red-local» (= wifi-router), no wifi-directo:
 *     `src/lib/control-remoto/medio.ts:90` (`medioDeEnlaceUsado`, rama `case "local"`) y
 *     `src/lib/control-remoto/medio.ts:156` (`medioDeEstadisticas`, `misma-red-local` → red-local).
 *   · La matriz (`src/lib/malla/matriz-enlaces.ts:336` `decidirPareja`) solo la consultan la prueba
 *     de control (`src/lib/control-remoto/prueba-control.ts:23`) y `ejecutores.ts:23`, NO la sesión
 *     real (`medio-estado.ts:399` → `enlacesAuto`). Por eso awdl, wifi-aware, wifi-direct y
 *     ble-l2cap no llevaban ni entrada ni vídeo, aunque la matriz ya los ordena.
 * Este elector es la costura única y reutilizable (control, archivos, llamadas, internet compartido
 * y apps en nodos) que consume los carriles de la matriz con sus medidas y decide sin router.
 */

/** Qué lleva un carril: entrada/órdenes (latencia), vídeo/archivo (caudal), control (latencia). */
export type FuncionCamino = "entrada" | "ordenes" | "control" | "video" | "archivo";

export type CriterioCamino = "latencia" | "caudal";

/** La función manda el criterio: lo interactivo va por latencia; lo pesado, por caudal. Puro. */
export function criterioDeFuncion(f: FuncionCamino): CriterioCamino {
  return f === "video" || f === "archivo" ? "caudal" : "latencia";
}

/** Un carril de la pareja con lo MEDIDO (nada se inventa: sin medida, null). */
export interface CarrilMedido {
  lana: Lana;
  enlaceId: string;
  /** ¿Va directo entre los dos aparatos, sin router ni hotspot? */
  directo: boolean;
  abierto: boolean;
  /** ¿Cifrado de extremo a extremo? Solo los cifrados fragmentan. */
  cifrado: boolean;
  rttMs: number | null;
  kbps: number | null;
  /** Pérdidas medidas (0..1); null = sin medir. */
  perdidas: number | null;
}

/** Un carril no se deja por otro antes de tanto tiempo (salvo que falle o se caiga). */
export const PERMANENCIA_CARRIL_MS = 6_000;
/** Para dejar el carril en uso por otro de latencia mejor: al menos esta fracción y estos ms. */
export const MEJORA_RTT_CARRIL_MS = 15;
export const MEJORA_RTT_CARRIL_FRACCION = 0.3;
/** Para dejar el carril en uso por otro de más caudal: al menos esta fracción más. */
export const MEJORA_CAUDAL_CARRIL_FRACCION = 0.5;
/** Un carril sin latencia medida cuenta como esto al ordenar (peor que uno medido razonable). */
export const RTT_SIN_MEDIR_CARRIL_MS = 400;

export interface PrevioCarril {
  enlaceId: string;
  /** Desde cuándo está en uso (ms epoch). */
  desde: number;
}

export type CausaCarril =
  | "inicial"
  | "mejor-latencia"
  | "mas-caudal"
  | "router-gana-claro"
  | "mejor-directo"
  | "fallo-del-anterior"
  | "anterior-caido"
  | "sin-carriles"
  | "sigue";

export interface AsignacionCarril {
  /** El carril que debe llevar la función; null = ninguno vivo. */
  carril: CarrilMedido | null;
  previo: PrevioCarril | null;
  /** ¿Cambió respecto al previo? (hay que registrar `autoenrutado cambio`). */
  cambia: boolean;
  causa: CausaCarril;
  /** Frase corta y honesta de por qué. */
  motivo: string;
}

export interface OpcionesCarril {
  ahora: number;
  /** Carriles que acaban de fallar (se saltan). */
  fallidos?: ReadonlySet<string>;
}

const rttDe = (c: CarrilMedido): number =>
  typeof c.rttMs === "number" && Number.isFinite(c.rttMs) ? c.rttMs : RTT_SIN_MEDIR_CARRIL_MS;
const kbpsDe = (c: CarrilMedido): number =>
  typeof c.kbps === "number" && Number.isFinite(c.kbps) && c.kbps > 0 ? c.kbps : 0;

function porLatencia(a: CarrilMedido, b: CarrilMedido): number {
  return rttDe(a) - rttDe(b) || kbpsDe(b) - kbpsDe(a) || (a.enlaceId < b.enlaceId ? -1 : a.enlaceId > b.enlaceId ? 1 : 0);
}
function porCaudal(a: CarrilMedido, b: CarrilMedido): number {
  return kbpsDe(b) - kbpsDe(a) || rttDe(a) - rttDe(b) || (a.enlaceId < b.enlaceId ? -1 : a.enlaceId > b.enlaceId ? 1 : 0);
}
function ordenarCarriles(lista: readonly CarrilMedido[], criterio: CriterioCamino): CarrilMedido[] {
  return [...lista].sort(criterio === "latencia" ? porLatencia : porCaudal);
}

/** ¿El candidato es CLARAMENTE mejor que el actual (para dejarlo)? Puro. */
export function carrilClaramenteMejor(cand: CarrilMedido, actual: CarrilMedido, criterio: CriterioCamino): boolean {
  if (criterio === "latencia") {
    const dif = rttDe(actual) - rttDe(cand);
    return dif >= MEJORA_RTT_CARRIL_MS && dif >= rttDe(actual) * MEJORA_RTT_CARRIL_FRACCION && (cand.rttMs !== null || actual.rttMs === null);
  }
  return kbpsDe(cand) > 0 && kbpsDe(cand) >= kbpsDe(actual) * (1 + MEJORA_CAUDAL_CARRIL_FRACCION);
}

function describeCarril(c: CarrilMedido): string {
  const bits = [c.lana, c.directo ? "directo" : "por router"];
  if (c.cifrado) bits.push("cifrado");
  if (typeof c.rttMs === "number" && Number.isFinite(c.rttMs)) bits.push(`${Math.round(c.rttMs)} ms`);
  if (typeof c.kbps === "number" && Number.isFinite(c.kbps) && c.kbps > 0) bits.push(`${Math.round(c.kbps)} kbps`);
  if (typeof c.perdidas === "number" && Number.isFinite(c.perdidas)) bits.push(`${Math.round(c.perdidas * 100)} % pérd.`);
  return bits.join(" ");
}

const CAUSA_TXT: Readonly<Record<CausaCarril, string>> = {
  inicial: "primer carril de la sesión",
  "mejor-latencia": "gana por menor latencia medida",
  "mas-caudal": "gana por más caudal medido",
  "router-gana-claro": "el router gana claramente al directo",
  "mejor-directo": "se prefiere el directo frente al router",
  "fallo-del-anterior": "el carril anterior falló",
  "anterior-caido": "el carril anterior ya no está",
  "sin-carriles": "no hay carril abierto",
  sigue: "sigue el carril en uso",
};

function motivoDe(causa: CausaCarril, c: CarrilMedido | null): string {
  return c ? `${describeCarril(c)}: ${CAUSA_TXT[causa]}` : CAUSA_TXT[causa];
}

/**
 * elegirCarrilAuto — el carril que debe llevar `funcion` AHORA, con preferencia por lo directo y
 * histéresis. Puro y determinista. Un carril no-directo (router) solo se elige sobre un directo si
 * es CLARAMENTE mejor; sin ningún directo vivo, se usa el mejor no-directo. Un carril en uso no se
 * deja por otro que no sea claramente mejor ni antes de `PERMANENCIA_CARRIL_MS`, salvo que falle o
 * desaparezca. Nunca lanza.
 */
export function elegirCarrilAuto(
  carriles: readonly CarrilMedido[],
  funcion: FuncionCamino,
  previo: PrevioCarril | null,
  opciones: OpcionesCarril,
): AsignacionCarril {
  const criterio = criterioDeFuncion(funcion);
  const vivos = carriles.filter((c) => c.abierto && !opciones.fallidos?.has(c.enlaceId));
  if (!vivos.length) {
    return { carril: null, previo: null, cambia: previo !== null, causa: "sin-carriles", motivo: motivoDe("sin-carriles", null) };
  }
  const directos = vivos.filter((c) => c.directo);
  const mejorTodos = ordenarCarriles(vivos, criterio)[0];
  // Preferencia por lo directo: el router solo gana si es CLARAMENTE mejor que el mejor directo.
  let objetivo = mejorTodos;
  let preferencia: CausaCarril | null = null;
  if (directos.length && !mejorTodos.directo) {
    const mejorDirecto = ordenarCarriles(directos, criterio)[0];
    if (carrilClaramenteMejor(mejorTodos, mejorDirecto, criterio)) {
      objetivo = mejorTodos;
      preferencia = "router-gana-claro";
    } else {
      objetivo = mejorDirecto;
      preferencia = "mejor-directo";
    }
  }
  const actual = previo ? vivos.find((c) => c.enlaceId === previo.enlaceId) : undefined;
  if (!previo) {
    return { carril: objetivo, previo: { enlaceId: objetivo.enlaceId, desde: opciones.ahora }, cambia: true, causa: "inicial", motivo: motivoDe("inicial", objetivo) };
  }
  if (!actual) {
    const fallo = !!opciones.fallidos?.has(previo.enlaceId);
    const causa: CausaCarril = fallo ? "fallo-del-anterior" : "anterior-caido";
    return { carril: objetivo, previo: { enlaceId: objetivo.enlaceId, desde: opciones.ahora }, cambia: true, causa, motivo: motivoDe(causa, objetivo) };
  }
  if (objetivo.enlaceId === actual.enlaceId) {
    return { carril: actual, previo, cambia: false, causa: "sigue", motivo: motivoDe("sigue", actual) };
  }
  // El anterior sigue vivo: solo se deja por uno CLARAMENTE mejor y pasado el tiempo de permanencia.
  if (opciones.ahora - previo.desde < PERMANENCIA_CARRIL_MS) {
    return { carril: actual, previo, cambia: false, causa: "sigue", motivo: motivoDe("sigue", actual) };
  }
  if (carrilClaramenteMejor(objetivo, actual, criterio)) {
    const causa: CausaCarril = preferencia ?? (criterio === "latencia" ? "mejor-latencia" : "mas-caudal");
    return { carril: objetivo, previo: { enlaceId: objetivo.enlaceId, desde: opciones.ahora }, cambia: true, causa, motivo: motivoDe(causa, objetivo) };
  }
  return { carril: actual, previo, cambia: false, causa: "sigue", motivo: motivoDe("sigue", actual) };
}

export interface PlanFragmentado {
  trozos: number;
  /** Trozos por enlaceId (suma exactamente `trozos`). */
  porCarril: Record<string, number>;
  /** EnlaceIds que llevan trozos, el mejor primero. */
  carriles: string[];
  /** ¿Se reparte de verdad por más de un carril? */
  fragmentado: boolean;
  motivo: string;
}

/**
 * planFragmentado — reparte `bytes` por varios carriles CIFRADOS a la vez cuando el mejor no basta
 * (su caudal < `umbralKbps`), o por el mejor solo si uno basta. Reusa `planReparto` (proporcional a
 * la capacidad medida). Puro; nunca lanza.
 */
export function planFragmentado(
  carriles: readonly CarrilMedido[],
  funcion: FuncionCamino,
  bytes: number,
  tamTrozo: number,
  opciones: OpcionesCarril & { umbralKbps?: number },
): PlanFragmentado {
  const vivos = carriles.filter((c) => c.abierto && !opciones.fallidos?.has(c.enlaceId));
  const cifrados = vivos.filter((c) => c.cifrado);
  const base = cifrados.length ? cifrados : vivos;
  const orden = ordenarCarriles(base, criterioDeFuncion(funcion));
  if (!orden.length) return { trozos: 0, porCarril: {}, carriles: [], fragmentado: false, motivo: "no hay carriles abiertos" };
  const umbral = opciones.umbralKbps ?? 0;
  const mejor = orden[0];
  const unoBasta = orden.length === 1 || kbpsDe(mejor) >= umbral || bytes <= tamTrozo;
  const elegidos = unoBasta ? [mejor] : orden;
  const plan = planReparto(bytes, tamTrozo, elegidos.map((c) => ({ id: c.enlaceId, capacidadKbps: c.kbps })));
  return {
    trozos: plan.trozos,
    porCarril: plan.porEnlace,
    carriles: elegidos.map((c) => c.enlaceId),
    fragmentado: elegidos.length > 1 && plan.trozos > 1,
    motivo: unoBasta ? `un carril basta (${mejor.lana})` : `fragmentado por ${elegidos.length} carriles cifrados`,
  };
}

export interface RegistroCarril {
  lana: Lana;
  enlaceId: string;
  directo: boolean;
  cifrado: boolean;
  /** ¿Se midió algo (latencia o caudal)? */
  medido: boolean;
  rttMs: number | null;
  kbps: number | null;
  perdidas: number | null;
}

export interface RegistroAutoenrutado {
  /** Carriles que había (lanas anunciadas), sin repetir. */
  presentes: Lana[];
  /** Los mismos carriles con lo medido. */
  medidos: RegistroCarril[];
  /** Función → enlaceId que la llevó («ninguno» si no hubo). */
  asignacion: Partial<Record<FuncionCamino, string>>;
  /** Función → por qué ganó ese carril. */
  motivos: Partial<Record<FuncionCamino, string>>;
  /** Línea `autoenrutado …` para el registro de la sesión. */
  linea: string;
}

/** Línea `autoenrutado carriles=… medidos=… asignacion=…` (estilo clave=valor del resto). Pura. */
export function lineaRegistroAuto(
  presentes: readonly Lana[],
  medidos: readonly RegistroCarril[],
  asignacion: Readonly<Record<string, string | undefined>>,
): string {
  const carriles = presentes.length ? presentes.join(",") : "ninguno";
  const med = medidos
    .filter((m) => m.medido)
    .map((m) => `${m.lana}:${m.directo ? "d" : "r"}${m.rttMs != null ? `/${Math.round(m.rttMs)}ms` : ""}${m.kbps != null && m.kbps > 0 ? `/${Math.round(m.kbps)}k` : ""}`)
    .join(" ");
  const asign = Object.entries(asignacion).map(([k, v]) => `${k}=${v ?? "ninguno"}`).join(" ");
  return `autoenrutado carriles=${carriles} medidos=${med || "ninguno-medido"} asignacion=${asign || "ninguna"}`;
}

/** Registro honesto de la sesión: qué carriles había, cuáles se midieron y por dónde fue cada función. Puro. */
export function registroAutoenrutado(
  carriles: readonly CarrilMedido[],
  asignaciones: ReadonlyArray<{ funcion: FuncionCamino; asignacion: AsignacionCarril }>,
): RegistroAutoenrutado {
  const presentes = Array.from(new Set(carriles.map((c) => c.lana)));
  const medidos: RegistroCarril[] = carriles.map((c) => ({
    lana: c.lana,
    enlaceId: c.enlaceId,
    directo: c.directo,
    cifrado: c.cifrado,
    medido: (typeof c.rttMs === "number" && Number.isFinite(c.rttMs)) || (typeof c.kbps === "number" && Number.isFinite(c.kbps) && c.kbps > 0),
    rttMs: c.rttMs,
    kbps: c.kbps,
    perdidas: c.perdidas,
  }));
  const asignacion: Partial<Record<FuncionCamino, string>> = {};
  const motivos: Partial<Record<FuncionCamino, string>> = {};
  for (const a of asignaciones) {
    asignacion[a.funcion] = a.asignacion.carril?.enlaceId ?? "ninguno";
    motivos[a.funcion] = a.asignacion.motivo;
  }
  return { presentes, medidos, asignacion, motivos, linea: lineaRegistroAuto(presentes, medidos, asignacion) };
}
