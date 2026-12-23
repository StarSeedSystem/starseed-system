"use client";

/** Maqueta de los cuatro menús con un estilo (EST1222B): usa las mismas variables y capas que los menús de verdad. */

import type { CSSProperties } from "react";
import type { EstiloMenu } from "@/lib/estilos/menus/modelo";
import type { OrillaMenu } from "@/lib/estilos/seleccion";
import { CapaMenu, vestirMenu } from "./capa-menu";

const SITIO: Record<OrillaMenu, CSSProperties> = {
  zenith: { top: "5%", left: "27%", right: "27%", height: "40%" },
  horizon: { top: "12%", left: "3%", width: "21%", bottom: "24%" },
  logic: { top: "12%", right: "3%", width: "21%", bottom: "24%" },
  anchor: { bottom: "5%", left: "22%", right: "22%", height: "17%" },
};

/** El fondo sobre el que se juzga la transparencia: con color y con formas. */
export const ESCENA = "radial-gradient(circle at 18% 24%, #f3b562 0 8%, transparent 9%), radial-gradient(circle at 80% 72%, #7cc6d6 0 12%, transparent 13%), linear-gradient(135deg, #2b3a67, #496a81 45%, #a8577e)";

function Panel({ estilo, orilla, solo }: { estilo: EstiloMenu | null; orilla: OrillaMenu; solo?: boolean }) {
  const v = estilo && vestirMenu(estilo, orilla);
  const raya = (ancho: string, op: number) => <span style={{ display: "block", height: 4, width: ancho, borderRadius: 4, background: "currentColor", opacity: op }} />;
  const sitio: CSSProperties = solo ? { inset: orilla === "anchor" ? "38% 8%" : orilla === "zenith" ? "10% 12%" : "8% 28%" } : SITIO[orilla];
  return (
    <span
      {...v?.atributos}
      data-menu-previa=""
      style={{ position: "absolute", display: "block", color: v ? undefined : "#e8f6ff", background: v ? undefined : "rgba(4,10,24,.82)", ...v?.variables, ...sitio, borderRadius: undefined }}
      className={v ? undefined : "rounded-xl border border-white/20"}
    >
      {v && <CapaMenu />}
      {orilla === "anchor" ? (
        <span style={{ position: "relative", display: "flex", height: "100%", alignItems: "center", justifyContent: "center", gap: 7 }}>
          {[0, 1, 2, 3, 4].map((i) => <span key={i} style={{ width: 11, height: 11, borderRadius: 4, background: i === 2 ? v?.acento ?? "#f43f5e" : "currentColor", opacity: i === 2 ? 1 : 0.45 }} />)}
        </span>
      ) : (
        <span style={{ position: "relative", display: "flex", flexDirection: "column", gap: 6, padding: "14% 14%" }}>
          <span style={{ display: "block", height: 5, width: "55%", borderRadius: 4, background: v?.acento ?? { zenith: "#22d3ee", horizon: "#10b981", logic: "#f59e0b" }[orilla] }} />
          {raya("85%", 0.65)}{raya("65%", 0.35)}
        </span>
      )}
    </span>
  );
}

export function VistaMenus({ estilo, orilla }: { estilo: EstiloMenu | null; orilla?: OrillaMenu }) {
  return (
    <span data-vista-menus="" className="relative block aspect-[16/10] w-full overflow-hidden rounded-xl" style={{ background: ESCENA }}>
      {orilla ? <Panel estilo={estilo} orilla={orilla} solo /> : (["zenith", "horizon", "logic", "anchor"] as const).map((o) => <Panel key={o} estilo={estilo} orilla={o} />)}
    </span>
  );
}
