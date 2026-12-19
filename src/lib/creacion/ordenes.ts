// src/lib/creacion/ordenes.ts
// Órdenes del Centro de Creación para Astraura, la Protomolécula y los bots (contrato §4.2).
// Puro: sin red, sin disco, sin node:*. La ruta /api/creacion/orden valida con esto y entrega la orden al host.

import { nivelMinimo, rangoNivel, type Nivel } from "@/lib/control-remoto/niveles";
import { nivelMinimoParaHerramienta } from "@/lib/creacion/astraura-herramientas";

export type OrdenCreacion =
  | { readonly tipo: "listar" }
  | { readonly tipo: "abrir"; readonly id: string; readonly ventana: boolean }
  | { readonly tipo: "cerrar"; readonly id: string }
  | { readonly tipo: "accion"; readonly id: string; readonly nombre: string; readonly datos: Record<string, unknown> };

export type ResultadoValidacion =
  | { readonly ok: true; readonly orden: OrdenCreacion; readonly nivelPedido?: Nivel }
  | { readonly ok: false; readonly error: string };

export type Decision =
  | { readonly estado: "permitida" }
  | { readonly estado: "nivel-insuficiente"; readonly exigido: Nivel }
  | { readonly estado: "pide-confirmacion"; readonly motivo: string };

const RE_ID = /^[a-z0-9][a-z0-9-]{0,59}$/;
const RE_NOMBRE = /^[a-z][a-z0-9-]{0,39}$/;
/** Acciones que borran o publican: piden la confirmación del control directo. */
export const ACCIONES_DESTRUCTIVAS: readonly string[] = ["borrar", "eliminar", "vaciar", "publicar", "cerrar-todo"];
export const MAX_COLA = 50;
const MAX_DATOS = 4000;

/** Nivel que exige cada tipo de orden (`control-remoto/niveles.ts`). */
export function nivelExigido(o: OrdenCreacion): Nivel {
  let exigido: Nivel;
  if (o.tipo === "listar") exigido = "ver";
  else if (o.tipo === "accion") exigido = ACCIONES_DESTRUCTIVAS.includes(o.nombre) ? "administrar" : "modificar";
  else exigido = "controlar";

  if (o.tipo !== "listar" && o.id) {
    const nivelHerramienta = nivelMinimoParaHerramienta(o.id);
    if (nivelHerramienta) {
      const prioridad: Record<Nivel, number> = { ver: 0, controlar: 1, modificar: 2, administrar: 3 };
      const req = prioridad[nivelHerramienta as keyof typeof prioridad];
      const curr = prioridad[exigido];
      if (req > curr) exigido = nivelHerramienta as Nivel;
    }
  }

  return exigido;
}

function esObjeto(x: unknown): x is Record<string, unknown> {
  return typeof x === "object" && x !== null && !Array.isArray(x);
}

function leerNivel(x: unknown): Nivel | undefined | null {
  if (x === undefined) return undefined;
  return typeof x === "string" && rangoNivel(x) >= 0 ? (x as Nivel) : null;
}

/** Valida el cuerpo crudo; nunca lanza. Una clave desconocida se rechaza, no se ignora. */
export function validarOrden(cuerpo: unknown): ResultadoValidacion {
  if (!esObjeto(cuerpo)) return { ok: false, error: "La orden debe ser un objeto JSON." };
  const nivelPedido = leerNivel(cuerpo.nivel);
  if (nivelPedido === null) return { ok: false, error: "Nivel no válido." };
  const conNivel = (orden: OrdenCreacion): ResultadoValidacion =>
    nivelPedido ? { ok: true, orden, nivelPedido } : { ok: true, orden };
  const tipo = cuerpo.orden;
  const claves = (permitidas: string[]): boolean => Object.keys(cuerpo).every((k) => k === "orden" || k === "nivel" || k === "confirmada" || permitidas.includes(k));
  if (tipo === "listar") return claves([]) ? conNivel({ tipo }) : { ok: false, error: "«listar» no lleva argumentos." };
  const id = cuerpo.id;
  if (typeof id !== "string" || !RE_ID.test(id)) return { ok: false, error: "Falta un «id» de herramienta válido." };
  if (tipo === "abrir") {
    if (!claves(["id", "ventana"]) || (cuerpo.ventana !== undefined && typeof cuerpo.ventana !== "boolean")) return { ok: false, error: "Argumentos de «abrir» no válidos." };
    return conNivel({ tipo, id, ventana: cuerpo.ventana === true });
  }
  if (tipo === "cerrar") return claves(["id"]) ? conNivel({ tipo, id }) : { ok: false, error: "«cerrar» solo lleva «id»." };
  if (tipo === "accion") {
    const datos = cuerpo.datos === undefined ? {} : cuerpo.datos;
    if (!claves(["id", "nombre", "datos"]) || typeof cuerpo.nombre !== "string" || !RE_NOMBRE.test(cuerpo.nombre) || !esObjeto(datos)) return { ok: false, error: "Argumentos de «accion» no válidos." };
    if (JSON.stringify(datos).length > MAX_DATOS) return { ok: false, error: "Los datos de la acción son demasiado grandes." };
    return conNivel({ tipo, id, nombre: cuerpo.nombre, datos });
  }
  return { ok: false, error: "Orden desconocida: usa listar, abrir, cerrar o accion." };
}

/** El techo de la sesión solo se puede BAJAR por petición (un bot pide «controlar»), nunca subir. */
export function nivelEfectivo(techoSesion: Nivel, pedido?: Nivel): Nivel {
  return pedido ? nivelMinimo(techoSesion, pedido) : techoSesion;
}

export function decidir(orden: OrdenCreacion, nivel: Nivel, confirmada: boolean): Decision {
  const exigido = nivelExigido(orden);
  if (rangoNivel(nivel) < rangoNivel(exigido)) return { estado: "nivel-insuficiente", exigido };
  if (orden.tipo === "accion" && ACCIONES_DESTRUCTIVAS.includes(orden.nombre) && !confirmada)
    return { estado: "pide-confirmacion", motivo: `«${orden.nombre}» es destructiva: repite la orden con confirmada: true tras la compuerta.` };
  return { estado: "permitida" };
}

/** Añade a la cola del host sin pasar de MAX_COLA (sobra la más vieja). Devuelve una cola nueva. */
export function encolar(cola: readonly OrdenCreacion[], orden: OrdenCreacion): OrdenCreacion[] {
  return [...cola, orden].slice(-MAX_COLA);
}
