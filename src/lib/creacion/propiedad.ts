// src/lib/creacion/propiedad.ts
// Módulo puro de comprobación de propiedad para el Centro de Creación.
// Determina si un elemento puede editarse ("Editar") o crear versión alternativa ("Crear versión alternativa").
// Sin red, sin disco, sin node:*.

import { ClaveElemento, claveDesdeElemento } from "@/lib/variaciones/clave-elemento";

export interface ClavePropiedad {
  readonly entidad: string;
  readonly id: string;
  readonly dueno: string | null;
}

export type AccionPropiedad = "editar" | "version-alternativa-privada" | "version-alternativa-publica";

/** Extrae la clave de propiedad de un elemento DOM. */
export function extraerClavePropiedad(el: Element | null): ClavePropiedad | null {
  if (!el) return null;

  // Pass 1: atributos explícitos de propiedad (prioridad máxima)
  const entidad = el.getAttribute("data-ss-entidad");
  const id = el.getAttribute("data-ss-id");
  const dueno = el.getAttribute("data-ss-dueno");

  if (entidad && id) {
    return { entidad, id, dueno };
  }

  // Pass 2: buscar en ancestros
  let current: Element | null = el.parentElement;
  while (current) {
    const e = current.getAttribute("data-ss-entidad");
    const i = current.getAttribute("data-ss-id");
    const d = current.getAttribute("data-ss-dueno");
    if (e && i) {
      return { entidad: e, id: i, dueno: d };
    }
    current = current.parentElement;
  }

  // Pass 3: fallback a clave-elemento (variaciones)
  const claveVar = claveDesdeElemento(el);
  if (claveVar) {
    const [entidad, resto] = claveVar.split(":");
    const [id] = resto.split("#");
    return { entidad: entidad ?? "", id: id ?? "", dueno: null };
  }

  return null;
}

/** Comprueba si el usuario actual es propietario del elemento. */
export function esPropietario(
  clave: ClavePropiedad,
  cuentaActual: string,
  perfilActual: string
): boolean {
  if (!clave.dueno) return false;
  return clave.dueno === cuentaActual || clave.dueno === perfilActual;
}

/** Decide la acción disponible: "editar" si es tuyo, "version-alternativa-*" si no. */
export function puedeEditar(
  clave: ClavePropiedad,
  cuentaActual: string,
  perfilActual: string
): AccionPropiedad {
  if (esPropietario(clave, cuentaActual, perfilActual)) {
    return "editar";
  }
  // Si no es propietario, se ofrece crear versión alternativa privada por defecto
  return "version-alternativa-privada";
}
