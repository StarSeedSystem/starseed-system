"use client";

import { Component, type ReactNode } from "react";

const REINTENTO_MS = 60_000;

/**
 * VPN1223B · Una escena de Spline que no se puede descargar (sin internet, o con la VPN cortada) lanza su error al pintar y
 * tumbaba el OS entero. Aquí se queda en su color de fondo y lo vuelve a intentar cada minuto.
 */
export class EscenaSplineSegura extends Component<{ children: ReactNode; respaldo?: ReactNode }, { fallo: boolean }> {
  state = { fallo: false };
  private reloj: ReturnType<typeof setTimeout> | undefined;

  static getDerivedStateFromError() {
    return { fallo: true };
  }

  componentDidCatch(e: unknown) {
    console.warn("[spline] la escena no se pudo cargar:", e instanceof Error ? e.message : e);
    clearTimeout(this.reloj);
    this.reloj = setTimeout(() => this.setState({ fallo: false }), REINTENTO_MS);
  }

  componentWillUnmount() {
    clearTimeout(this.reloj);
  }

  render() {
    return this.state.fallo ? this.props.respaldo ?? null : this.props.children;
  }
}
