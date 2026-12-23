"use client";

/**
 * VPN1223A · Aviso de VPN encendida en este aparato, con lo que cambia en la malla y qué hacer.
 * Sin `siempre`, solo aparece cuando hay algo que decir; con él, también dice que no hay o que no se puede saber.
 */

import { Info, Shield, ShieldCheck } from "lucide-react";
import { cn } from "@/lib/utils";
import { useVpnActiva, type EstadoVpn } from "@/lib/network/vpn-activa";

const TEXTOS: Record<EstadoVpn, { titulo: string; detalle: string }> = {
  activa: {
    titulo: "Hay una VPN encendida en este aparato",
    detalle:
      "Puede esconder las neuronas de tu misma red. Si no aparecen, permite la red local en los ajustes de tu VPN (suele llamarse «red local», «LAN» o «Allow LAN»). El Bluetooth directo sigue funcionando.",
  },
  privada: {
    titulo: "Este aparato está en una red privada",
    detalle: "Tu internet no sale por ella, así que la malla sigue igual.",
  },
  no: { titulo: "No se ve ninguna VPN en este aparato", detalle: "Tu internet sale por tu conexión de siempre." },
  "no-se-sabe": {
    titulo: "Aquí no se puede saber si tienes una VPN",
    detalle: "Lo dice la app de StarSeed OS instalada y al día. Desde el navegador no hay forma de mirarlo.",
  },
};

export function AvisoVpn({ siempre = false, className }: { siempre?: boolean; className?: string }) {
  const estado = useVpnActiva();
  if (!siempre && estado !== "activa") return null;
  const { titulo, detalle } = TEXTOS[estado];
  const Icono = estado === "activa" ? Shield : estado === "no-se-sabe" ? Info : ShieldCheck;
  return (
    <div
      role="status"
      data-vpn={estado}
      className={cn(
        "flex items-start gap-2 rounded-xl border px-3 py-2.5 text-xs leading-relaxed text-foreground",
        estado === "activa" ? "border-amber-400/30 bg-amber-400/[0.08]" : "border-slate-400/25 bg-slate-400/[0.08]",
        className,
      )}
    >
      <Icono className={cn("mt-0.5 h-4 w-4 shrink-0", estado === "activa" ? "text-amber-400" : "opacity-60")} aria-hidden />
      <span className="min-w-0">
        <span className="block font-medium">{titulo}</span>
        <span className="block opacity-75">{detalle}</span>
      </span>
    </div>
  );
}
