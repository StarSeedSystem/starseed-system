/**
 * «Rig automático» · qué se hace, dónde y qué deja pasar la puerta al taller 3D (UniRig).
 * Contrato: architecture/astraura-avatares-3d.md §4. Lo usan `components/avatares/rig-automatico.tsx` y la ruta
 * `/api/avatares/taller`; el envío al taller es el de `adaptadores/taller-cliente.ts`. Sin `node:*`: va al navegador.
 */
import type { PlanAvatar } from "./adn/canalizacion";
import { capacidadesDe } from "./adn/optimizacion";
import type { NeuronaTaller } from "./adaptadores/reparto-taller";
import { planDelTaller, type CapacidadesTaller3D } from "./adaptadores/taller-cliente";

const PESOS = "https://huggingface.co/api/models/VAST-AI/UniRig?blobs=true";

/** El plan de solo riggear: lo demás se salta para no cambiar la malla de la persona. */
export function planDeRig(caps: CapacidadesTaller3D): PlanAvatar {
  const plan = planDelTaller({ partida: "malla", esqueleto: "libre", region: null, comercial: false, permitirDePago: false }, caps);
  return { ...plan, pasos: plan.pasos.map((p) => (p.etapa === "remallar" ? { ...p, motor: null, saltada: true, motivo: "Se conserva tu malla.", descartes: [] } : p)) };
}

/** Qué otra neurona podría, en palabras (null = no se pudo leer el registro). */
export function otraNeurona(neuronas: readonly NeuronaTaller[] | null): string {
  if (!neuronas) return "No se pudo leer qué otros equipos tienes en la red.";
  const n = neuronas.filter((x) => x.viva && x.hierro && capacidadesDe(x.hierro).includes("cuda-8gb")).sort((a, b) => a.carga - b.carga)[0];
  return n ? `El equipo «${n.id}» de tu red sí tiene la tarjeta gráfica necesaria: abre StarSeed OS en él y usa allí este botón; el resultado llega a tu Biblioteca.`
    : "Ningún equipo encendido de tu red tiene una tarjeta gráfica NVIDIA de 8 GB o más. Cuando sumes uno con el taller 3D instalado, podrás usarlo.";
}

/** Gigas de los modelos según la ficha de Hugging Face; null si falta algún tamaño (no se inventa). */
export function gigasDe(ficha: unknown): number | null {
  const archivos = (ficha as { siblings?: { rfilename: string; size?: number }[] } | null)?.siblings ?? [];
  const modelos = archivos.filter((f) => f.rfilename.endsWith("model.ckpt"));
  if (!modelos.length || modelos.some((f) => !f.size)) return null;
  return modelos.reduce((s, f) => s + (f.size ?? 0), 0) / 1e9;
}

/** Pregunta a Hugging Face cuánto ocupan los modelos (solo la ficha: no descarga nada). */
export async function gigasDeLosModelos(): Promise<number | null> {
  try { return gigasDe(await (await fetch(PESOS)).json()); } catch { return null; }
}

/**
 * El nombre con el que se envía un modelo de la Biblioteca, con su extensión de verdad: la que dicen sus primeros
 * bytes y, si no, la del título o la de su dirección. null si no es GLB, OBJ ni FBX o no se sabe (no se inventa).
 */
export function nombreDeModelo(titulo: string, direccion: string, cabecera: Uint8Array): string | null {
  const firma = String.fromCharCode(...cabecera.subarray(0, 18)), deTexto = (s: string) => /\.(glb|obj|fbx)$/i.exec(s)?.[1].toLowerCase();
  const ext = firma.startsWith("glTF") ? "glb" : firma === "Kaydara FBX Binary" ? "fbx" : deTexto(titulo) ?? deTexto(direccion.split(/[?#]/)[0]);
  if (!ext) return null;
  return deTexto(titulo) === ext ? titulo : `${titulo}.${ext}`;
}

// ── Puerta `/api/avatares/taller`: reglas puras ──

/** El mismo tope de cuerpo que pone el taller: 64 MB de modelo en base64 más el plan. */
export const MAX_CUERPO = Math.ceil((64 * 1024 * 1024 * 4) / 3) + 65536;

/** Por qué no se acepta un encargo por sus cabeceras, o null. Exigir JSON obliga al navegador a pedir permiso (CORS)
 *  si lo intenta otra web: así no puede encargar trabajos. */
export function vetoDelEncargo(tipo: string | null, largo: string | null): { motivo: string; status: number } | null {
  if (!(tipo ?? "").startsWith("application/json")) return { motivo: "El cuerpo tiene que ser JSON.", status: 415 };
  return Number(largo ?? 0) > MAX_CUERPO ? { motivo: "El modelo pasa de 64 MB.", status: 413 } : null;
}

/** Lee un cuerpo como texto y se para al pasar de `tope` bytes (null): el tamaño declarado puede faltar o mentir. */
export async function leerConTope(cuerpo: ReadableStream<Uint8Array> | null, tope: number): Promise<string | null> {
  if (!cuerpo) return "";
  const lector = cuerpo.getReader(), aTexto = new TextDecoder();
  let texto = "", leidos = 0;
  for (let t = await lector.read(); !t.done; t = await lector.read()) {
    leidos += t.value.byteLength;
    if (leidos > tope) { await lector.cancel().catch(() => undefined); return null; }
    texto += aTexto.decode(t.value, { stream: true });
  }
  return texto + aTexto.decode();
}

/** La ruta del taller que se puede pedir, o null. Solo las cuatro que usa `taller-cliente.ts`. */
export function rutaDelTaller(metodo: "GET" | "POST", partes: readonly string[]): string | null {
  const ruta = partes.join("/");
  if (metodo === "POST") return ruta === "trabajos" ? ruta : null;
  return /^(capacidades|trabajos\/[0-9a-f]{32}(\/resultado)?)$/.test(ruta) ? ruta : null;
}

/** El token del archivo de entorno del taller; null si falta o es corto (el taller exige 32 caracteres). */
export function tokenDelTaller(entorno: string): string | null {
  const valor = /^\s*TALLER3D_TOKEN\s*=\s*(.+)$/m.exec(entorno)?.[1].trim().replace(/^['"]|['"]$/g, "");
  return valor && valor.length >= 32 ? valor : null;
}

/** Los motivos del taller pueden nombrar carpetas: la de la persona se queda en «~». */
export const sinCarpeta = (texto: string, casa: string): string => (casa ? texto.split(casa).join("~") : texto);

/** Por qué la puerta de Genesis no deja usar el taller desde aquí, en palabras. */
export function motivoDelVeto(estado: number): string {
  if (estado === 401) return "Inicia sesión para usar el taller 3D de este equipo.";
  if (estado === 403) return "Tu cuenta no tiene permiso para usar el taller 3D de este equipo.";
  if (estado === 404) return "Desde aquí no se llega a ningún taller 3D: funciona al abrir StarSeed OS en tu propio equipo o servidor.";
  return "Ahora no se pudo comprobar tu permiso para usar el taller 3D. Inténtalo en un momento.";
}
