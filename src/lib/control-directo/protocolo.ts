/**
 * Protocolo de sesión del control directo (FFS1221-21).
 *
 * Contrato de mensajes para web, app nativa, otras neuronas y MCP: tipos cerrados,
 * versión, `leerMensaje(v)` que sanea y nunca lanza, `escribirMensaje`,
 * resultados y errores con código.
 *
 * Decisión: no se copia el protocolo v1 de Freefall byte a byte; el canal entre
 * neuronas sigue siendo el control remoto firmado de StarSeed y este contrato
 * viaja dentro.
 *
 * Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar).
 */

export const PROTOCOLO_VERSION = 1;
export const PROTOCOLO_VERSION_MAX = 1;

/** Tipos de mensaje del protocolo (cerrados). */
export type TipoMensajeProtocolo =
  | "session.create"
  | "session.created"
  | "input.text.append"
  | "computer.commands"
  | "computer.command.results"
  | "client.state"
  | "media.frame.meta"
  | "safety.started"
  | "safety.finished"
  | "error"
  | "wire.gate"
  | "wire.sink"
  | "stop"
  | "set_mode"
  | "observe"
  | "task_status"
  | "tasks"
  | "point"
  | "decide"
  | "control.result";

/** Errores del protocolo con código. */
export type CodigoErrorProtocolo =
  | "unknown_version"
  | "unknown_type"
  | "extra_field"
  | "payload_too_large"
  | "invalid_payload"
  | "owner_proof_missing"
  | "owner_proof_invalid"
  | "session_not_found"
  | "session_closed"
  | "rate_limited"
  | "permission_required";

export interface ErrorProtocolo {
  codigo: CodigoErrorProtocolo;
  mensaje: string;
  detalle?: unknown;
}

/** Cabecera común de todos los mensajes. */
export interface CabeceraMensaje {
  v: number;
  tipo: TipoMensajeProtocolo;
  id: string;
  sesion?: string;
  ts: number;
}

/** Prueba de propietario (HMAC) — equivalente a Freefall v1. */
export interface PruebaPropietario {
  algoritmo: "hmac-sha256";
  firma: string;
  nonce: string;
  ts: number;
}

/** Mensaje base con propietario opcional. */
export interface MensajeBase extends CabeceraMensaje {
  propietario?: PruebaPropietario;
}

/** session.create — abre una sesión de control. */
export interface MensajeSessionCreate extends MensajeBase {
  tipo: "session.create";
  payload: {
    modo: "ensayo" | "guia" | "fondo" | "conducir";
    nivelDestino: "observar" | "controlar" | "pleno";
    destino: "os" | "neurona-propia" | "otra-neurona";
    neuronaDestino?: string;
    dispositivoId?: string;
    cuadro?: { ancho: number; alto: number };
    espacio?: "pixels" | "norm1000";
    plataforma?: string;
    app?: string;
    idioma?: string;
    limites?: {
      turnos?: number;
      segundos?: number;
      tokens?: number;
    };
  };
}

/** session.created — confirmación de sesión creada. */
export interface MensajeSessionCreated extends MensajeBase {
  tipo: "session.created";
  payload: {
    sesion: string;
    capacidades: CapacidadesCliente;
    advertencias?: string[];
  };
}

/** input.text.append — añade texto a la sesión (voz, teclado, pegado). */
export interface MensajeInputTextAppend extends MensajeBase {
  tipo: "input.text.append";
  payload: {
    texto: string;
    fuente: "teclado" | "voz" | "pegado" | "instantanea";
    timestamp: number;
  };
}

/** computer.commands — lote de órdenes del planificador hacia el ejecutor. */
export interface MensajeComputerCommands extends MensajeBase {
  tipo: "computer.commands";
  payload: {
    ordenes: OrdenProtocolo[];
    turno: number;
  };
}

/** Una orden individual en el protocolo. */
export interface OrdenProtocolo {
  id: string;
  verbo: string;
  args: Record<string, unknown>;
  raw: string;
}

/** computer.command.results — resultados de ejecución de órdenes. */
export interface MensajeComputerCommandResults extends MensajeBase {
  tipo: "computer.command.results";
  payload: {
    resultados: ResultadoOrdenProtocolo[];
    turno: number;
  };
}

/** Resultado de una orden individual. */
export interface ResultadoOrdenProtocolo {
  id: string;
  ok: boolean;
  via: "dom-click" | "dom-type" | "ink" | "gesto-remoto" | "nativo" | "none";
  codigo?: string;
  motivo?: string;
  tiempos?: Partial<TiemposAccion>;
  resultado?: unknown;
}

/** Tiempos de una acción (seis relojes). */
export interface TiemposAccion {
  observacion: number | null;
  transporte: number | null;
  inferencia: number | null;
  envio: number | null;
  respuesta: number | null;
  retorno: number | null;
  linea?: number | null;
  total?: number | null;
}

/** client.state — estado del cliente (foco, app, pantalla). */
export interface MensajeClientState extends MensajeBase {
  tipo: "client.state";
  payload: {
    foco?: { role: string; x: number; y: number; value?: string } | null;
    app?: string | null;
    cuadro?: { ancho: number; alto: number } | null;
    elementos?: number;
    recortada?: boolean;
  };
}

/** media.frame.meta — metadatos de cuadro de captura. */
export interface MensajeMediaFrameMeta extends MensajeBase {
  tipo: "media.frame.meta";
  payload: {
    ancho: number;
    alto: number;
    formato: "jpeg" | "png" | "webp";
    calidad: number;
    ts: number;
    privacidad: "completa" | "apps-excluidas" | "solo-app" | "con-companero";
  };
}

/** safety.started — aviso de inicio de revisión de seguridad. */
export interface MensajeSafetyStarted extends MensajeBase {
  tipo: "safety.started";
  payload: {
    ordenId: string;
    verbo: string;
    riesgo: number;
  };
}

/** safety.finished — aviso de fin de revisión de seguridad. */
export interface MensajeSafetyFinished extends MensajeBase {
  tipo: "safety.finished";
  payload: {
    ordenId: string;
    veredicto: "permitir" | "confirmar" | "denegar" | "parar" | "pausar";
    motivo?: string;
  };
}

/** error — error del protocolo. */
export interface MensajeError extends MensajeBase {
  tipo: "error";
  payload: ErrorProtocolo;
}

/** wire.gate — prueba de propietario HMAC (equivalente a WireGate de Freefall). */
export interface MensajeWireGate extends MensajeBase {
  tipo: "wire.gate";
  payload: {
    desafio: string;
  };
}

/** wire.sink — respuesta a prueba de propietario (equivalente a WireSink de Freefall). */
export interface MensajeWireSink extends MensajeBase {
  tipo: "wire.sink";
  payload: {
    respuesta: string;
  };
}

/** stop — para la sesión. Nunca pasa por la compuerta y su payload nunca es motivo de rechazo. */
export interface MensajeStop extends MensajeBase {
  tipo: "stop";
  payload: { razon?: string };
}

/** set_mode — cambia el modo. Conducir exige `permiso`: el id del permiso que dio la persona en su neurona. */
export interface MensajeSetMode extends MensajeBase {
  tipo: "set_mode";
  payload: { modo: "ensayo" | "guia" | "fondo" | "conducir"; permiso?: string };
}

/** observe — pide el estado actual; se contesta con `client.state` (nunca con la imagen). */
export interface MensajeObserve extends MensajeBase {
  tipo: "observe";
  payload: Record<string, never>;
}

/** task_status — estado de una tarea; sin `tareaId`, la que esté en curso. */
export interface MensajeTaskStatus extends MensajeBase {
  tipo: "task_status";
  payload: { tareaId?: string };
}

/** tasks — lista de tareas. */
export interface MensajeTasks extends MensajeBase {
  tipo: "tasks";
  payload: { filtro?: "activas" | "completadas" | "todas" };
}

/** point — señala sin pulsar: por descripción o por coordenadas, nunca las dos cosas. */
export interface MensajePoint extends MensajeBase {
  tipo: "point";
  payload: { instruccion: string } | { x: number; y: number };
}

/** decide — pregunta al decisor de riesgo de la neurona. */
export interface MensajeDecide extends MensajeBase {
  tipo: "decide";
  payload: { texto: string; niveles?: number };
}

/** control.result — respuesta de la neurona a los mensajes de control que no tienen una propia. */
export interface MensajeControlResult extends MensajeBase {
  tipo: "control.result";
  payload: { respondeA: string; ok: boolean; motivo?: string; datos?: Record<string, unknown> };
}

/** Unión de todos los mensajes válidos. */
export type MensajeProtocolo =
  | MensajeSessionCreate
  | MensajeSessionCreated
  | MensajeInputTextAppend
  | MensajeComputerCommands
  | MensajeComputerCommandResults
  | MensajeClientState
  | MensajeMediaFrameMeta
  | MensajeSafetyStarted
  | MensajeSafetyFinished
  | MensajeError
  | MensajeWireGate
  | MensajeWireSink
  | MensajeStop
  | MensajeSetMode
  | MensajeObserve
  | MensajeTaskStatus
  | MensajeTasks
  | MensajePoint
  | MensajeDecide
  | MensajeControlResult;

/** Capacidades del cliente (web, nativo, MCP, otra neurona). */
export interface CapacidadesCliente {
  plataforma: "web" | "macos" | "linux" | "android" | "windows" | "mcp";
  captura: boolean;
  puertaNativa: boolean;
  audio: boolean;
  tinta: boolean;
  multiPantalla: boolean;
  modoConducir: boolean;
  versionProtocolo: number;
}

/** Resultado de leer un mensaje. */
export type ResultadoLectura =
  | { ok: true; mensaje: MensajeProtocolo }
  | { ok: false; error: ErrorProtocolo };

/** Opciones para escribir un mensaje. */
export interface OpcionesEscritura {
  id?: string;
  sesion?: string;
  propietario?: PruebaPropietario;
  ts?: number;
}

/**
 * Lee y valida un mensaje del protocolo.
 * Nunca lanza: devuelve { ok: false, error } si hay cualquier problema.
 */
export function leerMensaje(dato: unknown): ResultadoLectura {
  if (!dato || typeof dato !== "object") {
    return { ok: false, error: { codigo: "invalid_payload", mensaje: "El mensaje no es un objeto" } };
  }

  const obj = dato as Record<string, unknown>;

  // Versión
  const v = typeof obj.v === "number" ? obj.v : NaN;
  if (!Number.isInteger(v) || v < 1 || v > PROTOCOLO_VERSION_MAX) {
    return {
      ok: false,
      error: {
        codigo: "unknown_version",
        mensaje: `Versión de protocolo no soportada: ${v}`,
        detalle: { versionRecibida: v, versionMaxima: PROTOCOLO_VERSION_MAX },
      },
    };
  }

  // Tipo
  const tipo = typeof obj.tipo === "string" ? obj.tipo : "";
  const tiposValidos: TipoMensajeProtocolo[] = [
    "session.create",
    "session.created",
    "input.text.append",
    "computer.commands",
    "computer.command.results",
    "client.state",
    "media.frame.meta",
    "safety.started",
    "safety.finished",
    "error",
    "wire.gate",
    "wire.sink",
    "stop",
    "set_mode",
    "observe",
    "task_status",
    "tasks",
    "point",
    "decide",
    "control.result",
  ];
  if (!tiposValidos.includes(tipo as TipoMensajeProtocolo)) {
    return {
      ok: false,
      error: {
        codigo: "unknown_type",
        mensaje: `Tipo de mensaje desconocido: ${tipo}`,
        detalle: { tipoRecibido: tipo, tiposValidos },
      },
    };
  }

  // ID
  const id = typeof obj.id === "string" && obj.id.length > 0 ? obj.id : "";
  if (!id) {
    return { ok: false, error: { codigo: "invalid_payload", mensaje: "Falta id del mensaje" } };
  }

  // Timestamp
  const ts = typeof obj.ts === "number" && Number.isFinite(obj.ts) ? obj.ts : Date.now();

  // Sesión opcional
  const sesion = typeof obj.sesion === "string" ? obj.sesion : undefined;

  // Propietario opcional
  let propietario: PruebaPropietario | undefined;
  if (obj.propietario && typeof obj.propietario === "object") {
    const p = obj.propietario as Record<string, unknown>;
    if (
      p.algoritmo === "hmac-sha256" &&
      typeof p.firma === "string" &&
      typeof p.nonce === "string" &&
      typeof p.ts === "number"
    ) {
      propietario = { algoritmo: "hmac-sha256", firma: p.firma, nonce: p.nonce, ts: p.ts };
    }
  }

  // Validación de payload según tipo
  const payload = tipo === "stop" ? sanearStop(obj.payload) : obj.payload;
  if (!payload || typeof payload !== "object") {
    return { ok: false, error: { codigo: "invalid_payload", mensaje: "Falta payload o no es objeto" } };
  }

  // Validar tamaño del payload (límite razonable: 1 MB)
  try {
    const payloadStr = JSON.stringify(payload);
    if (payloadStr.length > 1_048_576) {
      return {
        ok: false,
        error: {
          codigo: "payload_too_large",
          mensaje: "Payload demasiado grande (> 1 MB)",
          detalle: { bytes: payloadStr.length },
        },
      };
    }
  } catch {
    return { ok: false, error: { codigo: "invalid_payload", mensaje: "Payload no serializable" } };
  }

  // Validar campos extra no permitidos en la raíz
  const clavesPermitidas = new Set(["v", "tipo", "id", "sesion", "ts", "propietario", "payload"]);
  for (const clave of Object.keys(obj)) {
    if (!clavesPermitidas.has(clave)) {
      return {
        ok: false,
        error: {
          codigo: "extra_field",
          mensaje: `Campo no permitido en la raíz del mensaje: ${clave}`,
          detalle: { campo: clave },
        },
      };
    }
  }

  // Validación específica por tipo
  const errorTipo = validarPayloadPorTipo(tipo as TipoMensajeProtocolo, payload);
  if (errorTipo) return { ok: false, error: errorTipo };

  // Construir mensaje tipado
  const base: CabeceraMensaje = { v, tipo: tipo as TipoMensajeProtocolo, id, sesion, ts };
  const mensaje = { ...base, ...(propietario ? { propietario } : {}), payload } as MensajeProtocolo;

  return { ok: true, mensaje };
}

/** Una parada no se pierde por venir mal escrita: se queda con la razón si sirve y tira lo demás. */
function sanearStop(payload: unknown): MensajeStop["payload"] {
  const razon = payload && typeof payload === "object" ? (payload as Record<string, unknown>).razon : undefined;
  return typeof razon === "string" && razon ? { razon: razon.slice(0, 200) } : {};
}

function validarPayloadPorTipo(tipo: TipoMensajeProtocolo, payload: unknown): ErrorProtocolo | null {
  const p = payload as Record<string, unknown>;

  switch (tipo) {
    case "session.create": {
      const requeridos = ["modo", "nivelDestino", "destino"] as const;
      for (const r of requeridos) {
        if (!(r in p)) return { codigo: "invalid_payload", mensaje: `Falta campo requerido: ${r}` };
      }
      if (!["ensayo", "guia", "fondo", "conducir"].includes(p.modo as string)) {
        return { codigo: "invalid_payload", mensaje: `Modo inválido: ${p.modo}` };
      }
      if (!["observar", "controlar", "pleno"].includes(p.nivelDestino as string)) {
        return { codigo: "invalid_payload", mensaje: `Nivel de destino inválido: ${p.nivelDestino}` };
      }
      if (!["os", "neurona-propia", "otra-neurona"].includes(p.destino as string)) {
        return { codigo: "invalid_payload", mensaje: `Destino inválido: ${p.destino}` };
      }
      break;
    }
    case "session.created": {
      if (typeof p.sesion !== "string" || !p.sesion) {
        return { codigo: "invalid_payload", mensaje: "Falta sesion en session.created" };
      }
      if (!p.capacidades || typeof p.capacidades !== "object") {
        return { codigo: "invalid_payload", mensaje: "Falta capacidades en session.created" };
      }
      break;
    }
    case "input.text.append": {
      if (typeof p.texto !== "string") {
        return { codigo: "invalid_payload", mensaje: "Falta texto en input.text.append" };
      }
      if (p.texto.length > 100_000) {
        return { codigo: "payload_too_large", mensaje: "Texto demasiado grande (> 100k chars)" };
      }
      if (!["teclado", "voz", "pegado", "instantanea"].includes(p.fuente as string)) {
        return { codigo: "invalid_payload", mensaje: `Fuente inválida: ${p.fuente}` };
      }
      break;
    }
    case "computer.commands": {
      if (!Array.isArray(p.ordenes)) {
        return { codigo: "invalid_payload", mensaje: "Falta array ordenes en computer.commands" };
      }
      if (p.ordenes.length > 200) {
        return { codigo: "payload_too_large", mensaje: "Demasiadas órdenes (> 200)" };
      }
      for (const o of p.ordenes) {
        if (!o || typeof o !== "object") return { codigo: "invalid_payload", mensaje: "Orden inválida" };
        const ord = o as Record<string, unknown>;
        if (typeof ord.id !== "string" || typeof ord.verbo !== "string" || typeof ord.raw !== "string") {
          return { codigo: "invalid_payload", mensaje: "Orden sin id, verbo o raw" };
        }
      }
      break;
    }
    case "computer.command.results": {
      if (!Array.isArray(p.resultados)) {
        return { codigo: "invalid_payload", mensaje: "Falta array resultados en computer.command.results" };
      }
      for (const r of p.resultados) {
        if (!r || typeof r !== "object") return { codigo: "invalid_payload", mensaje: "Resultado inválido" };
        const res = r as Record<string, unknown>;
        if (typeof res.id !== "string" || typeof res.ok !== "boolean") {
          return { codigo: "invalid_payload", mensaje: "Resultado sin id u ok" };
        }
      }
      break;
    }
    case "client.state": {
      // Todos opcionales
      break;
    }
    case "media.frame.meta": {
      if (typeof p.ancho !== "number" || typeof p.alto !== "number") {
        return { codigo: "invalid_payload", mensaje: "Falta ancho/alto en media.frame.meta" };
      }
      if (!["jpeg", "png", "webp"].includes(p.formato as string)) {
        return { codigo: "invalid_payload", mensaje: `Formato inválido: ${p.formato}` };
      }
      break;
    }
    case "safety.started": {
      if (typeof p.ordenId !== "string" || typeof p.verbo !== "string" || typeof p.riesgo !== "number") {
        return { codigo: "invalid_payload", mensaje: "Falta ordenId, verbo o riesgo en safety.started" };
      }
      break;
    }
    case "safety.finished": {
      if (typeof p.ordenId !== "string") {
        return { codigo: "invalid_payload", mensaje: "Falta ordenId en safety.finished" };
      }
      if (!["permitir", "confirmar", "denegar", "parar", "pausar"].includes(p.veredicto as string)) {
        return { codigo: "invalid_payload", mensaje: `Veredicto inválido: ${p.veredicto}` };
      }
      break;
    }
    case "error": {
      if (!p.codigo || !p.mensaje) {
        return { codigo: "invalid_payload", mensaje: "Falta codigo o mensaje en error" };
      }
      break;
    }
    case "wire.gate": {
      if (typeof p.desafio !== "string") {
        return { codigo: "invalid_payload", mensaje: "Falta desafio en wire.gate" };
      }
      break;
    }
    case "wire.sink": {
      if (typeof p.respuesta !== "string") {
        return { codigo: "invalid_payload", mensaje: "Falta respuesta en wire.sink" };
      }
      break;
    }
    case "set_mode": {
      if (!["ensayo", "guia", "fondo", "conducir"].includes(p.modo as string)) {
        return { codigo: "invalid_payload", mensaje: `Modo inválido: ${p.modo}` };
      }
      if (p.modo === "conducir" && (typeof p.permiso !== "string" || !p.permiso.trim())) {
        return { codigo: "permission_required", mensaje: "Conducir necesita el permiso de la persona en su neurona" };
      }
      break;
    }
    case "task_status": {
      if (p.tareaId !== undefined && (typeof p.tareaId !== "string" || !p.tareaId)) {
        return { codigo: "invalid_payload", mensaje: "tareaId inválido en task_status" };
      }
      break;
    }
    case "tasks": {
      if (p.filtro !== undefined && !["activas", "completadas", "todas"].includes(p.filtro as string)) {
        return { codigo: "invalid_payload", mensaje: `Filtro inválido: ${p.filtro}` };
      }
      break;
    }
    case "point": {
      const porTexto = typeof p.instruccion === "string" && p.instruccion.trim().length > 0;
      const porPunto = [p.x, p.y].every((n) => typeof n === "number" && Number.isFinite(n) && n >= 0);
      const mezcla = p.instruccion !== undefined && (p.x !== undefined || p.y !== undefined);
      if (mezcla || (!porTexto && !porPunto)) {
        return { codigo: "invalid_payload", mensaje: "point necesita instruccion o bien x e y, no las dos cosas" };
      }
      break;
    }
    case "decide": {
      if (typeof p.texto !== "string" || !p.texto) {
        return { codigo: "invalid_payload", mensaje: "Falta texto en decide" };
      }
      const n = p.niveles;
      if (n !== undefined && (typeof n !== "number" || !Number.isInteger(n) || n < 2 || n > 10)) {
        return { codigo: "invalid_payload", mensaje: "niveles debe ser un entero entre 2 y 10" };
      }
      break;
    }
    case "control.result": {
      if (typeof p.respondeA !== "string" || !p.respondeA || typeof p.ok !== "boolean") {
        return { codigo: "invalid_payload", mensaje: "Falta respondeA u ok en control.result" };
      }
      break;
    }
  }

  return null;
}

/**
 * Escribe un mensaje del protocolo, añadiendo cabecera y validaciones básicas.
 * Nunca lanza: devuelve el objeto listo para serializar.
 */
export function escribirMensaje<T extends MensajeProtocolo["tipo"]>(
  tipo: T,
  payload: Extract<MensajeProtocolo, { tipo: T }>["payload"],
  opciones: OpcionesEscritura = {}
): MensajeProtocolo {
  const ahora = opciones.ts ?? Date.now();
  const id = opciones.id ?? `msg-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;

  const base: CabeceraMensaje = {
    v: PROTOCOLO_VERSION,
    tipo,
    id,
    sesion: opciones.sesion,
    ts: ahora,
  };

  const mensaje = {
    ...base,
    ...(opciones.propietario ? { propietario: opciones.propietario } : {}),
    payload,
  } as MensajeProtocolo;

  // Validar que el mensaje escrito es correcto
  const validado = leerMensaje(mensaje);
  if (!validado.ok) {
    // Esto no debería pasar si la función se usa correctamente
    console.error("[protocolo] Mensaje generado inválido:", validado.error);
  }

  return mensaje;
}

/** Crea un mensaje de error estándar. */
export function crearErrorProtocolo(
  codigo: CodigoErrorProtocolo,
  mensaje: string,
  detalle?: unknown
): ErrorProtocolo {
  return { codigo, mensaje, detalle };
}

/** Crea un mensaje de error para enviar. */
export function escribirError(
  codigo: CodigoErrorProtocolo,
  mensaje: string,
  opciones: OpcionesEscritura & { detalle?: unknown } = {}
): MensajeError {
  return escribirMensaje("error", crearErrorProtocolo(codigo, mensaje, opciones.detalle), opciones) as MensajeError;
}

/** Genera una prueba de propietario HMAC (para tests; en producción usa Web Crypto API). */
export async function generarPruebaPropietario(
  secreto: string,
  datos: string
): Promise<PruebaPropietario> {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secreto),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const nonce = crypto.randomUUID();
  const ts = Date.now();
  const mensaje = `${nonce}|${ts}|${datos}`;
  const firma = await crypto.subtle.sign("HMAC", key, encoder.encode(mensaje));
  const firmaHex = Array.from(new Uint8Array(firma))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  return { algoritmo: "hmac-sha256", firma: firmaHex, nonce, ts };
}

/** Verifica una prueba de propietario HMAC. */
export async function verificarPruebaPropietario(
  secreto: string,
  prueba: PruebaPropietario,
  datos: string
): Promise<boolean> {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secreto),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const mensaje = `${prueba.nonce}|${prueba.ts}|${datos}`;
  const firma = await crypto.subtle.sign("HMAC", key, encoder.encode(mensaje));
  const firmaHex = Array.from(new Uint8Array(firma))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  return prueba.firma === firmaHex;
}