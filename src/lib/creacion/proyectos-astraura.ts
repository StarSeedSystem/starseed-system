// src/lib/creacion/proyectos-astraura.ts
// Herramientas del Centro de Creación para Astraura y la Protomolécula (contrato §4.5).
// Misma forma que astraura-herramientas.ts: declara firmas y traduce llamadas a órdenes.
// Puro: sin red, sin disco, sin node:*. Respetar permisos de `proyectos.ts` y niveles de `ordenes.ts`.

import type { Nivel } from "@/lib/control-remoto/niveles";
import { nivelExigido } from "./ordenes";
import { tipoProyecto, tienePermiso } from "./proyectos";
import { crearProyectoPuro, actualizarProyectoPuro, type Proyecto, type ProyectoInput } from "./proyectos-puro";

export interface ParametroHerramienta {
  readonly type: "string" | "boolean" | "object";
  readonly description: string;
  readonly enum?: readonly string[];
}

export interface DefinicionHerramientaAstraura {
  readonly nombre: string;
  readonly descripcion: string;
  readonly parametros: {
    readonly type: "object";
    readonly properties: Readonly<Record<string, ParametroHerramienta>>;
    readonly required: readonly string[];
  };
  readonly nivel: Nivel;
}

export type Accion =
  | { readonly tipo: "crear"; readonly input: ProyectoInput }
  | { readonly tipo: "resumen" }
  | { readonly tipo: "agregar-area"; readonly area: { id: string; nombre: string; tipo: string } }
  | { readonly tipo: "agregar-tarea"; readonly hito: { id: string; titulo: string; descripcion?: string; fecha: string; completado: boolean } }
  | { readonly tipo: "agregar-hito"; readonly hito: { id: string; titulo: string; descripcion?: string; fecha: string; completado: boolean } }
  | { readonly tipo: "vincular"; readonly disenoId: string }
  | { readonly tipo: "invitar"; readonly userId: string; readonly rol: "ver" | "comentar" | "editar" | "administrar" }
  | { readonly tipo: "aplicar-disenio"; readonly disenoId: string };

export type Definicion = {
  nombre: string;
  descripcion: string;
  parametros: {
    type: "object";
    properties: Readonly<Record<string, ParametroHerramienta>>;
    required: readonly string[];
  };
  nivel: Nivel;
};

export function definiciones(): DefinicionHerramientaAstraura[] {
  const funciones: readonly string[] = ["crear", "resumen", "agregar-area", "agregar-tarea", "agregar-hito", "vincular", "invitar", "aplicar-disenio"];
  const descripciones: Record<string, string> = {
    crear: "Crea un nuevo proyecto en el Centro de Creación.",
    resumen: "Resume el estado actual de un proyecto.",
    "agregar-area": "Añade un área de trabajo a un proyecto.",
    "agregar-tarea": "Añade una tarea a un proyecto.",
    "agregar-hito": "Añade un hito a un proyecto.",
    vincular: "Vincula un diseño a un proyecto.",
    invitar: "Invita a un participante a un proyecto (pide confirmación para roles superiores).",
    "aplicar-disenio": "Aplica un diseño a un proyecto.",
  };
  const propiedadesBase: Record<string, ParametroHerramienta> = {
    id: { type: "string", description: "ID de herramienta del registro.", enum: [] },
  };
  const requeridosBase: Record<string, readonly string[]> = {
    crear: ["input"],
    resumen: ["proyectoId"],
    "agregar-area": ["area"],
    "agregar-tarea": ["hito"],
    "agregar-hito": ["hito"],
    vincular: ["disenoId"],
    invitar: ["userId", "rol"],
    "aplicar-disenio": ["disenoId"],
  };

  return funciones.map((f) => ({
    nombre: `creacion_${f}`,
    descripcion: descripciones[f],
    parametros: {
      type: "object",
      properties: {
        id: { type: "string", description: "ID de herramienta del registro.", enum: [] },
        ...(f === "crear"
          ? { input: { type: "object", description: "Datos del proyecto a crear." } }
          : f === "resumen"
            ? { proyectoId: { type: "string", description: "ID del proyecto." } }
            : f === "agregar-area"
              ? { area: { type: "object", description: "Datos del área a añadir." } }
              : f === "agregar-tarea" || f === "agregar-hito"
                ? { hito: { type: "object", description: "Datos del hito/tarea a añadir." } }
                : f === "vincular"
                  ? { disenoId: { type: "string", description: "ID del diseño a vincular." } }
                  : f === "invitar"
                    ? { userId: { type: "string", description: "ID del usuario a invitar." }, rol: { type: "string", description: "Rol del participante.", enum: ["ver", "comentar", "editar", "administrar"] } }
                    : { disenoId: { type: "string", description: "ID del diseño a aplicar." } }),
      },
      required: requeridosBase[f],
    },
    nivel: nivelExigido({ tipo: "accion", id: "x", nombre: f, datos: {} }),
  }));
}

/** Traduce una llamada de herramienta a una orden validada; nunca lanza. */
export function ordenDesdeLlamada(nombre: string, args: unknown): { ok: true; orden: Accion } | { ok: false; error: string } {
  const f = nombre.replace("creacion_", "");
  if (!["crear", "resumen", "agregar-area", "agregar-tarea", "agregar-hito", "vincular", "invitar", "aplicar-disenio"].includes(f)) {
    return { ok: false, error: `Función desconocida: ${nombre}.` };
  }
  if (typeof args !== "object" || args === null || Array.isArray(args)) {
    return { ok: false, error: "Los argumentos deben ser un objeto." };
  }
  switch (f) {
    case "crear": {
      const input = (args as any).input;
      if (!input) return { ok: false, error: "Falta el parámetro 'input'." };
      return { ok: true, orden: { tipo: "crear", input } };
    }
    case "resumen": {
      const proyectoId = (args as any).proyectoId;
      if (!proyectoId) return { ok: false, error: "Falta el parámetro 'proyectoId'." };
      return { ok: true, orden: { tipo: "resumen" } };
    }
    case "agregar-area": {
      const area = (args as any).area;
      if (!area) return { ok: false, error: "Falta el parámetro 'area'." };
      return { ok: true, orden: { tipo: "agregar-area", area } };
    }
    case "agregar-tarea": {
      const hito = (args as any).hito;
      if (!hito) return { ok: false, error: "Falta el parámetro 'hito'." };
      return { ok: true, orden: { tipo: "agregar-tarea", hito } };
    }
    case "agregar-hito": {
      const hito = (args as any).hito;
      if (!hito) return { ok: false, error: "Falta el parámetro 'hito'." };
      return { ok: true, orden: { tipo: "agregar-hito", hito } };
    }
    case "vincular": {
      const disenoId = (args as any).disenoId;
      if (!disenoId) return { ok: false, error: "Falta el parámetro 'disenoId'." };
      return { ok: true, orden: { tipo: "vincular", disenoId } };
    }
    case "invitar": {
      const userId = (args as any).userId;
      const rol = (args as any).rol;
      if (!userId) return { ok: false, error: "Falta el parámetro 'userId'." };
      if (!rol) return { ok: false, error: "Falta el parámetro 'rol'." };
      return { ok: true, orden: { tipo: "invitar", userId, rol } };
    }
    case "aplicar-disenio": {
      const disenoId = (args as any).disenoId;
      if (!disenoId) return { ok: false, error: "Falta el parámetro 'disenoId'." };
      return { ok: true, orden: { tipo: "aplicar-disenio", disenoId } };
    }
    default:
      return { ok: false, error: `Acción no implementada: ${f}.` };
  }
}