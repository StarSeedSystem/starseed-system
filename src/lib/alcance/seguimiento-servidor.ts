// Seguimiento de vínculos para el canal Contactos y difusión (CON1206E · CON1206F).
// SOLO SERVIDOR: usa rutas privadas fuera de starseed_memory_root.
// ─────────────────────────────────────────────────────────────────────────────
// Lee y escribe `~/.starseed/alcance_seguimiento/` (listas.json, vinculos.json).
// El almacén es privado: 700 para carpetas, 600 para archivos.
// NUNCA devuelve credenciales ni rutas del disco.
// Contrato: architecture/canal-contactos-difusion-1206.md §1-5
import { existsSync, mkdir, readFile, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

const ESTADOS_VINCULO = [
  "descubierto",
  "investigado",
  "prospecto",
  "borrador",
  "aprobado",
  "enviado",
  "respondio",
  "en conversacion",
  "colabora",
  "en pausa",
  "no interesa",
  "baja",
] as const;

export type EstadoVinculo = (typeof ESTADOS_VINCULO)[number];

export interface NotaActiva {
  texto: string;
  autor: string;
  proximo_paso: string;
  fecha: string;
}

export interface Recuerdo {
  mensajes_enviados: Array<{ texto: string; canal: string; fecha: string }>;
  mensajes_recibidos: Array<{ texto: string; canal: string; fecha: string }>;
  resonancia: Array<{ tema: string; cita: string; fecha: string }>;
  temas_evitar: Array<{ tema: string; motivo: string; fecha: string }>;
}

export interface Vinculo {
  id: string;
  lista: string;
  nombre: string;
  enlace: string;
  estado: string;
  fecha_creacion: string;
  notas_activas?: NotaActiva[];
  recuerdo?: Recuerdo;
  historial?: Array<{ estado: string; fecha: string; quien: string; motivo: string }>;
}

export interface Lista {
  id: string;
  nombre: string;
  creada: string;
  actualizada: string;
}

export interface BorradorAlcance {
  id: string;
  titulo: string;
  cuerpo: string;
  estado_propuesta: string;
  aprobada: boolean;
  huella_aprobada: string;
  medio: string;
  destinatario: string;
}

function esObj(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function leerJson(ruta: string): Promise<unknown> {
  return readFile(ruta, "utf-8").then((t) => JSON.parse(t), () => null);
}

function normalizarEstado(v: unknown): EstadoVinculo | null {
  if (typeof v !== "string") return null;
  const limpio = v.toLowerCase().trim();
  return ESTADOS_VINCULO.includes(limpio as EstadoVinculo)
    ? (limpio as EstadoVinculo)
    : null;
}

export function rutaAlmacenSeguimiento(casa = os.homedir()): string {
  const raiz = path.join(casa, ".starseed");
  return path.join(raiz, "alcance_seguimiento");
}

export async function listarListas(casa?: string): Promise<Lista[]> {
  const rutaListas = path.join(rutaAlmacenSeguimiento(casa), "listas.json");
  const datos = (await leerJson(rutaListas)) as unknown;
  if (!esObj(datos)) return [];
  const listas: Lista[] = [];
  for (const [id, item] of Object.entries(datos)) {
    if (!esObj(item) || typeof item.nombre !== "string") continue;
    listas.push({
      id,
      nombre: String(item.nombre).slice(0, 120),
      creada: typeof item.creada === "string" ? item.creada : "",
      actualizada: typeof item.actualizada === "string" ? item.actualizada : "",
    });
  }
  return listas.sort((a, b) => a.nombre.localeCompare(b.nombre));
}

export async function listarVinculos(
  lista?: string,
  casa?: string,
): Promise<Vinculo[]> {
  const rutaVinculos = path.join(rutaAlmacenSeguimiento(casa), "vinculos.json");
  if (!existsSync(rutaVinculos)) return [];
  const datos = (await leerJson(rutaVinculos)) as unknown;
  if (!esObj(datos)) return [];
  const resultado: Vinculo[] = [];
  for (const [claveLista, listaVinculos] of Object.entries(datos)) {
    if (!esObj(listaVinculos)) continue;
    for (const [idVinculo, vinculo] of Object.entries(listaVinculos)) {
      if (!esObj(vinculo) || typeof vinculo.id !== "string") continue;
      const estado = normalizarEstado(vinculo.estado);
      if (!estado) continue;
      if (lista && vinculo.lista !== lista) continue;
      const v: Vinculo = {
        id: vinculo.id,
        lista: String(vinculo.lista).slice(0, 60),
        nombre: String(vinculo.nombre || vinculo.id).slice(0, 200),
        enlace: String(vinculo.enlace || "").slice(0, 500),
        estado,
        fecha_creacion: String(vinculo.fecha_creacion || "").slice(0, 50),
        notas_activas: Array.isArray(vinculo.notas_activas)
          ? vinculo.notas_activas
              .filter((n): n is NotaActiva => esObj(n) && typeof n.texto === "string")
              .map((n) => ({
                texto: String(n.texto).slice(0, 2000),
                autor: String(n.autor || "").slice(0, 100),
                proximo_paso: String(n.proximo_paso || "").slice(0, 500),
                fecha: String(n.fecha || "").slice(0, 50),
              }))
          : [],
      };
      resultado.push(v);
    }
  }
  return resultado.sort((a, b) => a.nombre.localeCompare(b.nombre));
}

export async function obtenerVinculo(
  id: string,
  lista: string,
  casa?: string,
): Promise<Vinculo | null> {
  const rutaVinculos = path.join(rutaAlmacenSeguimiento(casa), "vinculos.json");
  if (!existsSync(rutaVinculos)) return null;
  const datos = (await leerJson(rutaVinculos)) as unknown;
  if (!esObj(datos)) return null;
  const claveLista = lista.toLowerCase().replace(/\s+/g, "_");
  const listaVinculos = datos[claveLista];
  if (!esObj(listaVinculos) || !esObj(listaVinculos[id])) return null;
  const v = listaVinculos[id];
  const estado = normalizarEstado(v.estado);
  if (!estado) return null;
  return {
    id: String(v.id),
    lista: String(v.lista || lista).slice(0, 60),
    nombre: String(v.nombre || v.id).slice(0, 200),
    enlace: String(v.enlace || "").slice(0, 500),
    estado,
    fecha_creacion: String(v.fecha_creacion || "").slice(0, 50),
    notas_activas: Array.isArray(v.notas_activas)
      ? v.notas_activas
          .filter((n): n is NotaActiva => esObj(n) && typeof n.texto === "string")
          .map((n) => ({
            texto: String(n.texto).slice(0, 2000),
            autor: String(n.autor || "").slice(0, 100),
            proximo_paso: String(n.proximo_paso || "").slice(0, 500),
            fecha: String(n.fecha || "").slice(0, 50),
          }))
      : [],
  };
}

async function leerBorradores(casa?: string): Promise<BorradorAlcance[]> {
  const rutaPropuestas = path.join(
    rutaAlmacenSeguimiento(casa),
    "borradores_propuestas.json",
  );
  if (!existsSync(rutaPropuestas)) return [];
  const datos = (await leerJson(rutaPropuestas)) as unknown;
  if (!Array.isArray(datos)) return [];
  return datos
    .filter((b): b is BorradorAlcance => esObj(b) && typeof b.id === "string")
    .map((b) => ({
      id: String(b.id).slice(0, 120),
      titulo: String(b.titulo || "").slice(0, 300),
      cuerpo: String(b.cuerpo || "").slice(0, 8000),
      estado_propuesta: String(b.estado_propuesta || "borrador").slice(0, 40),
      aprobada: b.aprobada === true,
      huella_aprobada: String(b.huella_aprobada || "").slice(0, 64),
      medio: String(b.medio || "correo-usuario").slice(0, 40),
      destinatario: String(b.destinatario || "").slice(0, 200),
    }));
}

export async function estadoSeguimientoContactos(
  filtroEstado: string | null = null,
  casa?: string,
): Promise<{
  generadoEn: string;
  canal: "contactos";
  nombre: string;
  tono: "amber";
  listas: Array<{ id: string; nombre: string; vinculos: Vinculo[] }>;
  vinculos_total: number;
  borradores: BorradorAlcance[];
  filtro_estado: string | null;
}> {
  const listas = await listarListas(casa);
  const vinculosPorEstado: Record<string, Vinculo[]> = {};

  for (const lista of listas) {
    const vinculos = await listarVinculos(lista.id, casa);
    for (const v of vinculos) {
      if (filtroEstado && v.estado !== filtroEstado) continue;
      if (!vinculosPorEstado[v.estado]) vinculosPorEstado[v.estado] = [];
      vinculosPorEstado[v.estado].push(v);
    }
  }

  const borradores = await leerBorradores(casa);

  let total = 0;
  for (const vs of Object.values(vinculosPorEstado)) {
    total += vs.length;
  }

  return {
    generadoEn: new Date().toISOString(),
    canal: "contactos",
    nombre: "Contactos y difusión",
    tono: "amber",
    listas: listas.map((l) => ({
      id: l.id,
      nombre: l.nombre,
      vinculos:
        filtroEstado
          ? vinculosPorEstado[filtroEstado]?.filter((v) => v.lista === l.id) ?? []
          : vinculosPorEstado[l.id] ?? [],
    })),
    vinculos_total: total,
    borradores,
    filtro_estado: filtroEstado,
  };
}

export async function borrarVinculo(
  id: string,
  casa?: string,
): Promise<{ ok: boolean; error?: string }> {
  const rutaVinculos = path.join(rutaAlmacenSeguimiento(casa), "vinculos.json");
  const datos = (await leerJson(rutaVinculos)) as unknown;
  if (!esObj(datos)) return { ok: false, error: "No existe el almacén" };

  for (const [claveLista, listaVinculos] of Object.entries(datos)) {
    if (!esObj(listaVinculos)) continue;
    if (esObj(listaVinculos[id])) {
      delete (listaVinculos as Record<string, Vinculo>)[id];
    }
  }

  await writeFile(rutaVinculos, JSON.stringify(datos, null, 2), "utf-8");
  return { ok: true };
}