"use client";

/*
 * PanelEncendido — «Encenderse solo tras un corte de luz» en los permisos de la neurona (ENC1222A).
 * Mide y cambia en Rust (`encendido.rs`); el diálogo de administrador del sistema es el permiso. En la web,
 * o con una app anterior que no lo trae, no se pinta nada. Contrato: architecture/encendido-tras-corte.md.
 */

import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { Info, Power } from "lucide-react";
import { puenteNativo } from "@/lib/nativa/puente";
import { normalizarEncendido, vistaEncendido, type EstadoEncendido } from "@/lib/neurons/encendido";

function Interruptor({ puesto, ocupado, onCambiar, children }: { puesto: boolean; ocupado: boolean; onCambiar: () => void; children: ReactNode }) {
  return (
    <button type="button" role="switch" aria-checked={puesto} disabled={ocupado} onClick={onCambiar} className="flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border border-white/15 bg-white/[0.03] px-3 text-left text-xs text-white/80 transition-colors duration-200 hover:bg-white/[0.07] disabled:cursor-not-allowed disabled:opacity-40">
      {children}
      <span aria-hidden className={`ml-1 inline-flex h-5 w-9 shrink-0 items-center rounded-full border ${puesto ? "border-[#39FF14]/50 bg-[#39FF14]/25" : "border-white/20 bg-white/10"}`}>
        <span className={`size-3.5 rounded-full bg-white transition-transform duration-200 ${puesto ? "translate-x-4" : "translate-x-0.5"}`} />
      </span>
    </button>
  );
}

export function PanelEncendido() {
  const puente = useMemo(() => puenteNativo(), []);
  const [estado, setEstado] = useState<EstadoEncendido | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [mensaje, setMensaje] = useState("");

  const cargar = useCallback(async () => {
    if (!puente.disponible) return;
    const r = await puente.llamar<unknown>("encendido_estado");
    if (r.ok) setEstado(normalizarEncendido(r.valor));
  }, [puente]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  if (!estado) return null;
  const vista = vistaEncendido(estado);

  async function cambiar(orden: "encendido_fijar" | "encendido_abrir", args: Record<string, boolean>) {
    if (ocupado) return;
    setOcupado(true);
    setMensaje("");
    const r = await puente.llamar<boolean | null>(orden, args);
    if (!r.ok) setMensaje(r.motivo);
    else if (r.valor === false) setMensaje("No se cambió nada: el diálogo se cerró sin aceptar.");
    await cargar();
    setOcupado(false);
  }

  return (
    <section aria-label={vista.titulo} data-testid="panel-encendido" className="mt-3 rounded-2xl border border-white/10 bg-white/[0.04] p-4 text-white backdrop-blur-xl">
      <header className="flex items-start gap-3">
        <span aria-hidden className="flex size-9 shrink-0 items-center justify-center rounded-xl border border-[#39FF14]/30 bg-[#39FF14]/10 text-[#39FF14]">
          <Power className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-semibold">{vista.titulo}</h3>
          <p className="mt-0.5 text-xs leading-relaxed text-white/60">{vista.resumen}</p>
        </div>
      </header>
      {vista.pasos.length > 0 && (
        <ul className="mt-3 space-y-1.5">
          {vista.pasos.map((p) => (
            <li key={p} className="flex items-start gap-2 rounded-xl border border-white/10 bg-white/[0.02] px-3 py-2 text-xs leading-relaxed text-white/75">
              <Info className="mt-0.5 size-4 shrink-0 text-amber-300" aria-hidden /> <span className="min-w-0 break-words">{p}</span>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        {vista.interruptor && (
          <Interruptor puesto={estado.activo} ocupado={ocupado} onCambiar={() => void cambiar("encendido_fijar", { activo: !estado.activo })}>
            {vista.interruptor}
          </Interruptor>
        )}
        {estado.abre !== null && (
          <Interruptor puesto={estado.abre} ocupado={ocupado} onCambiar={() => void cambiar("encendido_abrir", { abrir: !estado.abre })}>
            Abrir StarSeed OS a la vista al encender
          </Interruptor>
        )}
      </div>
      {mensaje && <p role="status" className="mt-2 text-xs leading-relaxed text-white/70">{mensaje}</p>}
    </section>
  );
}
