// src/lib/creacion/ventanas.ts
// Lógica pura para abrir herramientas de creación como ventanas de escritorio.
// Sin red, sin disco, sin node:*.

import type { DesktopWindow, DesktopWindowContentRef } from "@/components/desktop/desktop-store";

export const EVENTO_CREACION_ABRIR = "starseed:creacion:abrir";

export interface DatosAbrirHerramienta {
  readonly id: string;
  readonly ventana: boolean;
  readonly datos?: Record<string, unknown>;
}

export interface VentanaCreacion extends DesktopWindow {
  contentRef: DesktopWindowContentRef & { type: "creacion" };
}

export function abrirHerramientaCreacion(
  id: string,
  opciones: { ventana: boolean; datos?: Record<string, unknown> } = { ventana: false }
): CustomEvent<DatosAbrirHerramienta> {
  const detail: DatosAbrirHerramienta = {
    id,
    ventana: opciones.ventana ?? false,
  };
  if (opciones.datos !== undefined) {
    detail.datos = opciones.datos;
  }
  return new CustomEvent(EVENTO_CREACION_ABRIR, { detail });
}

export function tipoEventoCreacion(): string {
  return EVENTO_CREACION_ABRIR;
}

export function esEventoCreacion(evento: Event): evento is CustomEvent<DatosAbrirHerramienta> {
  if (evento.type !== EVENTO_CREACION_ABRIR) return false;
  const customEvent = evento as CustomEvent<unknown>;
  const detail = customEvent.detail;
  return (
    detail !== null &&
    typeof detail === "object" &&
    "id" in detail &&
    typeof (detail as Record<string, unknown>).id === "string" &&
    "ventana" in detail &&
    typeof (detail as Record<string, unknown>).ventana === "boolean"
  );
}

export function extraerDatosEvento(evento: Event): DatosAbrirHerramienta | null {
  if (!esEventoCreacion(evento)) return null;
  return evento.detail;
}

export function crearVentanaCreacion(
  herramientaId: string,
  rect?: { x: number; y: number; w: number; h: number }
): VentanaCreacion {
  const DESKTOP_TOP_INSET = 50;
  const id = `creacion-${herramientaId}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  return {
    id,
    contentRef: {
      type: "creacion",
      ref: herramientaId,
    },
    x: rect?.x ?? 64,
    y: rect?.y ?? DESKTOP_TOP_INSET + 20,
    w: rect?.w ?? 760,
    h: rect?.h ?? 520,
    z: 1,
    minimized: false,
    maximized: false,
  };
}