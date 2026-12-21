/**
 * Compuerta de seguridad para control directo de Astraura (Freefall).
 * Por aquí pasa toda orden antes del ejecutor. Puro, sin `node:*`, nunca lanza.
 */

import type { Nivel } from "@/lib/control-remoto/niveles";
import type { Orden } from "./gramatica-tipos";

export type ModoCompuerta = "ensayo" | "guia" | "fondo" | "conducir";
export type NivelDestino = Nivel;
export type TipoRiesgo = "alto" | "bajo";

export interface AccionControl {
  tipo: string;
  objetivo: string;
  texto?: string;
  reversible?: boolean;
  /** La orden tipada de la gramática de la que sale esta acción (coordenadas, combo, elemento…). */
  orden?: Orden;
}

export interface ContextoCompuerta {
  modo: ModoCompuerta;
  nivelDestino: NivelDestino;
  confirmacionPorDestino?: boolean;
  dobleEscActivo?: boolean;
  entradaUsuarioActiva?: boolean;
}

export interface CompuertaDecision {
  ejecutar: boolean;
  modo: ModoCompuerta;
  requiereConfirmacion: boolean;
  motivo?: string;
  riesgo?: TipoRiesgo;
}

export const ACCIONES_RIESGO_ALTO: readonly string[] = [
  "enviar",
  "borrar",
  "pagar",
  "comprar",
  "escribir-credenciales",
  "cerrar-app",
  "cerrar-ventana",
  "cerrar-pestana",
] as const;

export const ACCIONES_GUIA: readonly string[] = [
  "point",
  "circle",
  "arrow",
  "highlight",
  "inspect",
] as const;

export function tipoRiesgo(accion: string): TipoRiesgo {
  return ACCIONES_RIESGO_ALTO.includes(accion) ? "alto" : "bajo";
}

export function requiereConfirmacion(accion: string, ctx: Pick<ContextoCompuerta, "confirmacionPorDestino">): boolean {
  const riesgo = tipoRiesgo(accion);
  if (riesgo === "bajo") return false;
  return ctx.confirmacionPorDestino !== false;
}

export function validarModo(modo: string): ModoCompuerta | null {
  const modos: ModoCompuerta[] = ["ensayo", "guia", "fondo", "conducir"];
  return modos.includes(modo as ModoCompuerta) ? (modo as ModoCompuerta) : null;
}

export function validarNivelDestino(nivel: string): NivelDestino | null {
  const niveles: NivelDestino[] = ["ver", "controlar", "modificar", "administrar"];
  return niveles.includes(nivel as NivelDestino) ? (nivel as NivelDestino) : null;
}

function esCampoSeguro(objetivo: string): boolean {
  return (
    objetivo.includes('type="password"') ||
    objetivo.includes("autocomplete=") ||
    objetivo.includes("credencial") ||
    objetivo.includes("secreto") ||
    objetivo.includes("password")
  );
}

function nivelPermite(nivelDestino: NivelDestino, nivelRequerido: NivelDestino): boolean {
  const orden: NivelDestino[] = ["ver", "controlar", "modificar", "administrar"];
  return orden.indexOf(nivelDestino) >= orden.indexOf(nivelRequerido);
}

export function pasarCompuerta(accion: AccionControl, ctx: ContextoCompuerta): CompuertaDecision {
  const modo = ctx.modo;
  const nivelDestino = ctx.nivelDestino;
  const confirmacionPorDestino = ctx.confirmacionPorDestino ?? true;
  const dobleEscActivo = ctx.dobleEscActivo ?? false;
  const entradaUsuarioActiva = ctx.entradaUsuarioActiva ?? false;

  if (dobleEscActivo) {
    return {
      ejecutar: false,
      modo,
      requiereConfirmacion: false,
      motivo: "Parada de emergencia: doble Esc activado",
    };
  }

  if (entradaUsuarioActiva) {
    return {
      ejecutar: false,
      modo,
      requiereConfirmacion: false,
      motivo: "Tu entrada gana: pausa por actividad del usuario",
    };
  }

  if (esCampoSeguro(accion.objetivo)) {
    return {
      ejecutar: false,
      modo,
      requiereConfirmacion: false,
      motivo: "Campo de contraseña o seguro: nunca se lee ni escribe",
    };
  }

  switch (modo) {
    case "ensayo": {
      return {
        ejecutar: false,
        modo,
        requiereConfirmacion: false,
        motivo: "Modo ensayo: solo planea, no ejecuta",
      };
    }

    case "guia": {
      if (ACCIONES_GUIA.includes(accion.tipo)) {
        return {
          ejecutar: true,
          modo,
          requiereConfirmacion: false,
        };
      }
      return {
        ejecutar: false,
        modo,
        requiereConfirmacion: false,
        motivo: "Modo guía: solo señalar y tinta, no actúa",
      };
    }

    case "fondo": {
      if (!nivelPermite(nivelDestino, "controlar")) {
        return {
          ejecutar: false,
          modo,
          requiereConfirmacion: false,
          motivo: `Nivel destino '${nivelDestino}' insuficiente para modo fondo (requiere 'controlar')`,
        };
      }
      return {
        ejecutar: true,
        modo,
        requiereConfirmacion: false,
      };
    }

    case "conducir": {
      if (!nivelPermite(nivelDestino, "controlar")) {
        return {
          ejecutar: false,
          modo,
          requiereConfirmacion: false,
          motivo: `Nivel destino '${nivelDestino}' insuficiente para modo conducir (requiere 'controlar')`,
        };
      }

      const riesgo = tipoRiesgo(accion.tipo);
      const pideConfirmacion = requiereConfirmacion(accion.tipo, { confirmacionPorDestino });

      if (riesgo === "alto" && pideConfirmacion) {
        return {
          ejecutar: false,
          modo,
          requiereConfirmacion: true,
          motivo: `Acción de riesgo alto '${accion.tipo}' requiere confirmación`,
          riesgo,
        };
      }

      return {
        ejecutar: true,
        modo,
        requiereConfirmacion: false,
        riesgo,
      };
    }
  }
}