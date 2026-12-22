/**
 * Herramientas de diagnóstico para el panel «Revisar control directo».
 * Lógica pura sin React: tabla de elementos, orden en ensayo, inspección bajo un punto.
 * Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar):
 * `Connect.swift` (connect, act, ax, locate/read/hit, elements), `Probe.swift`.
 */

import { crearControlDirecto } from "./crear-control";
import { leerTablaDom, lineasTabla, type TablaDom, type OpcionesTablaDom } from "./tabla-elementos";
import { informeDiagnostico, type DatosInforme } from "./informe";
import { revisarCapas, type CapaDiagnostico, type ResultadoDiagnostico } from "./diagnostico";
import { arreglosPara, type ArregloDiagnostico } from "./diagnostico-arreglos";
import { estadoPreparacion, type EstadoPreparacion } from "./preparacion";

export interface CapasYLatencias {
  revision: Record<string, ResultadoDiagnostico>;
  arreglos: ArregloDiagnostico[];
}

export interface PermisosDiagnostico {
  estado: EstadoPreparacion;
  arreglos: ArregloDiagnostico[];
}

export interface InformeCopiado {
  texto: string;
  ok: boolean;
}

export interface TablaElementosResultado {
  lineas: string[];
  recortada: boolean;
  total: number;
}

export interface OrdenEnsayoResultado {
  orden: string;
  veredicto: "ok" | "error" | "bad_command";
  motivo?: string;
  lineasPlan?: string[];
}

export interface InspectPuntoResultado {
  elemento: {
    rol: string;
    nombre: string;
    marco: [number, number, number, number];
    habilitado: boolean;
    textos: Record<string, string>;
  } | null;
  seguro: boolean;
}

const CAPAS_POR_DEFECTO: CapaDiagnostico[] = [
  { nombre: "BitNet", url: "http://localhost:8790", objetivoMs: 100 },
  { nombre: "Needle", url: "http://localhost:11435", objetivoMs: 100 },
  { nombre: "Laya", url: "http://localhost:4470", objetivoMs: 100 },
  { nombre: "Bonsai", url: "http://localhost:8791", objetivoMs: 100 },
  { nombre: "Jev", url: "http://localhost:8792", objetivoMs: 100 },
];

function relojMock(): number {
  return typeof performance !== "undefined" ? performance.now() : Date.now();
}

function transporteMock() {
  return {
    async ping(url: string): Promise<boolean> {
      try {
        const ctrl = new AbortController();
        const id = setTimeout(() => ctrl.abort(), 500);
        const resp = await fetch(url, { method: "HEAD", signal: ctrl.signal, mode: "no-cors" });
        clearTimeout(id);
        return resp.ok || resp.type === "opaque";
      } catch {
        return false;
      }
    },
  };
}

export async function obtenerCapasYLatencias(
  capas?: CapaDiagnostico[]
): Promise<CapasYLatencias> {
  const revision = await revisarCapas(capas ?? CAPAS_POR_DEFECTO, {
    transporte: transporteMock(),
    reloj: relojMock,
  });
  const arreglos = arreglosPara(revision);
  return { revision, arreglos };
}

export function obtenerPermisosDiagnostico(puertosNativo: any | null | undefined): PermisosDiagnostico {
  const estado = estadoPreparacion(puertosNativo);
  const arreglos: ArregloDiagnostico[] = [];
  if (estado.permisos.accesibilidad === "no") {
    arreglos.push({
      idPaquete: "accesibilidad-macos",
      accion: "Activa Accesibilidad en Ajustes del Sistema → Privacidad y seguridad → Accesibilidad",
      bloqueaControlDirecto: true,
    });
  }
  if (estado.permisos.grabacion === "no") {
    arreglos.push({
      idPaquete: "grabacion-pantalla-macos",
      accion: "Activa Grabación de pantalla en Ajustes del Sistema → Privacidad y seguridad → Grabación de pantalla",
      bloqueaControlDirecto: true,
    });
  }
  if (estado.permisos.microfono === "no") {
    arreglos.push({
      idPaquete: "microfono-macos",
      accion: "Activa Micrófono en Ajustes del Sistema → Privacidad y seguridad → Micrófono",
      bloqueaControlDirecto: false,
    });
  }
  return { estado, arreglos };
}

export function generarInformeDiagnostico(datos: {
  version?: string;
  plataforma?: string;
  capas?: Array<{ nombre: string; latenciaMs?: number; pasa?: boolean }>;
  permisos?: EstadoPreparacion["permisos"];
  ajustes?: { modo?: string; soloLocal?: boolean };
}): InformeCopiado {
  const datosInforme: DatosInforme = {
    version: datos.version,
    plataforma: datos.plataforma,
    capas: datos.capas?.map((c) => ({ nombre: c.nombre, latenciaMs: c.latenciaMs })),
    permisos: datos.permisos
      ? Object.entries(datos.permisos).map(([tipo, concedido]) => ({
          tipo,
          concedido: concedido === "si",
        }))
      : undefined,
    ajustes: datos.ajustes,
  };
  const texto = informeDiagnostico(datosInforme);
  return { texto, ok: true };
}

export function verTablaElementos(opciones?: OpcionesTablaDom): TablaElementosResultado {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return { lineas: [], recortada: false, total: 0 };
  }
  const tabla: TablaDom = leerTablaDom(opciones);
  const cuadro = { ancho: tabla.cuadro.ancho, alto: tabla.cuadro.alto };
  const lineas = lineasTabla(tabla.entradas.map((e) => e.info), cuadro, "pixels", opciones?.limite);
  return { lineas, recortada: tabla.recortada, total: tabla.entradas.length };
}

export async function probarOrdenEnEnsayo(orden: string): Promise<OrdenEnsayoResultado> {
  if (!orden.trim()) {
    return { orden: "", veredicto: "error", motivo: "Orden vacía" };
  }
  const control = crearControlDirecto({ modo: "ensayo" });
  try {
    const resultado = await control.ejecutar(orden);
    const lineasPlan = resultado.plan?.map((l) => l.texto) ?? [];
    const veredicto = resultado.final === "done" ? "ok" : resultado.final === "error" ? "error" : "bad_command";
    return {
      orden,
      veredicto,
      motivo: resultado.motivo,
      lineasPlan,
    };
  } catch (error) {
    return {
      orden,
      veredicto: "error",
      motivo: error instanceof Error ? error.message : "Error desconocido",
    };
  }
}

export function leerBajoPunto(x: number, y: number): InspectPuntoResultado {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return { elemento: null, seguro: false };
  }
  const el = document.elementFromPoint(x, y);
  if (!el) {
    return { elemento: null, seguro: false };
  }
  const fromTabla = leerTablaDom({ raiz: document });
  const entrada = fromTabla.entradas.find((e) => e.ref === el);
  if (entrada) {
    return {
      elemento: {
        rol: entrada.info.role,
        nombre: entrada.info.title ?? entrada.info.label ?? entrada.info.placeholder ?? "",
        marco: [entrada.info.x, entrada.info.y, entrada.info.w, entrada.info.h],
        habilitado: entrada.info.enabled !== false,
        textos: {
          title: entrada.info.title ?? "",
          label: entrada.info.label ?? "",
          placeholder: entrada.info.placeholder ?? "",
          help: entrada.info.help ?? "",
          id: entrada.info.id ?? "",
          value: entrada.info.value ?? "",
        },
      },
      seguro: entrada.info.value !== undefined && typeof entrada.info.value === "string" && entrada.info.value.length > 0,
    };
  }
  const r = el.getBoundingClientRect();
  const role = (el.getAttribute("role") || "").toLowerCase();
  return {
    elemento: {
      rol: role || el.tagName.toLowerCase(),
      nombre: el.getAttribute("aria-label") || el.textContent?.slice(0, 120) || "",
      marco: [r.left, r.top, r.width, r.height],
      habilitado: !(el as HTMLButtonElement).disabled,
      textos: {},
    },
    seguro: false,
  };
}
