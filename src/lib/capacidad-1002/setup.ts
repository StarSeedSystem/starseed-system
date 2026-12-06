import * as capacidad from "../../config/capacidad-1002.json";

export interface ParametrosCapacidad {
  maximoOperacionesPorMinuto: number;
  tiempoEsperaMs: number;
  reintentos: number;
  tamanoBuffer: number;
  modoTurbo: boolean;
}

export interface ValidacionCapacidad {
  camposRequeridos: string[];
  tiposPermitidos: string[];
  rangoNumeros: { minimo: number; maximo: number };
  longitudMaxima: { cadena: number; array: number };
}

export interface ReglasCapacidad {
  aplicarValidacion: boolean;
  permitirCamposDesconocidos: boolean;
  normalizarNombres: boolean;
}

export interface ConfiguracionCapacidad {
  nombre: string;
  version: string;
  descripcion: string;
  parametros: ParametrosCapacidad;
  validacion: ValidacionCapacidad;
  reglas: ReglasCapacidad;
}

export type ConfiguracionCapacidadSerializable = {
  nombre: string;
  version: string;
  parametros: Record<string, unknown>;
  validacion: Record<string, unknown>;
  reglas: Record<string, unknown>;
};

export function leerConfiguracion(): ConfiguracionCapacidad {
  return JSON.parse(JSON.stringify(capacidad)) as ConfiguracionCapacidad;
}

export function inspeccionarConfiguracion(config: ConfiguracionCapacidad): string {
  const lineas: string[] = [];
  lineas.push(`Módulo: ${config.nombre}`);
  lineas.push(`Versión: ${config.version}`);
  lineas.push(`Descripción: ${config.descripcion}`);
  lineas.push(`Parámetros:`);
  for (const [clave, valor] of Object.entries(config.parametros)) {
    lineas.push(`  - ${clave}: ${valor}`);
  }
  lineas.push(`Validación:`);
  lineas.push(`  - Campos requeridos: ${config.validacion.camposRequeridos.join(", ")}`);
  lineas.push(`  - Tipos permitidos: ${config.validacion.tiposPermitidos.join(", ")}`);
  lineas.push(`Reglas:`);
  lineas.push(`  - Aplicar validación: ${config.reglas.aplicarValidacion}`);
  lineas.push(`  - Permitir campos desconocidos: ${config.reglas.permitirCamposDesconocidos}`);
  lineas.push(`  - Normalizar nombres: ${config.reglas.normalizarNombres}`);
  return lineas.join("\n");
}

export function validarCamposRequeridos(config: ConfiguracionCapacidadSerializable): string[] {
  const errores: string[] = [];
  const requeridos: Array<keyof ConfiguracionCapacidadSerializable> = ["nombre", "version"];
  for (const campo of requeridos) {
    const valor = config[campo];
    if (typeof valor !== "string" || valor.length === 0) {
      errores.push(`Campo "${campo}" es requerido y debe ser una cadena no vacía`);
    }
  }
  return errores;
}

export function validarTipos(config: ConfiguracionCapacidad): string[] {
  const errores: string[] = [];
  if (typeof config.nombre !== "string") {
    errores.push("El nombre debe ser una cadena");
  }
  if (typeof config.version !== "string") {
    errores.push("La versión debe ser una cadena");
  }
  if (typeof config.descripcion !== "string") {
    errores.push("La descripción debe ser una cadena");
  }
  if (typeof config.parametros !== "object") {
    errores.push("Los parámetros deben ser un objeto");
  }
  if (typeof config.validacion !== "object") {
    errores.push("Los requisitos de validación deben ser un objeto");
  }
  if (typeof config.reglas !== "object") {
    errores.push("Las reglas deben ser un objeto");
  }
  return errores;
}

export function aplicarConfiguracionLocal(config: ConfiguracionCapacidad): ConfiguracionCapacidad {
  if (!config.reglas.aplicarValidacion) {
    return config;
  }
  return JSON.parse(JSON.stringify(config));
}