"use client";

/**
 * «Tu teléfono en el computador» (REP-offhive-nectarlink) — ofrece NectarLink, un programa aparte y libre, y elige
 * sola cómo usarlo en cada aparato. Nada se lee ni se descarga hasta que la persona abre la tarjeta y pulsa.
 */

import { useState } from "react";
import { Check, ChevronDown, Copy, Download, Loader2, MonitorSmartphone, MonitorUp } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { detectOS } from "@/lib/install/device-install";
import { planTelefonoEnComputador, sistemaAparato, type AparatoTelefono, type PlanTelefono } from "@/lib/network/capacidades-nodo";

const boton = "inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-sky-400/40 bg-sky-500/15 px-2.5 py-1 text-[11px] text-sky-100 transition-colors duration-200 hover:bg-sky-500/25";

async function calcularPlan(): Promise<PlanTelefono> {
  // Una tele o un Chromebook se presentan como Android o Linux: el texto completo del navegador los distingue.
  const agente = sistemaAparato(navigator.userAgent);
  const aqui = agente === "otro" ? "otro" : sistemaAparato(detectOS().os);
  let otros: AparatoTelefono[] = [];
  try {
    const { listNeurons } = await import("@/lib/neurons/neurons");
    otros = (await listNeurons()).filter((n) => !n.isThisDevice).map((n) => ({
      id: n.id, nombre: n.name, plataforma: n.capabilities?.platform ?? "", enLinea: !!n.online, servidor: n.kind === "server",
    }));
  } catch { /* sin lista de aparatos se decide solo con este */ }
  return planTelefonoEnComputador(aqui, otros);
}

export function TarjetaTelefonoComputador() {
  const [abierta, setAbierta] = useState(false);
  const [plan, setPlan] = useState<PlanTelefono | null>(null);
  const [copiado, setCopiado] = useState(false);

  const alternar = () => {
    setAbierta(!abierta);
    if (abierta) return;
    setPlan(null); // al reabrir se vuelve a mirar: un aparato pudo encenderse o apagarse
    void calcularPlan().then(setPlan);
  };
  const copiar = async (texto: string) => {
    try {
      await navigator.clipboard.writeText(texto);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 1800);
    } catch {
      toast.error("No se pudo copiar: selecciona el comando y cópialo a mano.");
    }
  };
  const controlar = async (a: AparatoTelefono) => {
    const { abrirVentanaControl } = await import("@/components/control-remoto/anfitrion-control");
    if (!abrirVentanaControl(a.id, a.nombre)) toast.error(`No se pudo abrir el control de «${a.nombre}».`);
  };

  return (
    <section data-testid="telefono-computador" className="rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5">
      <button type="button" aria-expanded={abierta} onClick={alternar} className="flex w-full cursor-pointer items-center gap-2 text-left">
        <MonitorSmartphone className="h-4 w-4 shrink-0 text-sky-300" />
        <span className="min-w-0 flex-1">
          <span className="block text-[12px] font-medium text-white/90">Tu teléfono en el computador</span>
          <span className="block text-[10px] leading-snug text-white/45">
            Notificaciones, mensajes, llamadas y apps de tu Android en la pantalla grande, por tu red local.
          </span>
        </span>
        <ChevronDown className={cn("h-4 w-4 shrink-0 text-white/45 transition-transform duration-200", abierta && "rotate-180")} />
      </button>

      {abierta && !plan && (
        <p className="mt-2 flex items-center gap-1.5 text-[11px] text-white/55"><Loader2 className="h-3 w-3 animate-spin" /> Mirando tus aparatos…</p>
      )}
      {abierta && plan && (
        <div className="mt-2 space-y-2 text-[11px] leading-snug text-white/70">
          <p>{plan.texto}</p>
          {plan.modo === "desde-otro" && (
            <button type="button" className={boton} onClick={() => void controlar(plan.aparato)}>
              <MonitorUp className="h-3 w-3" /> Controlar «{plan.aparato.nombre}»
            </button>
          )}
          {plan.modo === "aqui" && (
            <>
              <p>Ocupa {plan.descarga.ocupa}. Necesita {plan.descarga.requisito}. Elige el archivo {plan.descarga.archivo}.</p>
              <a href={plan.descarga.url} target="_blank" rel="noopener noreferrer" className={boton}>
                <Download className="h-3 w-3" /> Ir a la descarga oficial
              </a>
              {plan.descarga.comando && (
                <div className="flex items-center gap-1.5">
                  <code className="min-w-0 flex-1 select-all break-all rounded-lg bg-black/30 p-1.5 text-[10px]">{plan.descarga.comando}</code>
                  <button type="button" aria-label="Copiar el comando" className={boton} onClick={() => void copiar(plan.descarga.comando!)}>
                    {copiado ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                  </button>
                </div>
              )}
              {plan.descarga.aviso && <p className="text-amber-200/80">{plan.descarga.aviso}</p>}
              <p>Después, abre NectarLink en el computador y escanea con el teléfono el código QR que aparece. Los dos deben estar en la misma red.</p>
            </>
          )}
          <p className="text-[10px] text-white/45">
            NectarLink es un programa aparte, gratuito y de código abierto (GPL-3.0). No pide cuenta. Envía un recuento de uso diario
            que puedes apagar en sus ajustes, en «Storage and privacy». StarSeed no ve lo que pasa por él.
          </p>
        </div>
      )}
    </section>
  );
}
