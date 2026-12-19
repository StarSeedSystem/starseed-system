import type { SkillCapability, Nivel } from "@/ai/astraura/skills";
import { validarOrden, ACCIONES_DESTRUCTIVAS, type OrdenCreacion } from "@/lib/creacion/ordenes";

export interface HerramientaAstrauraCreacion {
  readonly id: string;
  readonly nombre: string;
  readonly descripcion: string;
  readonly tipo: "listar" | "abrir" | "cerrar" | "accion";
  readonly nivel?: string;
  readonly orden?: OrdenCreacion;
}

export function crearHerramientaAstraura(
  params: {
    id: string;
    nombre: string;
    descripcion: string;
    tipo: "listar" | "abrir" | "cerrar" | "accion";
    nivel?: string;
    ventana?: boolean;
    nombreAcción?: string;
    datos?: Record<string, unknown>;
  }
): HerramientaAstrauraCreacion {
  const cuerpo: Record<string, unknown> = {
    orden: params.tipo,
  };
  if (params.tipo !== "listar") {
    (cuerpo as any).id = params.id;
  }
  if (params.tipo === "abrir") {
    (cuerpo as any).ventana = params.ventana ?? true;
  }
  if (params.tipo === "cerrar") {
    // id already set above
  }
  if (params.tipo === "accion") {
    const nombre = params.nombreAcción ?? "modificar";
    const datos = params.datos ?? {};
    (cuerpo as any).nombre = nombre;
    (cuerpo as any).datos = datos;
  }

  const validacion = validarOrden(cuerpo);
  if (!validacion.ok) throw new Error(`Orden inválida para ${params.tipo}: ${validacion.error}`);

  const resultadoOrden: OrdenCreacion = {
    tipo: params.tipo,
    ...(params.tipo === "abrir" ? { id: params.id, ventana: params.ventana ?? true } : {}),
    ...(params.tipo === "cerrar" ? { id: params.id } : {}),
    ...(params.tipo === "accion"
      ? { id: params.id, nombre: params.nombreAcción ?? "modificar", datos: params.datos ?? {} }
      : {}),
  } as OrdenCreacion;

  return {
    id: params.id,
    nombre: params.nombre,
    descripcion: params.descripcion,
    tipo: params.tipo,
    nivel: validacion.ok ? validacion.nivelPedido ?? params.nivel : undefined,
    orden: validacion.ok ? resultadoOrden : undefined,
  };
}

export const HERRAMIENTAS_ASTRAURA_CREACION: readonly SkillCapability[] = [
  {
    id: "centro-creacion-listar",
    label: "Listar herramientas de creación",
    defaultOn: true,
    nivel: "ver" as Nivel,
    systemPrompt:
      "Lista todas las herramientas de creación disponibles en el Centro de Creación. Muestra el nombre, área, descripción y cómo acceder a cada una. Esta herramienta no requiere parámetros y devuelve el catálogo completo ordenado por área.",
    routing: {},
  },
  {
    id: "centro-creacion-abrir",
    label: "Abrir herramienta de creación",
    defaultOn: true,
    nivel: "controlar" as Nivel,
    systemPrompt:
      "Abre una herramienta de creación por su id. Parámetros: id (identificador único de la herramienta) y ventana (boolean, opcional, si se abre en ventana aparte o pestaña). Si la herramienta requiere nivel de control, solicita el nivel necesario antes de proceder.",
    routing: {},
  },
  {
    id: "centro-creacion-cerrar",
    label: "Cerrar herramienta de creación",
    defaultOn: true,
    nivel: "controlar" as Nivel,
    systemPrompt:
      "Cierra una herramienta de creación por su id. Parámetro: id (identificador único). Solo cierra herramientas que no tienen acciones destructivas pendientes o sin confirmar.",
    routing: {},
  },
  {
    id: "centro-creacion-accion",
    label: "Ejecutar acción en herramienta",
    defaultOn: true,
    nivel: "modificar" as Nivel,
    systemPrompt:
      "Ejecuta una acción destructiva o no destructiva en una herramienta de creación. Parámetros: id (identificador), nombre de la acción (ej. 'borrar', 'publicar', 'vaciar'), y datos adicionales. Acciones como 'borrar', 'eliminar', 'vaciar', 'publicar', 'cerrar-todo' piden confirmación directa antes de ejecutarse.",
    routing: {},
  },
];

/** Obtiene el nivel mínimo requerido para una herramienta Astraura. */
export function nivelMinimoParaHerramienta(herramientaId: string): string | undefined {
  const herramienta = HERRAMIENTAS_ASTRAURA_CREACION.find((h) => h.id === herramientaId);
  return herramienta ? herramienta.nivel : undefined;
}