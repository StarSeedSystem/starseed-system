// Alcance · seguimiento del servidor (CON1206E) · SOLO SERVIDOR: importa
// node:fs y solo puede importarlo una ruta o otro módulo de servidor.
// ─────────────────────────────────────────────────────────────────────────────
// Lee el almacén privado `~/.starseed/alcance/` para los estados de seguimiento
// de los vínculos (listas, notas activas, próximos pasos con fecha).
// La dirección de contacto JAMÁS se guarda ni viaja en el estado: se resuelve
// a cada lectura SOLO para mostrarla (R5). Contrato:
// architecture/canal-contactos-difusion-1206.md §2 y §3.
//
// Este módulo SOLO puede importarse en rutas server (getServerSideProps,
// renderToString, etc.) o en route handlers con runtime: "nodejs".
// En el navegador/client dará error por importar node:fs.

import { appendFile, mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { resolverDestino } from "@/lib/alcance/alcance-tipos";
import type { DestinoResuelto } from "@/lib/alcance/alcance-tipos";

export interface DepsFs {
  readdir: (ruta: string) => Promise<string[]>;
  readFile: (ruta: string, encoding: "utf-8") => Promise<string>;
}

type RutasAlcance = ReturnType<typeof rutasAlcance>;

export type Crudo = Record<string, unknown>;
export interface LugarAlcance { raiz?: string; casa?: string; ahora?: Date; hace?: typeof fetch }
export interface ResultadoSeguimiento { ok: boolean; error?: string; motivos?: string[]; vinculo?: Crudo }

const tuEnv = (nombre: string) => ((process.env as Record<string, string | undefined>)[nombre] || "").trim();

/* Rutas del almacén privado (carpeta 700, archivos 600 en la escritura Python). */
export function rutasAlcance(lugar: LugarAlcance = {}) {
  const base = path.join(lugar.casa ?? os.homedir(), ".starseed", "alcance");
  return {
    objetivos: path.join(base, "objetivos"),
    supresion: path.join(base, "supresion.json"),
    registro: path.join(base, "registro.jsonl"),
    ficha: (id: string) => path.join(base, "fichas", `${id.replace(/[^A-Za-z0-9._-]/g, "_")}.json`),
  };
}
const leerJson = async (ruta: string): Promise<unknown> =>
  readFile(ruta, "utf-8").then((t) => JSON.parse(t) as unknown, () => null);

/* ── Estado de un vínculo de contacto ────────────────────────────────── */

export interface EstadoVinculo {
  id: string;
  nombrePublico: string;
  nivel: "alto" | "medio" | "bajo";
  medio: string;
  canalPublicado: string;
  estado: "descubierto" | "investigado" | "prospecto" | "borrador" | "aprobado" | "enviado" | "respondido" | "en-conversacion" | "cola" | "en-pausa" | "no-interesa" | "baja";
  notas: { texto: string; autor: string; proximoPaso: string; proximoPasoFecha: string; fecha: string }[];
  recuerdos: { mensaje: string; autor: string; fecha: string }[];
}

/** Leer el estado completo de un vínculo desde el almacén privado. */
export async function leerVinculo(id: string, lugar: LugarAlcance = {}): Promise<EstadoVinculo | null> {
  const rutas = rutasAlcance(lugar);
  const crudo = await leerJson(path.join(rutas.objetivos, `${id}.json`));
  if (!crudo || typeof crudo !== "object") return null;

  const obj = crudo as { [k: string]: unknown; nombre_publico?: string; nivel?: string; canal_contacto?: any; estado?: string; notas?: any; recuerdos?: any };

  const notas: { texto: string; autor: string; proximoPaso: string; proximoPasoFecha: string; fecha: string }[] =
    (Array.isArray(obj.notas) ? obj.notas : []).map((n: any) => ({
      texto: typeof n?.texto === "string" ? n.texto : "",
      autor: typeof n?.autor === "string" ? n.autor : "",
      proximoPaso: typeof n?.proximoPaso === "string" ? n.proximoPaso : "",
      proximoPasoFecha: typeof n?.proximoPasoFecha === "string" ? n.proximoPasoFecha : "",
      fecha: typeof n?.fecha === "string" ? n.fecha : "",
    })) || [];

  const recuerdos: { mensaje: string; autor: string; fecha: string }[] =
    (Array.isArray(obj.recuerdos) ? obj.recuerdos : []).map((r: any) => ({
      mensaje: typeof r?.mensaje === "string" ? r.mensaje : "",
      autor: typeof r?.autor === "string" ? r.autor : "",
      fecha: typeof r?.fecha === "string" ? r.fecha : "",
    })) || [];

  const canalContacto: Record<string, any> | null = obj.canal_contacto && typeof obj.canal_contacto === "object" ? (obj.canal_contacto as Record<string, any>) : null;
  const medio = canalContacto && typeof canalContacto.medio === "string" ? canalContacto.medio : "";
  const valor = canalContacto && typeof canalContacto.valor === "string" ? canalContacto.valor : "";
  const fuente_url = canalContacto && typeof canalContacto.fuente_url === "string" ? canalContacto.fuente_url : "";
  const canalPublicado = `${valor}`.trim() || (fuente_url.startsWith("https://") ? fuente_url : "");

  return {
    id: `${obj.id ?? id}`.trim(),
    nombrePublico: `${obj.nombre_publico ?? ""}`.trim().slice(0, 120),
    nivel: NIVELES.includes(`${obj.nivel}`.trim().toLowerCase() as "alto" | "medio" | "bajo")
      ? `${obj.nivel}`.trim().toLowerCase() as "alto" | "medio" | "bajo"
      : "alto",
    medio,
    canalPublicado,
    estado: obj.estado ? `${obj.estado}`.trim() as EstadoVinculo["estado"] : "descubierto",
    notas,
    recuerdos,
  };
}

/** Escribir/actualizar el estado de un vínculo en el almacén privado. */
export async function escribirVinculo(id: string, datos: Partial<EstadoVinculo>, lugar: LugarAlcance = {}): Promise<{ ok: boolean; error?: string }> {
  const rutas = rutasAlcance(lugar);
  const rutaObjetivo = path.join(rutas.objetivos, `${id}.json`);

  try {
    await mkdir(path.dirname(rutaObjetivo), { recursive: true });
    const crudoActual = await leerJson(rutaObjetivo);
    const actual = crudoActual && typeof crudoActual === "object" ? (crudoActual as Record<string, any>) : {};
    const nuevo = {
      ...actual,
      id,
      nombre_publico: datos.nombrePublico ?? (actual.nombre_publico ?? ""),
      nivel: datos.nivel ?? (actual.nivel ?? "alto"),
      canal_contacto: {
        medio: datos.medio ?? (actual.canal_contacto && typeof actual.canal_contacto === 'object' ? (actual.canal_contacto as any).medio : ""),
        valor: datos.canalPublicado ?? (actual.canal_contacto && typeof actual.canal_contacto === 'object' ? (actual.canal_contacto as any).valor : ""),
        fuente_url: datos.canalPublicado?.startsWith("https://") ? "" : (actual.canal_contacto && typeof actual.canal_contacto === 'object' ? (actual.canal_contacto as any).fuente_url : ""),
      },
      estado: datos.estado ?? (actual.estado ?? "descubierto"),
      notas: datos.notas ?? (actual.notas ?? []),
      recuerdos: datos.recuerdos ?? (actual.recuerdos ?? []),
    };
    await writeFile(rutaObjetivo, JSON.stringify(nuevo, null, 2), "utf-8");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "No se pudo escribir el vínculo." };
  }
}

/** Añadir una nota activa a un vínculo. */
export async function anadirNota(id: string, nota: { texto: string; autor: string; proximoPaso: string; proximoPasoFecha: string }, lugar: LugarAlcance = {}): Promise<{ ok: boolean; error?: string }> {
  const rutas = rutasAlcance(lugar);
  const rutaObjetivo = path.join(rutas.objetivos, `${id}.json`);
  const crudoActual = await leerJson(rutaObjetivo);
  if (!crudoActual || typeof crudoActual !== "object") return { ok: false, error: "Vínculo no encontrado." };

  const actual = crudoActual as Crudo;
  const notas: any[] = Array.isArray(actual.notas) ? actual.notas : [];
  const nuevaNota = {
    texto: nota.texto,
    autor: nota.autor,
    proximoPaso: nota.proximoPaso,
    proximoPasoFecha: nota.proximoPasoFecha,
    fecha: new Date().toISOString(),
  };

  await writeFile(rutaObjetivo, JSON.stringify({ ...actual, notas: [...notas, nuevaNota] }, null, 2), "utf-8");
  return { ok: true };
}

/** Marcar el estado de un vínculo. */
export async function marcarVinculo(id: string, estado: string, lugar: LugarAlcance = {}): Promise<{ ok: boolean; error?: string }> {
  const rutas = rutasAlcance(lugar);
  const crudoActual = await leerJson(path.join(rutas.objetivos, `${id}.json`));
  if (!crudoActual || typeof crudoActual !== "object") return { ok: false, error: "Vínculo no encontrado." };
  const actual = crudoActual as Crudo;
  const estadosValidos: string[] = [
    "descubierto", "investigado", "prospecto", "borrador", "aprobado", "enviado",
    "respondido", "en-conversacion", "cola", "en-pausa", "no-interesa", "baja",
  ];
  if (!estadosValidos.includes(estado)) return { ok: false, error: `Estado desconocido: ${estado}.` };
  await writeFile(path.join(rutas.objetivos, `${id}.json`), JSON.stringify({ ...actual, estado }, null, 2), "utf-8");
  return { ok: true };
}

/** Añadir un recuerdo a un vínculo. */
export async function anadirRecuerdo(id: string, mensaje: string, autor: string, lugar: LugarAlcance = {}): Promise<{ ok: boolean; error?: string }> {
  const rutas = rutasAlcance(lugar);
  const rutaObjetivo = path.join(rutas.objetivos, `${id}.json`);
  const crudoActual = await leerJson(rutaObjetivo);
  if (!crudoActual || typeof crudoActual !== "object") return { ok: false, error: "Vínculo no encontrado." };

  const actual = crudoActual as Crudo;
  const recuerdos: any[] = Array.isArray(actual.recuerdos) ? actual.recuerdos : [];
  const nuevoRecuerdo = {
    mensaje,
    autor,
    fecha: new Date().toISOString(),
  };

  await writeFile(rutaObjetivo, JSON.stringify({ ...actual, recuerdos: [...recuerdos, nuevoRecuerdo] }, null, 2), "utf-8");
  return { ok: true };
}

export interface ResumenSeguimiento {
  total: number;
  por_estado: Record<string, number>;
}

async function leerDirectorioConFs(fs: DepsFs, ruta: string): Promise<string[]> {
  try {
    return await fs.readdir(ruta);
  } catch {
    return [];
  }
}

async function leerArchivoConFs(fs: DepsFs, ruta: string): Promise<string | null> {
  try {
    return await fs.readFile(ruta, "utf-8");
  } catch {
    return null;
  }
}

function parsearEstado(contenido: string | null): string {
  if (!contenido) return "ilegible";
  try {
    const obj = JSON.parse(contenido) as { estado?: unknown };
    if (typeof obj.estado === "string" && obj.estado.trim()) return obj.estado.trim();
    return "ilegible";
  } catch {
    return "ilegible";
  }
}

export async function resumenSeguimiento(deps: DepsFs, lugar: LugarAlcance = {}): Promise<ResumenSeguimiento> {
  const rutas = rutasAlcance(lugar);
  const archivos = await leerDirectorioConFs(deps, rutas.objetivos);

  const por_estado: Record<string, number> = {};
  let total = 0;

  for (const archivo of archivos) {
    if (!archivo.endsWith(".json")) continue;
    const rutaCompleta = path.join(rutas.objetivos, archivo);
    const contenido = await leerArchivoConFs(deps, rutaCompleta);
    const estado = parsearEstado(contenido);
    por_estado[estado] = (por_estado[estado] ?? 0) + 1;
    total++;
  }

  return { total, por_estado };
}

/** Obtener los NIVELES válidos. */
const NIVELES: ("alto" | "medio" | "bajo")[] = ["alto", "medio", "bajo"];

export { NIVELES };