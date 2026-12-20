"use client";

/**
 * StarSeed OS — Red Mesh · SINCRONIZACIÓN MULTIDIMENSIONAL (Adenda 97 · SOP §5).
 * ============================================================================
 * Cola de salida por PRIORIDAD con presupuesto de airtime (token bucket) que
 * respeta el duty cycle de la región. Aquí se FILTRA (whitelist por tipo), se
 * empaqueta (codec), se trocea y se drena hacia el transporte activo.
 *
 *   P0 alert    → reserva propia de airtime: una alerta NUNCA espera por bulk.
 *   P1 message  → primera en la cola general.
 *   P2 state    → deltas de memoria/config.
 *   P3 manifest → solo bajo orden explícita (el router ya lo garantiza).
 *
 * El drenaje es un bucle perezoso (500 ms) que solo trabaja si hay cola Y
 * transporte listo — coste cero en reposo. NUNCA lanza.
 */

import {
  AIRTIME_MS_PER_CHUNK_BY_PRESET,
  AIRTIME_P0_RESERVE_MS,
  CHUNK_NACK_MAX_RETRIES,
  MESH_ALERT_EVENT,
  REASSEMBLY_TIMEOUT_MS,
} from "./constants";
import { REGION_BANDS } from "./antennas";
import {
  BANDAS_RADIOAFICIONADO,
  VENTANA_CICLO_MS,
  aireConsumidoMs,
  cabeEnCiclo,
  dentroDeLey,
  esBandaRadioaficionado,
  permiteCifrado,
  registraTransmision,
  ventanaCicloVacia,
} from "./camr/regulacion";
import { encodeMessage } from "./codec";
// Adenda 149 · puerta de antenas por personalidad (pestaña «Señales»).
import { inboundAllowed, meshInboundAllowed } from "./persona-antenna-gate";
import { getMeshState, setMeshState, setQueueCounts } from "./store";
import type {
   AirtimeBudget,
   MeshPayloadType,
   MeshSendOptions,
   MeshTransport,
   SyncItem,
   TrafficClass,
 } from "./types";
import { repartirAnchoBanda } from "../../../lib/malla/cristal/ancho-banda";
import type { Prioridad } from "../../../lib/malla/cristal/tipos";

/* ── Whitelist de campos por tipo (SOP §5.1: jamás viaja un objeto entero) ── */

const FIELD_WHITELIST: Record<MeshPayloadType, readonly string[]> = {
  // oid = id de ORIGEN estable de la alerta (dedupe de relé); ttl = saltos de
  // reemisión restantes (se decrementa en cada relé, se descarta en 0).
  alert: ["k", "geo", "ttl", "txt", "sev", "oid"],
  message: ["to", "txt", "cv"], // destinatario lógico, texto (cifrado E2E), conversación
  presence: ["h", "n", "b"], // handle, nombre corto, batería
  "state-delta": ["ns", "base", "patch"], // namespace, hash base, parche
  manifest: ["h", "dn", "pk", "bd"], // handle, displayName, clave pública, insignias
  "chunk-req": ["mid", "idx"], // msgId + índices que faltan
  // Publicación de contenido: por la MALLA viaja solo el puntero/campos mínimos
  // (el contenido completo va por el feed de servidor); estos son los campos que
  // emiten los emisores (posts de entidad y biblioteca).
  post: ["id", "entity_type", "entity_slug", "body", "media_url", "kind", "name", "category", "folder", "entity"],
};

/** Filtra un body a su whitelist (defensa en profundidad; puro). */
export function filterBody(type: MeshPayloadType, body: unknown): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (!body || typeof body !== "object") return out;
  const allowed = FIELD_WHITELIST[type] ?? [];
  for (const k of allowed) {
    const v = (body as Record<string, unknown>)[k];
    if (v !== undefined) out[k] = v;
  }
  return out;
}

/* ── Token bucket de airtime ───────────────────────────────────────────────── */

let lastRefillAt = 0;
let activePreset = "UNSET";
let ventanaLegal = ventanaCicloVacia();

function radioLegalDe(banda: string) {
  const region = REGION_BANDS[banda];
  if (region) {
    return {
      radio: {
        frecuenciaMhz: (region.freqStartMhz + region.freqEndMhz) / 2,
        potenciaDbm: region.powerDbm,
      },
      perfil: { regionLora: region.key, regionWifi: null, indicativo: null },
    };
  }
  if (esBandaRadioaficionado(banda)) {
    const amateur = BANDAS_RADIOAFICIONADO[banda];
    return {
      radio: {
        frecuenciaMhz: (amateur.freqStartMhz + amateur.freqEndMhz) / 2,
        potenciaDbm: amateur.potenciaDbm,
      },
      perfil: { regionLora: null, regionWifi: null, indicativo: null },
    };
  }
  return null;
}

/** Fija el preset del módem activo (lo informa el adaptador/panel). */
export function setActiveModemPreset(preset: string): void {
  activePreset = (preset || "UNSET").toUpperCase();
}

/** Preset del módem activo (para la UI y la federación). */
export function getActiveModemPreset(): string {
  return activePreset;
}

export function estimateChunkAirtimeMs(): number {
  return AIRTIME_MS_PER_CHUNK_BY_PRESET[activePreset] ?? AIRTIME_MS_PER_CHUNK_BY_PRESET.UNSET;
}

/** Rellena el bucket según el tiempo transcurrido y el duty objetivo. */
function refillBudget(): AirtimeBudget {
  const s = getMeshState();
  const b = { ...s.budget };
  const now = Date.now();
  if (lastRefillAt === 0) lastRefillAt = now;
  const elapsed = now - lastRefillAt;
  lastRefillAt = now;
  // duty % del tiempo real transcurrido se convierte en tokens de airtime.
  const gained = (elapsed * b.targetDutyPct) / 100;
  b.availableMs = Math.min(b.capacityMs, b.availableMs + gained);
  setMeshState({ budget: b });
  return b;
}

/**
 * ¿Hay presupuesto para N trozos de la clase dada?
 * P0 puede usar TODO el saldo (incluida su reserva, que ya está DENTRO de
 * availableMs — no se suma encima); las clases no críticas deben dejar la
 * reserva de P0 intacta. Como `consumeAirtime` permite deuda acotada, un P0
 * con el bucket a cero ESPERA a que se rellene (no transmite ilimitadamente).
 */
export function airtimeAvailableFor(cls: TrafficClass, chunks: number): boolean {
  const b = refillBudget();
  const cost = chunks * estimateChunkAirtimeMs();
  const region = REGION_BANDS[getMeshState().region];
  if (region) {
    const ahora = Date.now();
    const consumido = aireConsumidoMs(ventanaLegal, region.key, ahora);
    const maximoLegal = (region.dutyPct / 100) * VENTANA_CICLO_MS;
    if (consumido + cost > maximoLegal) return false;
    if (!cabeEnCiclo(ventanaLegal, region.key, region.dutyPct, cost, ahora)) return false;
  }
  // (REV1220-8) Un P0 que cuesta más que el cubo entero sale cuando el cubo está LLENO (no va a tener más): el límite
  // duro es el legal de arriba; el cubo, la prudencia propia, queda en deuda acotada (`consumeAirtime`).
  if (cls === "P0") return b.availableMs >= Math.min(cost, b.capacityMs);
  // Las clases no críticas dejan intacta la reserva de P0.
  return b.availableMs - b.reservedP0Ms >= cost;
}

/**
 * (SIM1220-D6 + REV1220-8) Aire que un mensaje de esta clase puede llegar a tener alguna vez, con la MISMA regla que
 * `airtimeAvailableFor` (si no, se descartaría lo que esperando sí sale):
 *  · P0: el máximo legal de la ventana de 1 h de la región (EU_868: 10 % = 360 s). El cubo se rellena con el tiempo
 *    y un P0 mayor que el cubo sale con el cubo lleno, así que el cubo no lo limita. Sin región conocida, el cubo.
 *  · P1–P3: el cubo menos la reserva de P0 (más no tendrán nunca: deben dejar la reserva y el cubo no pasa de su
 *    capacidad), y nunca más que el máximo legal.
 * Un mensaje que cuesta más que esto no cabrá NUNCA: esperar tokens no sirve.
 */
export function aireMaximoAlcanzableMs(
  cls: TrafficClass,
  budget: AirtimeBudget = getMeshState().budget,
  regionKey: string = getMeshState().region,
): number {
  const region = REGION_BANDS[regionKey];
  const maximoLegal = region ? (region.dutyPct / 100) * VENTANA_CICLO_MS : Infinity;
  if (cls === "P0") return region ? maximoLegal : budget.capacityMs;
  return Math.min(budget.capacityMs - budget.reservedP0Ms, maximoLegal);
}

/** (SIM1220-D6) Evento DOM cuando la cola descarta un mensaje que no podía salir nunca (detalle con motivo legible). */
export const MESH_DESCARTE_EVENT = "starseed:mesh-descartado";

function consumeAirtime(ms: number): void {
  const s = getMeshState();
  // Se permite DEUDA acotada (saldo negativo hasta -capacidad): así una ráfaga
  // de P0 con el bucket vacío queda "a deber" y el siguiente envío espera a que
  // el refill reponga tokens, en vez de olvidar el gasto (clamp a 0). Respeta
  // el duty cycle legal incluso para alertas.
  const next = Math.max(-s.budget.capacityMs, s.budget.availableMs - ms);
  const b = { ...s.budget, availableMs: next };
  setMeshState({ budget: b });
}

/* ── Cola por prioridad ────────────────────────────────────────────────────── */

const CLASS_ORDER: TrafficClass[] = ["P0", "P1", "P2", "P3"];
const queues: Record<TrafficClass, SyncItem[]> = { P0: [], P1: [], P2: [], P3: [] };
let drainTimer: ReturnType<typeof setInterval> | null = null;
let transportRef: (() => MeshTransport | null) | null = null;
let seq = 0;
/**
 * CERROJO de re-entrada del drenaje (Adenda 97 · fix crítico): sin esto, el
 * setInterval de 500 ms lanzaba un pase nuevo mientras el anterior dormía sus
 * 400 ms entre trozos → N mensajes al aire a la vez, se anulaba el espaciado de
 * cortesía y el presupuesto de airtime se validaba contra un saldo obsoleto.
 * Con el cerrojo SOLO hay un pase activo: eso además cierra la ventana
 * peek→shift (ningún otro pase puede tomar el mismo item durante el await).
 */
let draining = false;

/* ── (SIM1217B) Reenvío de tramas pedidas por `chunk-req` (CRC malo o trozo perdido al otro lado) ─────────── */

/** Lo que salió hace poco, por msgId: las tramas EXACTAS (el CRC del mensaje va en ellas). */
const enviadasRecientes = new Map<number, { frames: Uint8Array[]; cls: TrafficClass; type: MeshPayloadType; at: number; reenvios: number }>();
const MAX_ENVIADAS_RECORDADAS = 32;
/** Ítems de la cola que llevan ya sus tramas (un reenvío): no se vuelven a codificar. */
const tramasPreparadas = new WeakMap<SyncItem, { msgId: number; frames: Uint8Array[] }>();

/**
 * (REV1220-9) Tipos que no se recuerdan para reenvío: el `chunk-req` (control: si se pierde, el otro lado lo vuelve a
 * pedir) y la presencia (latido: el siguiente lo sustituye). Ocupaban huecos de los 32 y expulsaban los datos.
 */
const NO_SE_RECUERDAN: ReadonlySet<MeshPayloadType> = new Set<MeshPayloadType>(["chunk-req", "presence"]);

/** (REV1220-9) ¿Se guardan las tramas de este tipo por si el otro lado las pide? Solo datos que puedan pedirse. */
export function seRecuerdaParaReenvio(type: MeshPayloadType): boolean {
  return !NO_SE_RECUERDAN.has(type);
}

/** (SIM1217B) Recuerda las tramas de un mensaje enviado (para atender un `chunk-req`). Nunca lanza. */
export function recordarTramasEnviadas(msgId: number, frames: Uint8Array[], meta: { cls: TrafficClass; type: MeshPayloadType }, ahora = Date.now()): void {
  if (!seRecuerdaParaReenvio(meta.type)) return; // REV1220-9
  enviadasRecientes.delete(msgId);
  enviadasRecientes.set(msgId, { frames, cls: meta.cls, type: meta.type, at: ahora, reenvios: 0 });
  while (enviadasRecientes.size > MAX_ENVIADAS_RECORDADAS) {
    const viejo = enviadasRecientes.keys().next().value;
    if (viejo === undefined) break;
    enviadasRecientes.delete(viejo);
  }
}

/**
 * (SIM1217B) Las tramas pedidas de un mensaje recordado, en el orden pedido y sin repetir; null si ya no se
 * recuerda (caducó como la ventana del receptor), no hay ninguna válida o ya se reenvió el máximo de veces.
 */
export function tramasParaReenvio(msgId: number, indices: unknown, ahora = Date.now()): { frames: Uint8Array[]; cls: TrafficClass; type: MeshPayloadType } | null {
  const e = enviadasRecientes.get(msgId);
  if (!e) return null;
  if (ahora - e.at > REASSEMBLY_TIMEOUT_MS) {
    enviadasRecientes.delete(msgId);
    return null;
  }
  if (e.reenvios >= CHUNK_NACK_MAX_RETRIES + 1) return null;
  const lista = Array.isArray(indices) ? indices : [];
  const vistos = new Set<number>();
  const frames: Uint8Array[] = [];
  for (const i of lista) {
    if (typeof i !== "number" || !Number.isInteger(i) || i < 0 || i >= e.frames.length || vistos.has(i)) continue;
    vistos.add(i);
    frames.push(e.frames[i]);
  }
  if (!frames.length) return null;
  e.reenvios++;
  return { frames, cls: e.cls, type: e.type };
}

/** Solo pruebas: olvida lo recordado. */
export function olvidarTramasEnviadas(): void {
  enviadasRecientes.clear();
}

/**
 * (SIM1217B) Atiende un `chunk-req` ({mid, idx}) de `dest`: vuelve a encolar esas tramas tal cual, en su clase
 * (pasan por el mismo presupuesto de aire y la misma regulación). true si había algo que reenviar.
 */
export function atenderPeticionTrozos(body: unknown, dest?: number): boolean {
  try {
    const b = (body ?? {}) as { mid?: unknown; idx?: unknown };
    if (typeof b.mid !== "number" || !Number.isInteger(b.mid)) return false;
    const r = tramasParaReenvio(b.mid & 0xffff, b.idx);
    if (!r) return false;
    const it: SyncItem = {
      id: `ms-re-${Date.now().toString(36)}-${(seq++).toString(36)}`,
      type: r.type,
      cls: r.cls,
      body: {},
      dest,
      wantAck: false,
      createdAt: Date.now(),
      attempts: 0,
    };
    tramasPreparadas.set(it, { msgId: b.mid & 0xffff, frames: r.frames });
    queues[it.cls].push(it);
    publishCounts();
    return true;
  } catch {
    return false;
  }
}

/** Tope de mensajes en cola POR CLASE: descarta el más viejo (no P0) si se colma. */
const QUEUE_CAP_BY_CLASS: Record<TrafficClass, number> = { P0: 64, P1: 128, P2: 128, P3: 64 };

function publishCounts(): void {
  const byClass = {
    P0: queues.P0.length,
    P1: queues.P1.length,
    P2: queues.P2.length,
    P3: queues.P3.length,
  };
  setQueueCounts(byClass.P0 + byClass.P1 + byClass.P2 + byClass.P3, byClass);
}

/** Registra cómo obtener el transporte activo (lo llama index.ts). */
export function bindSyncTransport(getter: () => MeshTransport | null): void {
  transportRef = getter;
  if (!drainTimer && typeof window !== "undefined") {
    drainTimer = setInterval(() => void drainOnce(), 500);
  }
}

export function unbindSyncTransport(): void {
  transportRef = null;
  if (drainTimer) clearInterval(drainTimer);
  drainTimer = null;
}

/** Encola un elemento (ya decidido por el router hacia mesh). Nunca lanza. */
export function enqueueMeshSync(
  item: Omit<SyncItem, "id" | "createdAt" | "attempts"> & { id?: string },
): void {
  try {
    const it: SyncItem = {
      id: item.id || `ms-${Date.now().toString(36)}-${(seq++).toString(36)}`,
      type: item.type,
      cls: item.cls,
      body: filterBody(item.type, item.body),
      dest: item.dest,
      wantAck: item.cls === "P0" ? true : item.wantAck,
      neuronId: item.neuronId,
      createdAt: Date.now(),
      attempts: 0,
    };
    queues[it.cls].push(it);
    // Tope por clase: si se colma, descarta el MÁS VIEJO (nunca supera el cap).
    const cap = QUEUE_CAP_BY_CLASS[it.cls];
    if (queues[it.cls].length > cap) {
      queues[it.cls].splice(0, queues[it.cls].length - cap);
      setMeshState({ lastError: `cola ${it.cls} llena: se descartaron envíos antiguos` });
    }
    // Prioridad de neurona: "high" adelanta dentro de su clase.
    publishCounts();
  } catch {
    /* */
  }
}

/** Un pase de drenaje: envía COMO MUCHO un mensaje (todos sus trozos). */
async function drainOnce(): Promise<void> {
  if (draining) return; // cerrojo de re-entrada (ver arriba)
  draining = true;
  try {
    const transport = transportRef?.() ?? null;
    if (!transport) return;
    const s = getMeshState();
    if (s.status !== "ready" && s.status !== "degraded") return;

    let cls: TrafficClass | undefined;
    for (const c of CLASS_ORDER) {
      if (queues[c].length) {
        cls = c;
        break;
      }
    }
    if (!cls) return;
    const item = queues[cls][0];
    if (!item) return;

    // (SIM1217B) Un reenvío pedido por `chunk-req` ya trae sus tramas exactas: no se recodifica (otro msgId/CRC).
    const preparadas = tramasPreparadas.get(item);
    const encoded = preparadas
      ? { msgId: preparadas.msgId, frames: preparadas.frames, totalBytes: preparadas.frames.reduce((n, f) => n + f.length, 0), deflated: false }
      : await encodeMessage(item.body, {
          cls: item.cls,
          type: item.type,
          ackReq: !!item.wantAck,
        });
    // El cerrojo garantiza que nadie más tocó la cola durante el await, pero
    // comprobamos igual que el item sigue a la cabeza (defensa en profundidad).
    if (queues[cls][0] !== item) return;
    if (!encoded) {
      // No cabe ni comprimido → descartar con honestidad (queda en el historial).
      queues[cls].shift();
      publishCounts();
      setMeshState({ lastError: `payload ${item.type} demasiado grande para la malla` });
      return;
    }
    // Bandwidth allocation using repartirAnchoBanda
    const linkId = "link1";
    const linkCapacityKbps = 1000000; // 1 Gbps placeholder
    const capacidades: Record<string, number> = { [linkId]: linkCapacityKbps };
    const flujos: { id: string; prioridad: Prioridad; demandaKbps: number; enlaces: string[] }[] = [];
    const prioridadMap: Record<TrafficClass, Prioridad> = { P0: 0, P1: 1, P2: 2, P3: 3 };
    for (const c of CLASS_ORDER) {
      if (queues[c].length > 0) {
        const demandaKbps = queues[c].length > 0 ? 1e9 : 0;
        flujos.push({
          id: c,
          prioridad: prioridadMap[c],
          demandaKbps,
          enlaces: [linkId],
        });
      }
    }
    const asignaciones = repartirAnchoBanda(flujos, capacidades);
    if (asignaciones[cls] === 0) {
      // No bandwidth allocated to this class, skip this tick
      draining = false;
      return;
     }
     
     const ahora = Date.now();
     // (SIM1220-D6) Antes: `return` y a esperar tokens aunque el mensaje costara más aire del que el cubo (o la ley)
     // dará NUNCA → se quedaba en la cabeza para siempre y bloqueaba su cola y las inferiores. Ahora se descarta con
     // motivo legible y evento, y el siguiente pase sigue con el resto.
     const costeMs = encoded.frames.length * estimateChunkAirtimeMs();
     const maximoMs = aireMaximoAlcanzableMs(item.cls, s.budget, s.region);
     if (costeMs > maximoMs) {
       queues[cls].shift();
       publishCounts();
       const detalle = {
         id: item.id,
         type: item.type,
         cls: item.cls,
         trozos: encoded.frames.length,
         costeMs,
         maximoMs,
         preset: activePreset,
         region: s.region,
         motivo: "nunca-cabe" as const,
         at: ahora,
       };
       setMeshState({
         lastError: `${item.type} (${item.cls}) descartado: ${encoded.frames.length} trozos ≈ ${Math.round(costeMs / 1000)} s de aire con ${activePreset}, y nunca cabrá (máximo ${Math.round(maximoMs / 1000)} s para ${item.cls} en ${s.region})`,
       });
       try {
         if (typeof window !== "undefined" && typeof CustomEvent !== "undefined") {
           window.dispatchEvent(new CustomEvent(MESH_DESCARTE_EVENT, { detail: detalle }));
         }
       } catch {
         /* el aviso nunca tumba el drenaje */
       }
       return;
     }
     if (!airtimeAvailableFor(item.cls, encoded.frames.length)) return; // esperar tokens
     const duracionMs = encoded.frames.length * estimateChunkAirtimeMs();
    const configuracion = radioLegalDe(s.region);
    const contenidoCifrado = item.type === "message" || item.type === "state-delta";
    const cifradoLegal = !contenidoCifrado || permiteCifrado(s.region);
    const veredicto = configuracion
      ? dentroDeLey(
          {
            banda: s.region,
            radio: configuracion.radio,
            durMs: duracionMs,
            ahora,
            ventana: ventanaLegal,
            cifrado: contenidoCifrado,
          },
          configuracion.perfil,
        )
      : { ok: false, motivos: [`banda desconocida: ${s.region}`] };
    if ((s.region === "UNSET" && s.transport !== "simulator") || !cifradoLegal || !veredicto.ok) {
      const motivos = s.region === "UNSET" && s.transport !== "simulator"
        ? ["la región del radio no está fijada"]
        : !cifradoLegal
          ? [`la banda ${s.region} no permite contenido cifrado`]
          : veredicto.motivos;
      const detail = `TX bloqueada por regulación: ${motivos.join("; ")}`;
      if (s.lastError !== detail) setMeshState({ lastError: detail });
      return;
    }

    queues[cls].shift();
    publishCounts();

    const sendOpts: MeshSendOptions = {
      dest: item.dest,
      wantAck: !!item.wantAck && item.dest !== undefined,
    };
    let sentChunks = 0;
    for (const frame of encoded.frames) {
      const receipt = await transport.send(frame, sendOpts);
      if (receipt.ok) {
        sentChunks += 1;
        const aireMs = estimateChunkAirtimeMs();
        consumeAirtime(aireMs);
        ventanaLegal = registraTransmision(ventanaLegal, s.region, Date.now(), aireMs);
        // Espaciar trozos: cortesía con la malla (CSMA ya lo hace, doblamos).
        if (encoded.frames.length > 1) {
          await new Promise((r) => setTimeout(r, 400));
        }
      } else {
        // Fallo de TX: reintentar el mensaje entero más tarde (máx. 3 veces).
        item.attempts += 1;
        if (item.attempts < 3) queues[item.cls].push(item);
        else setMeshState({ lastError: `TX fallida (${item.type}): ${receipt.error ?? "?"}` });
        publishCounts();
        return;
      }
    }
    if (sentChunks > 0) publishCounts();
    // (SIM1217B) Se recuerdan sus tramas por si el otro lado pide reenvío (CRC malo o trozo perdido).
    if (!preparadas && sentChunks === encoded.frames.length) recordarTramasEnviadas(encoded.msgId, encoded.frames, { cls: item.cls, type: item.type });
  } catch {
    /* el drenaje nunca revienta */
  } finally {
    draining = false; // liberar el cerrojo pase lo que pase
  }
}

/* ── Recepción: entregar payloads reensamblados a sus dimensiones ──────────── */

/**
 * Entrega un mensaje reensamblado (lo llama index.ts). Alertas → evento DOM
 * global (voz/notificaciones lo escuchan según las reglas de cada neurona).
 */
export function deliverInbound(msg: {
  type: MeshPayloadType;
  cls: TrafficClass;
  body: unknown;
  from: number;
  /** Firma pública verificada (Adenda 106). */
  verified?: boolean;
  /** Fingerprint de la identidad firmante (Adenda 107). */
  signerFp?: string;
  /**
   * Antena por la que ENTRA el paquete (Adenda 149). Ausente ⇒ llegó por el
   * transporte de malla ACTIVO (la radio), que es quien llama desde `index.ts`;
   * el relé cifrado y el feed público (`synaptic.ts`) llegan por la red externa
   * y pasan `"wifi"` explícitamente.
   */
  antena?: string;
}): void {
  try {
    if (typeof window === "undefined") return;
    // Adenda 149 · puerta de antenas por personalidad: si la pestaña «Señales»
    // apagó la ENTRADA de esa antena, el paquete se descarta ANTES de tocar
    // ninguna dimensión (ni evento de alerta, ni bandeja de red). Se anota en
    // `lastError` —el canal honesto que ya usa este módulo— solo cuando el texto
    // cambia, para no inundar de notificaciones el store. Sin overrides ambas
    // puertas devuelven true y este branch nunca se toma.
    const entra = msg.antena
      ? inboundAllowed(msg.antena)
      : meshInboundAllowed(getMeshState().transport);
    if (!entra) {
      const detail = `entrada por ${msg.antena ?? "la malla"} desactivada en Señales: ${msg.type} descartado`;
      if (getMeshState().lastError !== detail) setMeshState({ lastError: detail });
      return;
    }
    if (msg.type === "alert") {
      window.dispatchEvent(new CustomEvent(MESH_ALERT_EVENT, { detail: { ...msg, at: Date.now() } }));
    }
    // Mensajería/estado: evento genérico; los consumidores (chat, memoria)
    // se suscriben sin acoplar este módulo a sus stores.
    window.dispatchEvent(
      new CustomEvent("starseed:mesh-inbound", { detail: { ...msg, at: Date.now() } }),
    );
  } catch {
    /* */
  }
}

/** Solo pruebas/panel: instantánea de la cola. */
export function peekQueues(): Record<TrafficClass, number> {
  return {
    P0: queues.P0.length,
    P1: queues.P1.length,
    P2: queues.P2.length,
    P3: queues.P3.length,
  };
}
