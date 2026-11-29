"use client";

/**
 * SEN1128 · Límite de fallo reutilizable.
 * ============================================================================
 * StarSeed OS es una app autónoma (con o sin internet): un fallo en UNA parte nunca debe dejar toda la app sin poder
 * usarse. Este componente aísla una sección: si algo dentro lanza al pintarse, en su sitio sale una tarjeta pequeña
 * «Esta parte no se pudo mostrar» con «Reintentar» y la referencia del fallo, y el resto de la página sigue
 * funcionando. El fallo se registra (una vez por sesión) con la PILA DE COMPONENTES de React, que es lo que faltaba
 * en el registro de la tableta (solo traía internos de React).
 *
 * - `seccion`: nombre corto de lo que aísla («senales/mapa», «global/banda-control»).
 * - `variante="invisible"`: para piezas globales que no se ven solas (bandas, anfitriones, avisos): si caen no pintan
 *   nada y no estorban a la navegación; el fallo queda registrado igual.
 */

import { Component, type ErrorInfo, type ReactNode } from "react";
import {
  extraerInformacionFallo,
  pilaComponentesCorta,
  registrarYAvistarFallo,
  type DetalleFallo,
} from "@/lib/control-remoto/aviso-fallo-remoto";

export interface LimiteDeFalloProps {
  children?: ReactNode;
  seccion: string;
  variante?: "tarjeta" | "invisible";
  /** Para pruebas o para quien quiera enterarse además del registro. */
  alFallar?: (detalle: DetalleFallo) => void;
  className?: string;
}

interface EstadoLimite {
  detalle: DetalleFallo | null;
  intento: number;
}

export class LimiteDeFallo extends Component<LimiteDeFalloProps, EstadoLimite> {
  state: EstadoLimite = { detalle: null, intento: 0 };

  static getDerivedStateFromError(error: unknown): Partial<EstadoLimite> {
    const e = error instanceof Error ? error : new Error(String(error));
    return { detalle: extraerInformacionFallo(e, "") };
  }

  componentDidCatch(error: unknown, info: ErrorInfo): void {
    const e = error instanceof Error ? error : new Error(String(error));
    const detalle: DetalleFallo = {
      ...extraerInformacionFallo(e, ""),
      componentes: pilaComponentesCorta(info?.componentStack),
      seccion: this.props.seccion,
    };
    try {
      console.error(`[SEN1128] «${this.props.seccion}» no se pudo mostrar:`, e, detalle.componentes);
    } catch { /* consola ausente */ }
    this.setState({ detalle });
    try {
      this.props.alFallar?.(detalle);
    } catch { /* quien escucha no tumba el límite */ }
    registrarYAvistarFallo(detalle).catch(() => undefined);
  }

  private reintentar = () => {
    this.setState((s) => ({ detalle: null, intento: s.intento + 1 }));
  };

  render(): ReactNode {
    const { detalle, intento } = this.state;
    if (!detalle) {
      // La clave cambia al reintentar: la sección se monta de cero (su estado roto no se reaprovecha).
      return <LimiteContenido key={intento}>{this.props.children}</LimiteContenido>;
    }
    if (this.props.variante === "invisible") return null;
    return (
      <div
        role="alert"
        data-testid="limite-de-fallo"
        data-seccion={this.props.seccion}
        className={
          "flex flex-wrap items-center gap-2 rounded-xl border border-amber-400/25 bg-amber-500/[0.06] px-3 py-2 text-[11px] text-amber-100 " +
          (this.props.className ?? "")
        }
      >
        <span className="min-w-0 flex-1">
          <span className="block font-semibold">Esta parte no se pudo mostrar</span>
          <span className="block text-[10px] text-amber-100/60">
            El resto de la app sigue funcionando · {detalle.codigo}
            {detalle.ref ? ` · ref ${detalle.ref}` : ""}
          </span>
        </span>
        <button
          type="button"
          onClick={this.reintentar}
          className="shrink-0 cursor-pointer rounded-lg border border-amber-400/35 bg-amber-500/10 px-2.5 py-1 text-[11px] font-semibold text-amber-100 transition-colors duration-200 hover:bg-amber-500/20"
        >
          Reintentar
        </button>
      </div>
    );
  }
}

function LimiteContenido({ children }: { children?: ReactNode }) {
  return <>{children}</>;
}

export default LimiteDeFallo;
