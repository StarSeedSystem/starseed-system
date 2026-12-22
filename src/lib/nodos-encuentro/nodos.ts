/**
 * nodos — tus nodos de encuentro y qué servidor usa cada sesión (NEN1222D · 2026-12-22).
 * Contrato: `architecture/nodo-encuentro-1222.md` §1 y §3. Puro salvo `fetch` y el almacenamiento, que se inyectan.
 * El token del dueño se queda en ESTA neurona: no se sincroniza, no sale en `exportarNodos()` y nunca viaja en una invitación
 * (viaja un pase, que vale para una sala y caduca).
 */
import { contieneTurn, normalizarIceServers } from "@/lib/llamadas/ice";
import { claveSobreValida, crearClaveSobre } from "@/lib/nodos-encuentro/sobre";

export const CLAVE_NODOS = "starseed.nodos-encuentro.v1";
export const MOTIVO_HTTPS = "Desde la web hace falta https; ábrelo en la app.";

export type ModoNodo = "privado" | "publico";
export type TipoSesion = "llamada" | "estacion";
export type ServidorSesion = "auto" | "global" | "nodo" | "solo-nodo";
export interface NodoEncuentro { id: string; nombre: string; url: string; modo: ModoNodo; token?: string }
export interface AjusteSesion { servidor: ServidorSesion; nodoId?: string }
/** Lo que viaja en el timbre: url, sala, clave de los sobres, pase, modo y nombre. */
export interface InvitacionNodo { u: string; s: string; k: string; p: string; m: "nodo" | "solo-nodo"; n: string }
export type Resultado<T> = ({ ok: true } & T) | { ok: false; motivo: string };
export interface OpcionesNodo { fetch?: typeof fetch; protocoloPagina?: string; timeoutMs?: number }

type Almacen = Pick<Storage, "getItem" | "setItem">;
interface Guardado { nodos: NodoEncuentro[]; servidorSesion: Partial<Record<TipoSesion, AjusteSesion>> }

const SERVIDORES: readonly unknown[] = ["auto", "global", "nodo", "solo-nodo"];
const RE_PRIVADO = /^(localhost|\[::1\]|(127|10)(\.\d+){3}|192\.168(\.\d+){2}|169\.254(\.\d+){2}|172\.(1[6-9]|2\d|3[01])(\.\d+){2}|([a-z0-9-]+\.)+local)$/i;
const RE_LLAMADA = /^ll-[a-f0-9]{32,64}$/;
const RE_ESTACION = /^estacion-(vivo|p):[A-Za-z0-9_:-]{8,80}$/;
const RE_PASE = /^\d{1,16}\.[A-Za-z0-9_-]{43}$/;

const registro = (v: unknown): Record<string, unknown> => (v && typeof v === "object" ? (v as Record<string, unknown>) : {});
const azarHex = (n: number) => Array.from(globalThis.crypto.getRandomValues(new Uint8Array(n)), (b) => b.toString(16).padStart(2, "0")).join("");
/** Nombre legible: sin caracteres de control, 40 como mucho y sin un emoji partido al final. */
const nombreLimpio = (v: unknown) =>
  typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f-\u009f‎‏‪-‮⁦-⁩]/g, " ").trim().slice(0, 40).replace(/[\ud800-\udbff]$/, "").trim() : "";

/** https, o http solo hacia tu propia red. Sin credenciales, ruta ni parámetros. */
export function urlNodoValida(url: unknown): url is string {
  if (typeof url !== "string" || url.length > 300 || /[@?#\\\s]/.test(url)) return false;
  try {
    const u = new URL(url);
    return u.pathname === "/" && (u.protocol === "https:" || (u.protocol === "http:" && RE_PRIVADO.test(u.hostname)));
  } catch {
    return false;
  }
}

/** Dirección del WebSocket. Ni el pase ni la sala van en ella: viajan en el primer mensaje. */
export function urlWs(url: string, tipo: TipoSesion): string | null {
  return urlNodoValida(url) ? `${new URL(url).origin.replace(/^http/, "ws")}/v1/${tipo}` : null;
}

/** Por qué esta página no puede usar el nodo (`null` = puede intentarlo; no dice que esté conectado). */
export function motivoNoUsable(url: string, protocoloPagina: string | undefined = globalThis.location?.protocol): string | null {
  if (!urlNodoValida(url)) return "La dirección del nodo no es válida.";
  return protocoloPagina === "https:" && new URL(url).protocol === "http:" ? MOTIVO_HTTPS : null;
}

/* ───────────── Lista y ajuste, en esta neurona ───────────── */

function sanearNodo(v: unknown): NodoEncuentro | null {
  const o = registro(v);
  const nombre = nombreLimpio(o.nombre);
  if (typeof o.id !== "string" || !o.id || o.id.length > 80 || !nombre || !urlNodoValida(o.url)) return null;
  if (o.modo !== "privado" && o.modo !== "publico") return null;
  if (o.token !== undefined && (typeof o.token !== "string" || !/^[\x21-\x7e]{1,512}$/.test(o.token))) return null;
  return { id: o.id, nombre, url: new URL(o.url).origin, modo: o.modo, ...(o.token ? { token: o.token } : {}) };
}

function leer(almacen?: Almacen): Guardado {
  try {
    const o = registro(JSON.parse((almacen ?? localStorage).getItem(CLAVE_NODOS) ?? "null"));
    const nodos = (Array.isArray(o.nodos) ? o.nodos : []).map(sanearNodo).filter((n): n is NodoEncuentro => n !== null);
    const servidorSesion: Guardado["servidorSesion"] = {};
    for (const tipo of ["llamada", "estacion"] as const) {
      const a = registro(registro(o.servidorSesion)[tipo]);
      if (SERVIDORES.includes(a.servidor)) servidorSesion[tipo] = { servidor: a.servidor as ServidorSesion, ...(typeof a.nodoId === "string" ? { nodoId: a.nodoId } : {}) };
    }
    return { nodos, servidorSesion };
  } catch {
    return { nodos: [], servidorSesion: {} };
  }
}

function escribir(g: Guardado, almacen?: Almacen): boolean {
  try {
    (almacen ?? localStorage).setItem(CLAVE_NODOS, JSON.stringify(g));
    return true;
  } catch {
    return false;
  }
}

export const listarNodos = (almacen?: Almacen): NodoEncuentro[] => leer(almacen).nodos;

/** Añade un nodo o reemplaza el que tiene su id. `null` si algún dato no vale o no se pudo guardar. */
export function guardarNodo(nodo: Omit<NodoEncuentro, "id"> & { id?: string }, almacen?: Almacen): NodoEncuentro | null {
  const n = sanearNodo({ ...nodo, id: nodo.id ?? `nodo-${azarHex(8)}` });
  if (!n) return null;
  const g = leer(almacen);
  const i = g.nodos.findIndex((x) => x.id === n.id);
  if (i < 0) g.nodos.push(n);
  else g.nodos[i] = n;
  return escribir(g, almacen) ? n : null;
}

/** Quita un nodo. La sesión que lo usaba conserva su ajuste: «Únicamente mi nodo» no pasa sola al servidor global. */
export function borrarNodo(id: string, almacen?: Almacen): boolean {
  const g = leer(almacen);
  const nodos = g.nodos.filter((n) => n.id !== id);
  return nodos.length < g.nodos.length && escribir({ ...g, nodos }, almacen);
}

/** La lista para enseñar o copiar, sin tokens. */
export const exportarNodos = (almacen?: Almacen): Omit<NodoEncuentro, "token">[] =>
  listarNodos(almacen).map(({ id, nombre, url, modo }) => ({ id, nombre, url, modo }));

export const leerServidorSesion = (tipo: TipoSesion, almacen?: Almacen): AjusteSesion => leer(almacen).servidorSesion[tipo] ?? { servidor: "auto" };

export function guardarServidorSesion(tipo: TipoSesion, ajuste: AjusteSesion, almacen?: Almacen): boolean {
  if (!SERVIDORES.includes(ajuste.servidor)) return false;
  const g = leer(almacen);
  return escribir({ ...g, servidorSesion: { ...g.servidorSesion, [tipo]: ajuste } }, almacen);
}

/** El nodo elegido para ese tipo de sesión; `null` si no hay o ya se borró. */
export function nodoDeSesion(tipo: TipoSesion, almacen?: Almacen): NodoEncuentro | null {
  const { nodos, servidorSesion } = leer(almacen);
  return nodos.find((n) => n.id === servidorSesion[tipo]?.nodoId) ?? null;
}

/* ───────────── Hablar con el nodo ───────────── */

const fallo = (motivo: string) => ({ ok: false as const, motivo });

/** Una petición con tope de tiempo. Sin cookies ni redirecciones: el token y el pase solo llegan al nodo elegido. */
async function pedir(url: string, ruta: string, o: OpcionesNodo, cuerpo?: unknown, token?: string): Promise<Resultado<{ status: number; j: Record<string, unknown> }>> {
  const motivo = motivoNoUsable(url, o.protocoloPagina);
  if (motivo) return fallo(motivo);
  const ctrl = new AbortController();
  const tope = setTimeout(() => ctrl.abort(), o.timeoutMs ?? 5000);
  try {
    const r = await (o.fetch ?? fetch)(`${new URL(url).origin}${ruta}`, {
      method: cuerpo ? "POST" : "GET",
      headers: { ...(cuerpo ? { "content-type": "application/json" } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}) },
      ...(cuerpo ? { body: JSON.stringify(cuerpo) } : {}),
      cache: "no-store", credentials: "omit", redirect: "error", signal: ctrl.signal,
    });
    return { ok: true, status: r.status, j: r.ok ? registro(await r.json()) : {} };
  } catch {
    return fallo("El nodo no responde.");
  } finally {
    clearTimeout(tope);
  }
}

/** Pregunta al nodo quién es. Solo da «ok» si contestó ahora mismo y es un nodo de encuentro. */
export async function probarNodo(url: string, o: OpcionesNodo = {}): Promise<Resultado<{ nombre: string; modo: ModoNodo; llamadas: boolean; estaciones: boolean; turn: boolean }>> {
  const r = await pedir(url, "/salud", o);
  if (!r.ok) return r;
  const { j } = r;
  if (r.status !== 200 || j.ok !== true || j.version !== 1 || (j.modo !== "privado" && j.modo !== "publico")) return fallo("Esa dirección contesta, pero no es un nodo de encuentro.");
  return { ok: true, nombre: nombreLimpio(j.nombre), modo: j.modo, llamadas: j.llamadas === true, estaciones: j.estaciones === true, turn: j.turn === true };
}

/** Pase para UNA sala: 12 h como mucho en un nodo privado y 2 h en uno público (que no recibe ningún token). */
export async function pedirPase(nodo: NodoEncuentro, sala: string, segundos: number, o: OpcionesNodo = {}): Promise<Resultado<{ pase: string; caduca: number }>> {
  const privado = nodo.modo === "privado";
  if (privado && !nodo.token) return fallo("Este nodo es privado: falta su token.");
  if (!RE_LLAMADA.test(sala) && !RE_ESTACION.test(sala)) return fallo("La sala no es válida.");
  const tiempo = Math.max(60, Math.min(Math.floor(segundos) || 0, privado ? 43_200 : 7_200));
  const r = await pedir(nodo.url, "/v1/pase", o, { sala, segundos: tiempo }, privado ? nodo.token : undefined);
  if (!r.ok) return r;
  if (r.status === 401 || r.status === 403) return fallo("El nodo no aceptó el token.");
  const { pase, caduca } = r.j;
  return typeof pase === "string" && RE_PASE.test(pase) && typeof caduca === "number" ? { ok: true, pase, caduca } : fallo("El nodo no dio un pase.");
}

/** Credenciales de retransmisión (TURN) del nodo, con el pase de la sala. */
export async function pedirTurn(url: string, sala: string, pase: string, o: OpcionesNodo = {}): Promise<Resultado<{ iceServers: RTCIceServer[]; caduca: number }>> {
  const r = await pedir(url, "/v1/turn", o, { sala, pase });
  if (!r.ok) return r;
  if (r.status === 404) return fallo("Este nodo no ofrece retransmisión de audio y vídeo.");
  const iceServers = normalizarIceServers(r.j.iceServers);
  return contieneTurn(iceServers) && typeof r.j.caduca === "number" ? { ok: true, iceServers, caduca: r.j.caduca } : fallo("El nodo no dio una retransmisión utilizable.");
}

/* ───────────── Invitación ───────────── */

/** Invitación a una llamada por tu nodo: sala y clave nuevas, y un pase en lugar del token. */
export async function crearInvitacionNodo(nodo: NodoEncuentro, q: { modo: InvitacionNodo["m"]; sala?: string }, o: OpcionesNodo = {}): Promise<Resultado<{ invitacion: InvitacionNodo; caduca: number }>> {
  const sala = q.sala ?? `ll-${azarHex(16)}`;
  const r = await pedirPase(nodo, sala, 43_200, o);
  if (!r.ok) return r;
  const invitacion = leerInvitacionNodo({ u: nodo.url, s: sala, k: crearClaveSobre(), p: r.pase, m: q.modo, n: nodo.nombre });
  return invitacion ? { ok: true, invitacion, caduca: r.caduca } : fallo("No se pudo preparar la invitación.");
}

/** Lee una invitación que manda OTRO aparato: solo los campos conocidos, y `null` si alguno no encaja. No guarda el nodo. */
export function leerInvitacionNodo(v: unknown): InvitacionNodo | null {
  const { u, s, k, p, m, n } = registro(v);
  const nombre = nombreLimpio(n);
  if (!urlNodoValida(u) || typeof s !== "string" || !RE_LLAMADA.test(s) || !claveSobreValida(k)) return null;
  if (typeof p !== "string" || !RE_PASE.test(p) || (m !== "nodo" && m !== "solo-nodo") || !nombre) return null;
  return { u: new URL(u).origin, s, k, p, m, n: nombre };
}
