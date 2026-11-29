/**
 * Cerebro portátil — un cerebro entero o una parte viaja en un almacén
 * extraíble, cifrado en la neurona del dueño (AES-GCM). Módulo puro: sin red
 * ni disco; el I/O lo pone la neurona. Sin llave se abre en solo lectura.
 */
import { hashRapido } from "./bloques";
import { cifrarDatos, descifrarDatos, type ClaveCifrado } from "./fragmentos";
import { nombreVariacion } from "./sincronia";
export const VERSION_PORTATIL = 1 as const;
export type ModalidadPortatil = "cerebro-completo" | "parte";
export type ModoAcceso = "desbloqueado" | "solo_lectura";
export interface ArchivoCerebro { ruta: string; contenido: Uint8Array; hash: string; tipo?: string }
export interface PartePortatil { ruta: string }
export interface EntradaPortatil {
  ruta: string; hash: string; bytes: number; tipo?: string;
  cifrado: Uint8Array; iv: Uint8Array; authTag: Uint8Array;
}
export interface ManifiestoPortatil {
  versionFormato: number; cerebroId: string; dueño: string;
  modalidad: ModalidadPortatil; partes: PartePortatil[];
  archivos: Array<Omit<EntradaPortatil, "cifrado" | "iv" | "authTag">>;
  cifrado: true; algoritmo: "AES-GCM-256"; fechaCreacion: string;
}
export interface CerebroPortatil { manifiesto: ManifiestoPortatil; entradas: EntradaPortatil[] }
export interface ConflictoImportacion { ruta: string; guardadaComo: string; hashLocal: string; hashEntrante: string }
export interface ResultadoImportacion {
  modo: ModoAcceso; motivo?: string; archivos: ArchivoCerebro[];
  manifiesto: ManifiestoPortatil; conflictos: ConflictoImportacion[];
  puedeEscribir: boolean;
}
export interface OpcionesExportacion {
  cerebroId: string; dueño: string; modalidad: ModalidadPortatil;
  archivos: ArchivoCerebro[]; clave: ClaveCifrado; partes?: PartePortatil[]; fecha?: string;
}
export interface OpcionesImportacion {
  bundle: CerebroPortatil; cuentaId: string; clave?: ClaveCifrado;
  destino?: ArchivoCerebro[]; origen?: string;
}
const RUTA_DE_SISTEMA = /^(\/|[A-Za-z]:|~)/;
/** Una ruta portable es relativa, sin `..` y con separador `/`. */
export function rutaSegura(ruta: string): boolean {
  const r = ruta.trim().replace(/\\/g, "/");
  if (r === "" || RUTA_DE_SISTEMA.test(r)) return false;
  return !r.split("/").some((tramo) => tramo === "..");
}
/** Archivos que caen dentro de las carpetas elegidas para una «parte». */
export function archivosDePartes(archivos: ArchivoCerebro[], partes: PartePortatil[]): ArchivoCerebro[] {
  const prefijos = partes.map((p) => p.ruta.replace(/\/?$/, "/"));
  return archivos.filter((a) => prefijos.some((p) => a.ruta === p.slice(0, -1) || a.ruta.startsWith(p)));
}
/** Solo el dueño del cerebro puede escribir en él; el resto, como mucho, leer. */
export function esDueño(manifiesto: ManifiestoPortatil, cuentaId: string): boolean {
  return cuentaId.trim() !== "" && manifiesto.dueño === cuentaId.trim();
}
/** Exporta un cerebro completo o una parte, cifrando cada archivo en la neurona del dueño. */
export async function exportarCerebroPortatil(params: OpcionesExportacion): Promise<CerebroPortatil> {
  const { cerebroId, dueño, modalidad, clave } = params;
  if (cerebroId.trim() === "" || dueño.trim() === "") throw new Error("Cerebro y dueño son obligatorios");
  const partes = params.partes ?? [];
  if (modalidad === "parte" && partes.length === 0) throw new Error("Una parte necesita al menos una carpeta");
  const seleccion = modalidad === "parte" ? archivosDePartes(params.archivos, partes) : params.archivos;
  if (seleccion.length === 0) throw new Error("No hay archivos que exportar");
  const vistos = new Set<string>();
  const entradas: EntradaPortatil[] = [];
  for (const archivo of seleccion) {
    if (!rutaSegura(archivo.ruta)) throw new Error(`Ruta no portable: ${archivo.ruta}`);
    if (vistos.has(archivo.ruta)) throw new Error(`Ruta repetida: ${archivo.ruta}`);
    vistos.add(archivo.ruta);
    const { cifrado, iv, authTag } = await cifrarDatos(archivo.contenido, clave);
    entradas.push({ ruta: archivo.ruta, hash: archivo.hash || hashRapido(archivo.contenido), bytes: archivo.contenido.length, tipo: archivo.tipo, cifrado, iv, authTag });
  }
  return {
    manifiesto: {
      versionFormato: VERSION_PORTATIL, cerebroId, dueño, modalidad, partes,
      archivos: entradas.map(({ ruta, hash, bytes, tipo }) => ({ ruta, hash, bytes, tipo })),
      cifrado: true, algoritmo: "AES-GCM-256", fechaCreacion: params.fecha ?? new Date().toISOString(),
    },
    entradas,
  };
}
/** Nunca pisa: mismo contenido se salta; distinto se guarda como variación. */
export function fusionarSinPisar(destino: ArchivoCerebro[], entrantes: ArchivoCerebro[], origen: string): { archivos: ArchivoCerebro[]; conflictos: ConflictoImportacion[] } {
  const archivos = [...destino];
  const conflictos: ConflictoImportacion[] = [];
  const rutas = new Set(archivos.map((a) => a.ruta));
  for (const entra of entrantes) {
    const actual = archivos.find((a) => a.ruta === entra.ruta);
    if (!actual) { archivos.push(entra); rutas.add(entra.ruta); continue; }
    if (actual.hash === entra.hash) continue;
    let variacion = nombreVariacion(entra.ruta, origen, entra.hash);
    for (let n = 1; rutas.has(variacion); n++) variacion = nombreVariacion(`${entra.ruta}#${n}`, origen, entra.hash);
    archivos.push({ ...entra, ruta: variacion });
    rutas.add(variacion);
    conflictos.push({ ruta: entra.ruta, guardadaComo: variacion, hashLocal: actual.hash, hashEntrante: entra.hash });
  }
  return { archivos, conflictos };
}
/** Abre el bundle en otra neurona: desbloquea solo con llave; sin ella, solo lectura. */
export async function importarCerebroPortatil(params: OpcionesImportacion): Promise<ResultadoImportacion> {
  const { bundle, cuentaId, clave } = params;
  const vacio: ResultadoImportacion = { modo: "solo_lectura", motivo: "Sin llave del dueño: se abre en solo lectura", archivos: [], manifiesto: bundle.manifiesto, conflictos: [], puedeEscribir: false };
  if (!clave) return vacio;
  const archivos: ArchivoCerebro[] = [];
  try {
    for (const e of bundle.entradas) {
      const contenido = await descifrarDatos(e.cifrado, clave, e.iv, e.authTag);
      archivos.push({ ruta: e.ruta, contenido, hash: e.hash || hashRapido(contenido), tipo: e.tipo });
    }
  } catch {
    return { ...vacio, motivo: "La llave no abre este cerebro: se abre en solo lectura" };
  }
  const fusion = fusionarSinPisar(params.destino ?? [], archivos, params.origen ?? "portátil");
  return { modo: "desbloqueado", archivos: fusion.archivos, manifiesto: bundle.manifiesto, conflictos: fusion.conflictos, puedeEscribir: esDueño(bundle.manifiesto, cuentaId) };
}
/** Nada se borra sin que el dueño escriba la ruta exacta en esa neurona. */
export function borrarConConfirmacion(archivos: ArchivoCerebro[], ruta: string, confirmacion: string): ArchivoCerebro[] {
  if (confirmacion.trim() !== ruta) throw new Error(`Falta la confirmación local con la ruta exacta «${ruta}»; no se borra nada`);
  return archivos.filter((a) => a.ruta !== ruta);
}
