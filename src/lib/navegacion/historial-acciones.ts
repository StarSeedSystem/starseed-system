// src/lib/navegacion/historial-acciones.ts
/**
 * HISTORIAL UNIVERSAL DE ACCIONES — diario puro de lo que pasa en el OS.
 * ═══════════════════════════════════════════════════════════════════════════
 * Registra: cambio de ruta, ventana abierta/cerrada, sección, y acción reversible
 * (cada una puede traer `deshacer()` y `rehacer()`).
 * Operaciones: registrar, atrás (vuelve al estado anterior: ruta o ventana),
 * deshacer y rehacer (sobre la última acción reversible), con tope de tamaño
 * y sin duplicar entradas seguidas iguales.
 */

export type TipoEntrada = "ruta" | "ventana" | "seccion" | "accion";

export interface AccionReversible {
  deshacer: () => void;
  rehacer: () => void;
}

export interface EntradaBase {
  tipo: TipoEntrada;
  etiqueta: string;
  timestamp: number;
}

export interface EntradaRuta extends EntradaBase {
  tipo: "ruta";
  ruta: string;
}

export interface EntradaVentana extends EntradaBase {
  tipo: "ventana";
  ventanaId: string;
  accion: "abrir" | "cerrar";
}

export interface EntradaSeccion extends EntradaBase {
  tipo: "seccion";
  seccion: string;
}

export interface EntradaAccion extends EntradaBase {
  tipo: "accion";
  reversible: AccionReversible;
}

export type EntradaHistorial = EntradaRuta | EntradaVentana | EntradaSeccion | EntradaAccion;

export interface ConfigHistorial {
  maxEntradas: number;
}

function entradasSonIguales(a: EntradaHistorial, b: EntradaHistorial): boolean {
  if (a.tipo !== b.tipo || a.etiqueta !== b.etiqueta) return false;

  switch (a.tipo) {
    case "ruta":
      return (a as EntradaRuta).ruta === (b as EntradaRuta).ruta;
    case "ventana":
      return (
        (a as EntradaVentana).ventanaId === (b as EntradaVentana).ventanaId &&
        (a as EntradaVentana).accion === (b as EntradaVentana).accion
      );
    case "seccion":
      return (a as EntradaSeccion).seccion === (b as EntradaSeccion).seccion;
    case "accion":
      return true;
  }
}

function esNavegacional(entrada: EntradaHistorial): boolean {
  return entrada.tipo === "ruta" || entrada.tipo === "ventana" || entrada.tipo === "seccion";
}

function encontrarIndiceNavegacionalAnterior(entradas: EntradaHistorial[], desdeIndice: number): number {
  for (let i = desdeIndice - 1; i >= 0; i--) {
    if (esNavegacional(entradas[i])) return i;
  }
  return -1;
}

export class HistorialAcciones {
  private entradas: EntradaHistorial[] = [];
  private maxEntradas: number;
  private indiceNavegacion: number = -1;
  private ramaNueva: boolean = false;
  private pilaDeshacer: AccionReversible[] = [];
  private pilaRehacer: AccionReversible[] = [];

  constructor(config: ConfigHistorial) {
    this.maxEntradas = Math.max(1, config.maxEntradas);
  }

  registrar(entrada: Omit<EntradaHistorial, "timestamp">): void {
    const nueva: EntradaHistorial = { ...entrada, timestamp: Date.now() } as EntradaHistorial;

    if (this.entradas.length > 0) {
      const ultima = this.entradas[this.entradas.length - 1];
      if (entradasSonIguales(ultima, nueva)) {
        return;
      }
    }

    const esNav = esNavegacional(nueva);

    if (esNav && this.ramaNueva) {
      this.entradas = this.entradas.slice(0, this.indiceNavegacion + 1);
      this.ramaNueva = false;
    }

    this.entradas.push(nueva);

    if (esNav) {
      this.indiceNavegacion = this.entradas.length - 1;
    }

    if (entrada.tipo === "accion") {
      this.pilaDeshacer.push((entrada as EntradaAccion).reversible);
      this.pilaRehacer = [];
    }

    if (this.entradas.length > this.maxEntradas) {
      const exceso = this.entradas.length - this.maxEntradas;
      this.entradas = this.entradas.slice(exceso);
      this.indiceNavegacion = this.encontrarUltimoNavegacional();
    }
  }

  private encontrarUltimoNavegacional(): number {
    for (let i = this.entradas.length - 1; i >= 0; i--) {
      if (esNavegacional(this.entradas[i])) return i;
    }
    return -1;
  }

  obtenerTodas(): EntradaHistorial[] {
    return [...this.entradas];
  }

  atras(): EntradaHistorial | null {
    const actualIdx = this.encontrarUltimoNavegacional();
    if (actualIdx <= 0) return null;

    const anteriorIdx = encontrarIndiceNavegacionalAnterior(this.entradas, actualIdx);
    if (anteriorIdx < 0) return null;

    this.entradas.splice(actualIdx, 1);
    this.indiceNavegacion = anteriorIdx;
    this.ramaNueva = true;
    return this.entradas[anteriorIdx];
  }

  deshacer(): boolean {
    if (this.pilaDeshacer.length === 0) return false;

    const accion = this.pilaDeshacer.pop()!;
    accion.deshacer();
    this.pilaRehacer.push(accion);
    return true;
  }

  rehacer(): boolean {
    if (this.pilaRehacer.length === 0) return false;

    const accion = this.pilaRehacer.pop()!;
    accion.rehacer();
    this.pilaDeshacer.push(accion);
    return true;
  }

  puedeDeshacer(): boolean {
    return this.pilaDeshacer.length > 0;
  }

  puedeRehacer(): boolean {
    return this.pilaRehacer.length > 0;
  }

  limpiar(): void {
    this.entradas = [];
    this.indiceNavegacion = -1;
    this.pilaDeshacer = [];
    this.pilaRehacer = [];
  }
}

export function crearHistorial(config: ConfigHistorial): HistorialAcciones {
  return new HistorialAcciones(config);
}