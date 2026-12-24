"use client";

/** Hablar con un nodo StarSeed (NOD1224 · architecture/nodos-starseed-1224.md §3): tu sesión va en cada petición y el nodo la comprueba. */
import { createClient } from "@/utils/supabase/client";
import { INTERPRETE, extension } from "./abrir";
import type { Capacidad, NodoStarseed, TarifaNodo } from "./cuenta";

export type TipoRecurso = "almacen" | "neurona" | "contenedor" | "nodo";
export type EstadoRecurso = "parado" | "encendiendo" | "encendido" | "sin-semillas" | "borrando";
export interface ConfigRecurso {
  vcpu?: number; ramMb?: number; discoMb: number; apagarMin?: number; internet?: boolean; publico?: boolean;
  plantilla?: "web" | "programa"; orden?: string; entorno?: Record<string, string>; rol?: "encuentro" | "estaciones";
}
export interface Recurso {
  id: string; tipo: TipoRecurso; nombre: string; config: ConfigRecurso; estado: EstadoRecurso; motivo: string | null; creado: number;
  gastado: number; porHora: number; porHoraParado: number; web: string | null; pase: string | null;
}
export interface Ficha { id: string; nombre: string; oferta: Capacidad; libre: Capacidad; tarifa: TarifaNodo; ia: string[] }
export interface Mio { recursos: Recurso[]; usadoBytes: number; eventos: { t: number; que: string }[] }
export interface ArchivoNodo { ruta: string; bytes: number; tipo: string; huella: string; modificado: number; enlace: string | null }
export interface SalidaOrden { codigo: number | null; texto: string; carpeta?: string; agotado?: boolean; cortado?: boolean }

export class ErrorNodo extends Error {
  constructor(readonly codigo: number, motivo: string) { super(motivo); this.name = "ErrorNodo"; }
}
const SIN_CONEXION = "El nodo no responde. Puede estar reiniciándose; prueba en un momento.";
const frase = (m: string) => `${m[0].toUpperCase()}${m.slice(1)}${/[.!?]$/.test(m) ? "" : "."}`;
type Destino = Pick<NodoStarseed, "url">;
interface Opciones { metodo?: string; json?: unknown; cuerpo?: Blob; cabeceras?: Record<string, string>; plazoMs?: number; senal?: AbortSignal }

async function pedir(nodo: Destino, ruta: string, op: Opciones = {}): Promise<Response> {
  const { data } = await createClient().auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new ErrorNodo(401, "Inicia sesión en StarSeed.");
  const plazo = AbortSignal.timeout(op.plazoMs ?? 60_000);
  let r: Response;
  try {
    r = await fetch(nodo.url + ruta, {
      method: op.metodo ?? "GET", cache: "no-store", credentials: "omit", signal: op.senal ? AbortSignal.any([op.senal, plazo]) : plazo,
      headers: { authorization: `Bearer ${token}`, ...(op.json !== undefined ? { "content-type": "application/json" } : {}), ...op.cabeceras },
      body: op.json !== undefined ? JSON.stringify(op.json) : op.cuerpo,
    });
  } catch (e) {
    if (op.senal?.aborted) throw e;
    throw new ErrorNodo(0, SIN_CONEXION);
  }
  if (r.ok) return r;
  const motivo = await r.json().then((x: { error?: unknown }) => x.error, () => null);
  throw new ErrorNodo(r.status, typeof motivo === "string" && motivo ? frase(motivo) : SIN_CONEXION);
}
const json = async <T,>(nodo: Destino, ruta: string, op?: Opciones): Promise<T> => (await pedir(nodo, ruta, op)).json() as Promise<T>;
const enRuta = (ruta: string) => ruta.split("/").filter(Boolean).map(encodeURIComponent).join("/");

export const nuevoId = (): string => Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, "0")).join("");
export const fichaDe = (n: Destino) => json<Ficha>(n, "/v1/nodo");
export const mio = (n: Destino) => json<Mio>(n, "/v1/mio");
/** `id` se elige antes de pedir: repetir la petición con el mismo no crea dos. */
export const crear = (n: Destino, id: string, tipo: TipoRecurso, nombre: string, config: ConfigRecurso) =>
  json<Recurso>(n, "/v1/recursos", { metodo: "POST", json: { id, tipo, nombre, config }, plazoMs: 120_000 });
export const cambiar = (n: Destino, id: string, cambio: { nombre?: string; config?: Partial<ConfigRecurso> }) => json<Recurso>(n, `/v1/recursos/${id}`, { metodo: "PATCH", json: cambio });
export const borrar = (n: Destino, id: string) => json<object>(n, `/v1/recursos/${id}`, { metodo: "DELETE" });
export const encender = (n: Destino, id: string) => json<Recurso>(n, `/v1/recursos/${id}/encender`, { metodo: "POST", plazoMs: 120_000 });
export const parar = (n: Destino, id: string) => json<Recurso>(n, `/v1/recursos/${id}/parar`, { metodo: "POST" });
export const registros = (n: Destino, id: string) => json<SalidaOrden>(n, `/v1/recursos/${id}/registros`);
export const ejecutarOrden = (n: Destino, id: string, orden: string, carpeta?: string, plazoS = 120) =>
  json<SalidaOrden>(n, `/v1/recursos/${id}/orden`, { metodo: "POST", json: { orden, carpeta, plazoS }, plazoMs: (plazoS + 20) * 1000 });
export const ponerEnRecurso = (n: Destino, id: string, ruta: string, datos: Blob) =>
  json<object>(n, `/v1/recursos/${id}/archivo?ruta=${encodeURIComponent(ruta)}`, { metodo: "PUT", cuerpo: datos, plazoMs: 600_000 });
export const sacarDeRecurso = async (n: Destino, id: string, ruta: string) => (await pedir(n, `/v1/recursos/${id}/archivo?ruta=${encodeURIComponent(ruta)}`, { plazoMs: 600_000 })).blob();

export const archivos = async (n: Destino, prefijo = "") => (await json<{ archivos: ArchivoNodo[] }>(n, `/v1/archivos?prefijo=${encodeURIComponent(prefijo)}`)).archivos;
export const subir = (n: Destino, ruta: string, datos: Blob, tipo = datos.type, cifrado = false) =>
  json<object>(n, `/v1/archivos/${enRuta(ruta)}`, { metodo: "PUT", cuerpo: datos, cabeceras: { "content-type": tipo || "application/octet-stream", ...(cifrado ? { "x-cifrado": "1" } : {}) }, plazoMs: 3_600_000 });
export const bajar = async (n: Destino, ruta: string) => (await pedir(n, `/v1/archivos/${enRuta(ruta)}`, { plazoMs: 3_600_000 })).blob();
export const quitarArchivo = (n: Destino, ruta: string) => json<object>(n, `/v1/archivos/${enRuta(ruta)}`, { metodo: "DELETE" });
/** Falla si en el destino ya hay algo. */
export const moverArchivo = (n: Destino, ruta: string, a: string) => json<object>(n, `/v1/archivos/${enRuta(ruta)}`, { metodo: "POST", json: { mover: a } });
export const compartirArchivo = async (n: Destino, ruta: string, si: boolean) => (await json<{ enlace: string | null }>(n, `/v1/archivos/${enRuta(ruta)}`, { metodo: "POST", json: { compartir: si } })).enlace;

export const preguntar = (n: Destino, modelo: string, mensajes: { role: string; content: string }[], maximo = 512, senal?: AbortSignal) =>
  json<{ texto: string; tokens: number; gasto: number }>(n, "/v1/ia", { metodo: "POST", json: { modelo, mensajes, maximo }, plazoMs: 330_000, senal });

/* ── Ejecutar un archivo ── */
/** PURA. Nombre que no puede salirse de su carpeta ni colar otra orden. */
export const nombreSeguro = (nombre: string): string => nombre.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9._ -]/g, "_").replace(/^[.\s-]+/, "").slice(-90) || "programa";

/** Copia el archivo a una neurona virtual encendida y lo ejecuta allí. */
export async function ejecutarArchivo(n: Destino, id: string, nombre: string, datos: Blob): Promise<SalidaOrden> {
  const seguro = nombreSeguro(nombre);
  await ejecutarOrden(n, id, "mkdir -p /datos/programas", "/datos", 20);
  await ponerEnRecurso(n, id, `/datos/programas/${seguro}`, datos);
  return ejecutarOrden(n, id, `${INTERPRETE[extension(seguro)]} '${seguro}'`, "/datos/programas", 300);
}

/** PURA. Semillas por hora de una configuración, con las cuentas del nodo (medidor.mjs · porHora). */
export function costeHora(tipo: TipoRecurso, c: ConfigRecurso, encendido: boolean, t: TarifaNodo): number {
  if (tipo === "almacen") return ((c.discoMb / 1024) * t.almacenGbMes) / 730;
  return ((c.discoMb / 1024) * t.discoGbMes) / 730 + (encendido ? (c.vcpu ?? 0) * t.vcpuHora + ((c.ramMb ?? 0) / 1024) * t.ramGbHora : 0);
}
