/**
 * eleccion-enlace — qué enlace usa el transporte universal y cómo reparte un archivo (2026-10-10).
 * ══════════════════════════════════════════════════════════════════════════════════════════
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
import type { DecisionPareja, Lana } from "@/lib/malla/matriz-enlaces";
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

/** Lo que un enlace sabe del otro extremo (para enrutar; nunca para dar permisos). */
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
  /** Dónde corre este extremo (LocalSend solo desde la app nativa o un servidor). */
  medioEmisor?: MedioEmisor;
  /** Cuenta de este aparato, para reconocer «misma cuenta» en LocalSend. */
  miUid?: string;
  puntuar?: (e: EnlaceDisponible) => number;
}

/* ═════════════════════════ MAL1201A · elector de caminos ═════════════════════════ */

/** Lana de la matriz de enlaces. */
export type Lana = "awdl" | "wifi-aware" | "wifi-direct" | "ble-l2cap" | "ble-gatt" | "lan-tcp";

/** Funciones que el elector reparte entre carriles en una sesión remota. */
export type FuncionElectoral = "entrada" | "ordenes" | "video" | "telemetria";

/** Qué requiere cada función: latencia (baja) o caudal (alto). */
export function requisitoDeFuncion(f: FuncionElectoral): "latencia" | "caudal" {
  if (f === "entrada" || f === "ordenes") return "latencia";
  return "caudal";
}

/** Medida viva de un carril de la matriz entre una pareja de neuronas. */
export interface MedidaCarril {
  lana: Lana;
  /** ms ida y vuelta medidos; null = sin medir. */
  latenciaMs: number | null;
  /** kbps medidos; null = sin medir. */
  caudalKbps: number | null;
  /** 0..100 % de paquetes perdidos; null = sin medir. */
  perdidasPct?: number | null;
}

/** Un carril medido con su disponibilidad y motivo honesto. */
export interface CarrilMedido {
  lana: Lana;
  directo: boolean;
  disponible: boolean;
  medida: MedidaCarril;
  /** Motivo honesto del puesto que ocupa. */
  motivo: string;
}

/** Resultado de asignar una función a un carril. */
export interface AsignacionFuncion {
  /** La función asignada. */
  funcion: FuncionElectoral;
  /** El carril Lana que la lleva (null si ninguna la lleva). */
  lana: Lana | null;
  /** true si el carril es directo (true) o pasa por router (false). */
  directo: boolean;
  /** ¿Por qué ganó este carril? Frase honesta para el registro. */
  motivo: string;
  /** Si la función se fracciona, los carriles Lana que la reparten. */
  reparto: Lana[];
}

/** El resultado completo del elector: asignaciones + carriles medidos + resumen. */
export interface EleccionCaminos {
  asignaciones: AsignacionFuncion[];
  /** Carriles que había con sus medidas (honesto: algunos pueden faltar). */
  carriles: CarrilMedido[];
  /** Frase honesta para el registro de sesión. */
  resumen: string;
}

/** Opciones para el elector. */
export interface OpcionesElector {
  /** ¿Los aparatos están cerca (misma red/casa)? Con cerca, directo prefiere aunque router sea similar. */
  cerca?: boolean;
  /** kbps que pide la función pesada (vídeo/archivo); si el mejor no alcanza, se fracciona. */
  caudalNecesarioKbps?: number;
}

/**
 * carrilDirectoAlternativo — encuentra un carril directo distinto al mejor actual, si existe.
 */
function carrilDirectoAlternativo(carriles: readonly CarrilMedido[], actual: CarrilMedido): CarrilMedido | null {
  return carriles.find((c) => c.disponible && c.lana !== actual.lana && c.directo && c !== actual);
}

/**
 * elegirCaminos — asigna cada función a su mejor carril medido.
 * reglas: entrada/órdenes → menor latencia (directo preferido si está cerca); vídeo → mayor caudal
 * (fragmenta si el mejor < necesario). Router gana solo cuando claramente mejor o no hay otro.
 * Pura y determinista.
 */
export function elegirCaminos(
  decision: DecisionPareja,
  medidas: readonly MedidaCarril[],
  funciones: readonly FuncionElectoral[],
  opciones?: OpcionesElector
): EleccionCaminos {
  const carriles = carrilesMedidos(decision, medidas);
  const cerca = opciones?.cerca ?? true;
  const caudalNecesario = opciones?.caudalNecesarioKbps ?? 0;

  const latenciaFuncs = funciones.filter((f) => requisitoDeFuncion(f) === "latencia");
  const caudalFuncs = funciones.filter((f) => requisitoDeFuncion(f) === "caudal");

  const latenciaOrden = (a: CarrilMedido, b: CarrilMedido): number => {
    const aLat = a.medida.latenciaMs ?? Infinity;
    const bLat = b.medida.latenciaMs ?? Infinity;
    if (aLat !== bLat) return aLat - bLat;
    // Empate: directo antes que router
    if (a.directo && !b.directo) return -1;
    if (!a.directo && b.directo) return 1;
    return 0;
  };

  const latenciaMejor = latenciaFuncs.length > 0
    ? latenciaOrden(...carriles.filter((c) => c.disponible).sort(latenciaOrden))[0]
    : null;

  const latanciaGanaRouter = latenciaMejor?.lana === "lan-tcp"
    && latenciaMejor.medida.latenciaMs !== null
    && !carrilDirectoAlternativo(carriles, latenciaMejor);

  const asignaciones: AsignacionFuncion[] = [];

  // Asignar funciones de latencia (entrada, órdenes)
  for (const f of latenciaFuncs) {
    const candidaturas = carriles.filter((c) => c.disponible);
    const mejor = candidaturas.length > 0 ? latenciaOrden(...candidaturas) : null;
    if (!mejor) {
      asignaciones.push({
        funcion: f,
        lana: null,
        directo: false,
        motivo: "ningún carril disponible",
        reparto: [],
      });
    } else {
      const esDirecto = mejor.lana !== "lan-tcp";
      const routerClaro = !esDirecto && latanciaGanaRouter;
      asignaciones.push({
        funcion: f,
        lana: mejor.lana,
        directo: esDirecto,
        motivo: esDirecto
          ? `directo ${mejor.medida.latenciaMs} ms`
          : routerClaro
              ? `router ${latenciaMejor.medida.latenciaMs} ms (gana claramente)`
              : `router ${latenciaMejor.medida.latenciaMs} ms`,
        reparto: [],
      });
    }
  }

  // Asignar funciones de caudal (video, telemetria)
  const caudalOrden = (a: CarrilMedido, b: CarrilMedido): number => {
    const aCa = a.medida.caudalKbps ?? 0;
    const bCa = b.medida.caudalKbps ?? 0;
    if (aCa !== bCa) return bCa - aCa; // mayor primero
    return 0;
  };

  const carrilesCaudal = carriles.filter((c) => c.disponible);

  for (const f of caudalFuncs) {
    if (carrilesCaudal.length === 0) {
      asignaciones.push({
        funcion: f,
        lana: null,
        directo: false,
        motivo: "ningún carril disponible",
        reparto: [],
      });
      continue;
    }
    const mejor = carrilesCaudal.sort(caudalOrden)[0];
    const esDirecto = mejor.lana !== "lan-tcp";
    if (esDirecto) {
      if (mejor.medida.caudalKbps < caudalNecesario && carrilesCaudal.length > 1) {
        const reparto: Lana[] = carrilesCaudal.map((c) => c.lana);
        asignaciones.push({
          funcion: f,
          lana: mejor.lana,
          directo: true,
          motivo: `directo ${mejor.medida.caudalKbps} kbps (fragmentado ${carrilesCaudal.length} carriles)`,
          reparto,
        });
      } else {
        asignaciones.push({
          funcion: f,
          lana: mejor.lana,
          directo: true,
          motivo: `directo ${mejor.medida.caudalKbps} kbps`,
          reparto: [],
        });
      }
    } else if (mejor.medida.caudalKbps >= caudalNecesario) {
      asignaciones.push({
        funcion: f,
        lana: mejor.lana,
        directo: false,
        motivo: `router ${mejor.medida.caudalKbps} kbps (gana claramente)`,
        reparto: [],
      });
    } else if (caudalNecesario > 0) {
      const reparto: Lana[] = carrilesCaudal.map((c) => c.lana);
      asignaciones.push({
        funcion: f,
        lana: mejor.lana,
        directo: false,
        motivo: `router ${mejor.medida.caudalKbps} kbps (no suficiente, fragmentar)`,
        reparto,
      });
    } else {
      asignaciones.push({
        funcion: f,
        lana: mejor.lana,
        directo: false,
        motivo: `router ${mejor.medida.caudalKbps} kbps`,
        reparto: [],
      });
    }
  }

  /** Frase honesta para el registro de la sesión. */
  function resumenSesion(asig: AsignacionFuncion[]): string {
    const partes: string[] = [];
    for (const a of asig) {
      if (a.lana === null) {
        partes.push(`${a.función}: sin carril`);
      } else {
        const carril = `${nombreLanaMatriz(a.lana)} ${a.motivo}`;
        if (a.directo) {
          partes.push(`${a.función}: ${carril} (directo)`);
        } else {
          partes.push(`${a.función}: ${carril} (router)`);
        }
      }
    }
    return partes.join(" · ");
  }

  return {
    asignaciones,
    carriles,
    resumen: resumenSesion(asignaciones),
  };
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