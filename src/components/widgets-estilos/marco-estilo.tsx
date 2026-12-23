"use client";
/**
 * MarcoEstilo (EST1222B): pinta un estilo de widget alrededor de cualquier widget, sin tocarlo.
 *
 * De atrás a delante: material (fondo, luz, brillo, sombra), textura, contenido y borde. Cómo se
 * calcula cada capa está en `@/lib/widgets/estilos/pintar`. Sin estilo no se monta: el tablero se ve
 * exactamente como siempre.
 */
import * as React from "react";
import { cn } from "@/lib/utils";
import { presupuesto, useNivelRender } from "@/lib/widgets/forma/nivel-dispositivo";
import type { EstiloWidget } from "@/lib/widgets/estilos/modelo";
import { alfa, pintarEstilo } from "@/lib/widgets/estilos/pintar";
import { primerPlanoSobre, tripleHsl } from "@/components/widgets-libres/acentos-categoria";
import { EstiloWidgetContexto } from "./contexto-estilo";
import css from "./marco-estilo.module.css";

export interface MarcoEstiloProps {
  estilo: EstiloWidget;
  tipo: string;
  ajustes?: Record<string, unknown> | null;
  /** Acento propio del widget, para los estilos que no imponen el suyo. */
  acento: string;
  acento2: string;
  /** El widget no trae caja propia: se le deja aire dentro del marco. */
  libre?: boolean;
  /** Miniaturas: sin desenfoque ni movimiento. */
  quieto?: boolean;
  className?: string;
  children: React.ReactNode;
}

export function MarcoEstilo({ estilo, tipo, ajustes = null, acento, acento2, libre = false, quieto = false, className, children }: MarcoEstiloProps) {
  const vivo = presupuesto(useNivelRender()).halo === "vivo" && !quieto;
  const p = React.useMemo(() => pintarEstilo(estilo, { acento, acento2, vivo }), [estilo, acento, acento2, vivo]);
  const ctx = React.useMemo(
    () => ({ tipo, estilo, ajustes, acento: p.acento, acento2: p.acento2 }),
    [tipo, estilo, ajustes, p.acento, p.acento2],
  );
  const mueve = quieto ? "ninguno" : estilo.movimiento;
  const variables = {
    borderRadius: p.radio,
    ["--w-fn-accent"]: p.acento,
    ["--mov-a"]: alfa(p.acento, 0.28),
    ["--mov-b"]: alfa(estilo.tono === "claro" ? "#ffffff" : p.acento, estilo.tono === "claro" ? 0.6 : 0.22),
    ["--primary-hsl"]: tripleHsl(p.acento),
    ["--primary-foreground-hsl"]: primerPlanoSobre(p.acento),
  } as React.CSSProperties;

  return (
    <EstiloWidgetContexto.Provider value={ctx}>
      <div className={cn(css.marco, className)} style={variables} data-estilo-widget={estilo.id} data-tono={estilo.tono}>
        {p.material && <div aria-hidden className={css.capa} style={p.material} />}
        {p.material && (p.textura || mueve === "respirar" || mueve === "destello") && (
          <div aria-hidden className={cn(css.capa, css.recorte)}>
            {p.textura && <div className={css.textura} style={p.textura} data-mueve={mueve === "deriva" ? "deriva" : undefined} />}
            {mueve === "respirar" && <div className={cn(css.capa, css.respirar)} />}
            {mueve === "destello" && <div className={cn(css.capa, css.destello)} />}
          </div>
        )}
        <div
          className={cn(css.contenido, estilo.letra !== "sistema" && css.letra)}
          data-tono={estilo.tono}
          style={{ ...p.contenido, padding: libre ? p.margen : undefined }}
        >
          {children}
        </div>
        {p.borde && <div aria-hidden className={cn(css.capa, estilo.borde === "filo" && css.filo)} style={p.borde} />}
      </div>
    </EstiloWidgetContexto.Provider>
  );
}
