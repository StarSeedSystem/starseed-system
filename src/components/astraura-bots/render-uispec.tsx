"use client";

/**
 * Pinta una `UiSpec` YA validada (BOT0102 · architecture/astraura-bots.md §6.1). Todo se escribe como texto de React:
 * no hay HTML crudo, ni código, ni direcciones externas. Lo que aún no se sabe pintar se nombra, no se finge.
 */
import Link from "next/link";
import type { ReactNode } from "react";
import type { BloqueUi, UiSpec } from "@/lib/nucleo/ui-spec";

const texto = (v: unknown): string => (typeof v === "string" || typeof v === "number" || typeof v === "boolean" ? String(v) : "");
const lista = (v: unknown): string[] => (Array.isArray(v) ? v.map(texto).filter(Boolean) : []);
const entero = (v: unknown, min: number, max: number, defecto: number): number =>
  typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(min, Math.round(v))) : defecto;
const ALINEA: Record<string, string> = { centro: "text-center", center: "text-center", derecha: "text-right", right: "text-right" };
const RUTA_INTERNA = /^\/(?!\/)/;

function Titulo({ children }: { children: ReactNode }) {
  return <p className="text-xs font-semibold text-white">{children}</p>;
}

function Bloque({ b }: { b: BloqueUi }) {
  const p = b.props;
  const hijos = (b.hijos ?? []).map((h) => <Bloque key={h.id} b={h} />);
  const titulo = texto(p.titulo);
  switch (b.tipo) {
    case "panel": {
      const cuerpo = <div className="space-y-2">{texto(p.subtitulo) ? <p className="text-[11px] text-white/70">{texto(p.subtitulo)}</p> : null}{hijos}</div>;
      const marco = "rounded-lg border border-white/15 bg-white/5 p-2";
      return p.colapsable === true ? (
        <details className={marco} open={p.abierto !== false}>
          <summary className="cursor-pointer text-xs font-semibold text-white">{titulo || "Detalles"}</summary>
          <div className="pt-2">{cuerpo}</div>
        </details>
      ) : <section className={`space-y-1.5 ${marco}`}>{titulo ? <Titulo>{titulo}</Titulo> : null}{cuerpo}</section>;
    }
    case "rejilla":
      return <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${entero(p.columnas, 1, 4, 2)}, minmax(0, 1fr))` }}>{hijos}</div>;
    case "texto": {
      const clase = `whitespace-pre-wrap break-words ${ALINEA[texto(p.alineacion)] ?? ""} ${p.enfasis ? "font-semibold" : ""}`;
      return p.nivel !== undefined && p.nivel !== "cuerpo"
        ? <p role="heading" aria-level={entero(p.nivel, 2, 6, 3)} className={`text-sm font-semibold text-white ${clase}`}>{texto(p.contenido)}</p>
        : <p className={`text-xs text-white/90 ${clase}`}>{texto(p.contenido)}</p>;
    }
    case "lista": {
      const filas = lista(p.elementos).slice(0, entero(p.maximo, 1, 100, 100));
      const Etiqueta = p.ordenable === true ? "ol" : "ul";
      return (
        <div className="space-y-1">
          {titulo ? <Titulo>{titulo}</Titulo> : null}
          {filas.length
            ? <Etiqueta className={`space-y-0.5 pl-4 text-xs text-white/90 ${p.ordenable === true ? "list-decimal" : "list-disc"}`}>{filas.map((x, i) => <li key={i} className="break-words">{x}</li>)}</Etiqueta>
            : <p className="text-xs text-white/60">{texto(p.vacio) || "Sin elementos."}</p>}
        </div>
      );
    }
    case "embebido": {
      const ruta = texto(p.ruta);
      return RUTA_INTERNA.test(ruta) ? (
        <Link href={ruta} className="inline-flex cursor-pointer rounded-md border border-white/25 px-2 py-1 text-xs text-white transition-colors duration-200 hover:bg-white/10">
          Abrir {titulo || ruta}
        </Link>
      ) : <p className="text-xs text-white/60">{titulo || "Superficie"}: sin una ruta del OS que abrir.</p>;
    }
    case "acciones":
      return <p className="text-[11px] text-white/60">Acciones propuestas: {lista(p.acciones).join(", ") || "ninguna"}. Pídeselas a tu bot.</p>;
    case "widget":
      return (
        <div className="rounded-lg border border-dashed border-white/25 p-2 text-xs text-white/80">
          {titulo || texto(p.fuente) || "Widget"}
          <span className="block text-[11px] text-white/60">Sus datos se ven al añadirlo a un tablero.</span>
          {hijos}
        </div>
      );
  }
}

export function RenderUiSpec({ spec }: { spec: UiSpec }) {
  return (
    <div data-uispec={spec.superficie} className="space-y-2">
      {spec.titulo ? <p className="text-sm font-semibold text-white">{spec.titulo}</p> : null}
      {spec.bloques.map((b) => <Bloque key={b.id} b={b} />)}
    </div>
  );
}
