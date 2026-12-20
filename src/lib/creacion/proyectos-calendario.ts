// Proyectos ↔ calendario (contrato §4.5). Funciones PURAS: sin red, sin disco, sin hooks.
// Convierten hitos y fechas de un proyecto en entradas de la capa «proyectos» del calendario
// (vía `agendar`), calculan qué agendar, actualizar o quitar, y los datos del widget «Proyecto».
import type { AgendarItem } from "@/lib/calendario/agendar";
import type { HitoProyecto, Proyecto } from "./proyectos-puro";

/** Aviso por defecto de cada entrada (editable por quien llama). */
export interface AvisoProyecto {
  leadMinutes: number;
  type: "recordatorio" | "alarma";
  label: string;
}

/** Por defecto: 1 día y 1 hora antes. */
export const AVISOS_POR_DEFECTO: readonly AvisoProyecto[] = [
  { leadMinutes: 1440, type: "recordatorio", label: "1 día antes" },
  { leadMinutes: 60, type: "recordatorio", label: "1 hora antes" },
];

export interface EntradaCalendarioProyecto {
  /** Clave estable: permite actualizar o quitar sin duplicar. */
  sourceRef: string;
  item: AgendarItem;
  avisos: AvisoProyecto[];
}

export type ProyectoParaCalendario = Pick<
  Proyecto,
  "id" | "nombre" | "visibilidad" | "hitos" | "archivado" | "ajustes"
>;

const FECHA_ISO = /^\d{4}-\d{2}-\d{2}/;

/** Clave de una entrada del proyecto en el calendario. */
export function refHito(proyectoId: string, hitoId: string): string {
  return `proyecto:${proyectoId}:hito:${hitoId}`;
}

/** Fecha YYYY-MM-DD válida o null. */
export function fechaDia(valor: string | undefined): string | null {
  if (!valor || !FECHA_ISO.test(valor)) return null;
  const dia = valor.slice(0, 10);
  const d = new Date(`${dia}T00:00:00Z`);
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== dia ? null : dia;
}

function entradaDeHito(
  p: ProyectoParaCalendario,
  h: HitoProyecto,
  avisos: readonly AvisoProyecto[],
): EntradaCalendarioProyecto | null {
  const date = fechaDia(h.fecha);
  if (!date || h.completado) return null;
  const sourceRef = refHito(p.id, h.id);
  return {
    sourceRef,
    avisos: avisos.map((a) => ({ ...a })),
    item: {
      title: `${p.nombre}: ${h.titulo}`,
      description: h.descripcion,
      date,
      visibility: p.visibilidad === "publica" ? "publico" : "privado",
      tags: ["proyecto"],
      sourceRef,
    },
  };
}

/** Entradas que el proyecto debe tener en el calendario. Archivado o con el calendario apagado: ninguna. */
export function planearCalendarioProyecto(
  p: ProyectoParaCalendario,
  avisos: readonly AvisoProyecto[] = AVISOS_POR_DEFECTO,
): EntradaCalendarioProyecto[] {
  if (p.archivado || p.ajustes?.calendario === false) return [];
  return (p.hitos ?? []).flatMap((h) => entradaDeHito(p, h, avisos) ?? []);
}

export interface CambiosCalendario {
  agendar: EntradaCalendarioProyecto[];
  actualizar: EntradaCalendarioProyecto[];
  /** sourceRef de lo que sobra y hay que quitar. */
  quitar: string[];
}

const mismaEntrada = (a: EntradaCalendarioProyecto, b: EntradaCalendarioProyecto): boolean =>
  JSON.stringify(a) === JSON.stringify(b);

/** Compara lo que hay en el calendario con lo que el proyecto pide ahora. */
export function diferenciarCalendario(
  existentes: readonly EntradaCalendarioProyecto[],
  deseadas: readonly EntradaCalendarioProyecto[],
): CambiosCalendario {
  const previas = new Map(existentes.map((e) => [e.sourceRef, e]));
  const vivas = new Set(deseadas.map((e) => e.sourceRef));
  return {
    agendar: deseadas.filter((e) => !previas.has(e.sourceRef)),
    actualizar: deseadas.filter((e) => {
      const previa = previas.get(e.sourceRef);
      return previa !== undefined && !mismaEntrada(previa, e);
    }),
    quitar: existentes.filter((e) => !vivas.has(e.sourceRef)).map((e) => e.sourceRef),
  };
}

export interface DatosWidgetProyecto {
  proyectoId: string;
  nombre: string;
  proximoHito: { id: string; titulo: string; fecha: string } | null;
  /** 0–100, redondeado. Sin hitos: 0. */
  avance: number;
  hitosPendientes: number;
}

/** Datos listos para el widget «Proyecto»: próximo hito (desde `hoy`, YYYY-MM-DD) y avance. */
export function datosWidgetProyecto(p: ProyectoParaCalendario, hoy: string): DatosWidgetProyecto {
  const hitos = p.hitos ?? [];
  const pendientes = hitos.filter((h) => !h.completado);
  const proximo = pendientes
    .map((h) => ({ h, dia: fechaDia(h.fecha) }))
    .filter((x): x is { h: HitoProyecto; dia: string } => x.dia !== null && x.dia >= hoy)
    .sort((a, b) => a.dia.localeCompare(b.dia))[0];
  return {
    proyectoId: p.id,
    nombre: p.nombre,
    proximoHito: proximo ? { id: proximo.h.id, titulo: proximo.h.titulo, fecha: proximo.dia } : null,
    avance: hitos.length ? Math.round(((hitos.length - pendientes.length) / hitos.length) * 100) : 0,
    hitosPendientes: pendientes.length,
  };
}

/** Un evento del proyecto (título, día, hora) → su evento del OS, con la misma clave estable. */
export function eventoDeProyecto(
  p: Pick<Proyecto, "id" | "nombre" | "visibilidad">,
  ev: { id: string; titulo: string; fecha: string; hora?: string; lugar?: string },
): EntradaCalendarioProyecto | null {
  const date = fechaDia(ev.fecha);
  if (!date) return null;
  const sourceRef = `proyecto:${p.id}:evento:${ev.id}`;
  return {
    sourceRef,
    avisos: AVISOS_POR_DEFECTO.map((a) => ({ ...a })),
    item: {
      title: `${p.nombre}: ${ev.titulo}`,
      date,
      time: ev.hora,
      location: ev.lugar,
      visibility: p.visibilidad === "publica" ? "publico" : "privado",
      tags: ["proyecto"],
      sourceRef,
    },
  };
}
