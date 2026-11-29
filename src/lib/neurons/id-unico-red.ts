/**
 * (NEU1128B) ID único de aparato en TODA la red StarSeed. Módulo puro: sin red, sin disco.
 *
 * La persona escribe el ID que quiera (letras, números, emoji). Se GUARDA como lo escribió y se COMPARA
 * en forma canónica (NFKC, minúsculas, espacios a guion). El servidor decide si está libre; aquí viven las
 * reglas, las sugerencias, el flujo «reservar → ocupado / pendiente» con un puerto simulable y el aviso de
 * conflicto por la malla sin internet.
 */

export const ID_APARATO_MAX = 40;

/** IDs que el sistema se guarda para sí (se comparan en forma canónica). */
export const IDS_RESERVADOS: readonly string[] = [
  "admin", "root", "system", "sistema", "genesis", "metagenesis", "poligenesis", "protogenesis",
  "starseed", "astraura", "aurora", "neurona", "aparato", "todos", "all", "null", "undefined",
  "default", "mesh", "red", "servidor", "server", "localhost", "yo", "me",
];

// Cc = control · Zl/Zp = separadores de línea y de párrafo (por propiedad: un literal U+2028 dentro de la regex la rompe).
const CONTROL = /\p{Cc}|\p{Zl}|\p{Zp}/u;

/** Forma con la que se comparan dos IDs. Pura. */
export function idCanonico(id: string): string {
  return String(id ?? "").normalize("NFKC").toLowerCase().trim().replace(/\s+/gu, "-");
}

/** Quita caracteres de control y recorta a 40 caracteres (un emoji cuenta uno). Pura. */
export function limpiarIdAparato(id: string): string {
  const sinControl = String(id ?? "").replace(/\p{Cc}|\p{Zl}|\p{Zp}/gu, "").trim();
  return Array.from(sinControl).slice(0, ID_APARATO_MAX).join("").trim();
}

export type ValidacionId =
  | { ok: true; visible: string; canonico: string }
  | { ok: false; motivo: "vacio" | "largo" | "control" | "reservado"; mensaje: string };

/** ¿Es un ID aceptable? Solo se rechazan vacíos, más de 40, control y reservados. Pura. */
export function validarIdAparato(id: string): ValidacionId {
  const crudo = String(id ?? "");
  if (CONTROL.test(crudo)) return { ok: false, motivo: "control", mensaje: "El ID no puede llevar caracteres de control." };
  const visible = crudo.trim();
  if (!visible) return { ok: false, motivo: "vacio", mensaje: "Escribe un ID (de 1 a 40 caracteres)." };
  if (Array.from(visible).length > ID_APARATO_MAX) {
    return { ok: false, motivo: "largo", mensaje: `El ID admite hasta ${ID_APARATO_MAX} caracteres.` };
  }
  const canonico = idCanonico(visible);
  if (IDS_RESERVADOS.includes(canonico)) {
    return { ok: false, motivo: "reservado", mensaje: "Ese ID lo reserva el sistema. Elige otro." };
  }
  return { ok: true, visible, canonico };
}

/**
 * Hasta `cuantas` alternativas con sufijo corto cuando `id` está ocupado. Deterministas para la misma
 * `semilla` (la interfaz no baila al re-renderizar). Excluye lo que ya consta ocupado. Pura.
 */
export function sugerenciasId(
  id: string,
  opciones?: { ocupados?: Iterable<string>; semilla?: string; cuantas?: number },
): string[] {
  const cuantas = opciones?.cuantas ?? 3;
  const ocupados = new Set(Array.from(opciones?.ocupados ?? [], idCanonico));
  const base = Array.from(limpiarIdAparato(id).replace(/\s+/gu, "-")).slice(0, ID_APARATO_MAX - 5).join("");
  if (!base) return [];
  const semilla = opciones?.semilla ?? base;
  let h = 2166136261;
  for (const c of semilla) h = Math.imul(h ^ (c.codePointAt(0) ?? 0), 16777619) >>> 0;
  const salida: string[] = [];
  for (let i = 0; salida.length < cuantas && i < 200; i++) {
    h = Math.imul(h ^ (i + 1), 16777619) >>> 0;
    const sufijo = (h % 1296).toString(36).padStart(2, "0") + (i < 3 ? "" : String((h >>> 8) % 10));
    const candidato = `${base}-${sufijo}`;
    const canon = idCanonico(candidato);
    if (ocupados.has(canon) || salida.some((s) => idCanonico(s) === canon)) continue;
    if (validarIdAparato(candidato).ok) salida.push(candidato);
  }
  return salida;
}

/* ── Flujo contra el registro del servidor (puerto simulable) ── */

export type RespuestaPuerto<T> =
  | { tipo: "ok"; valor: T }
  | { tipo: "sin-red" }
  | { tipo: "sin-funcion" };

export interface PuertoRegistroId {
  libre(id: string): Promise<RespuestaPuerto<boolean>>;
  reservar(id: string, sync: string, neurona: string | null): Promise<RespuestaPuerto<{ ok: boolean; motivo?: string }>>;
}

export type EstadoComprobacion = "libre" | "ocupado" | "desconocido";

/** Comprobación mientras se escribe. «desconocido» = sin internet o sin migración: no se molesta a nadie. */
export async function comprobarIdLibre(puerto: PuertoRegistroId, id: string): Promise<EstadoComprobacion> {
  const v = validarIdAparato(id);
  if (!v.ok) return "desconocido";
  try {
    const r = await puerto.libre(v.visible);
    if (r.tipo !== "ok") return "desconocido";
    return r.valor ? "libre" : "ocupado";
  } catch {
    return "desconocido";
  }
}

export type ResultadoReserva =
  | { estado: "reservado"; visible: string }
  | { estado: "ocupado"; visible: string; mensaje: string; sugerencias: string[] }
  | { estado: "pendiente"; visible: string }
  | { estado: "sin-registro"; visible: string }
  | { estado: "invalido"; mensaje: string };

export const MENSAJE_OCUPADO = "Ese ID ya lo usa otro aparato de la red";

/**
 * Reserva `id` para `sync`. Ocupado → NO se guarda y salen sugerencias libres. Sin internet → «pendiente»
 * (se reserva al volver la conexión). Sin la función en el servidor (migración sin aplicar) → «sin-registro»:
 * se guarda como hoy. Nunca lanza.
 */
export async function reservarIdAparato(
  puerto: PuertoRegistroId,
  entrada: { id: string; sync: string; neurona?: string | null },
): Promise<ResultadoReserva> {
  const v = validarIdAparato(entrada.id);
  if (!v.ok) return { estado: "invalido", mensaje: v.mensaje };
  try {
    const r = await puerto.reservar(v.visible, entrada.sync, entrada.neurona ?? null);
    if (r.tipo === "sin-red") return { estado: "pendiente", visible: v.visible };
    if (r.tipo === "sin-funcion") return { estado: "sin-registro", visible: v.visible };
    if (r.valor.ok) return { estado: "reservado", visible: v.visible };
    if (r.valor.motivo && r.valor.motivo !== "ocupado") return { estado: "pendiente", visible: v.visible };
    const libres: string[] = [];
    for (const s of sugerenciasId(v.visible, { semilla: entrada.sync, cuantas: 6 })) {
      if (libres.length >= 3) break;
      if ((await comprobarIdLibre(puerto, s)) === "libre") libres.push(s);
    }
    return { estado: "ocupado", visible: v.visible, mensaje: MENSAJE_OCUPADO, sugerencias: libres };
  } catch {
    return { estado: "pendiente", visible: v.visible };
  }
}

/** Reserva de lo «pendiente de confirmar»: si ahora está ocupado se AVISA; nunca se cambia solo. */
export type ConfirmacionPendiente =
  | { estado: "nada" }
  | { estado: "aun-pendiente" }
  | { estado: "confirmado"; visible: string }
  | { estado: "elegir-otro"; visible: string; sugerencias: string[] };

export async function confirmarIdPendiente(
  puerto: PuertoRegistroId,
  pendiente: { id: string; sync: string; neurona?: string | null } | null,
): Promise<ConfirmacionPendiente> {
  if (!pendiente) return { estado: "nada" };
  const r = await reservarIdAparato(puerto, pendiente);
  if (r.estado === "reservado" || r.estado === "sin-registro") return { estado: "confirmado", visible: pendiente.id };
  if (r.estado === "ocupado") return { estado: "elegir-otro", visible: r.visible, sugerencias: r.sugerencias };
  return { estado: "aun-pendiente" };
}

/* ── Conflicto por la malla (sin internet): solo aviso, sin renombrar ── */

export interface AparatoAnunciado {
  /** ID de sincronización del aparato. */
  sync: string;
  idUnico?: string;
  /** Desde cuándo está vinculado (ms). */
  desde?: number;
  /** Cuándo reservó el ID en el servidor (ms), si lo reservó. */
  reservadoEn?: number;
}

export interface ConflictoId {
  /** Este aparato lleva un ID que otro enlazado también anuncia. */
  conflicto: boolean;
  /** Conserva el ID; el otro debería elegir uno nuevo. */
  gana: boolean;
  con: string[];
}

function clavePrioridad(a: AparatoAnunciado): [number, number, string] {
  return [a.reservadoEn ?? Number.MAX_SAFE_INTEGER, a.desde ?? Number.MAX_SAFE_INTEGER, a.sync];
}

/**
 * Para cada aparato que comparte ID canónico con otro: gana quien lo reservó antes; si ninguno lo reservó,
 * el de `desde` más antiguo; al final, el `sync` menor. Los dos lo muestran como conflicto. Pura.
 */
export function conflictosDeId(aparatos: readonly AparatoAnunciado[]): Record<string, ConflictoId> {
  const grupos = new Map<string, Map<string, AparatoAnunciado>>();
  for (const a of aparatos ?? []) {
    if (!a?.sync || !a.idUnico) continue;
    const c = idCanonico(a.idUnico);
    if (!c) continue;
    const g = grupos.get(c) ?? new Map<string, AparatoAnunciado>();
    g.set(a.sync, a);
    grupos.set(c, g);
  }
  const salida: Record<string, ConflictoId> = {};
  for (const g of grupos.values()) {
    const miembros = Array.from(g.values());
    if (miembros.length < 2) continue;
    const orden = [...miembros].sort((x, y) => {
      const a = clavePrioridad(x);
      const b = clavePrioridad(y);
      return a[0] - b[0] || a[1] - b[1] || a[2].localeCompare(b[2]);
    });
    for (const m of miembros) {
      salida[m.sync] = { conflicto: true, gana: orden[0].sync === m.sync, con: miembros.filter((o) => o.sync !== m.sync).map((o) => o.sync) };
    }
  }
  return salida;
}
