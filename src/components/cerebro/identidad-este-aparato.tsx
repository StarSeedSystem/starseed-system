"use client";

/**
 * CER1128-DISEÑO · «ID y color» de ESTE aparato desde su tarjeta de Cerebros › Neuronas.
 * Misma lógica que Ajustes › Neuronas (`AparatoEnNeurona`), sin duplicarla: el ID se comprueba mientras se escribe
 * (`useComprobacionId`) y se RESERVA en toda la red antes de guardarse (`guardarIdUnicoEsteAparato`); el color usa el
 * selector universal (`SelectorColorAparato`). Al guardar se republica la entrada del aparato y se avisa al panel.
 */

import { useEffect, useId, useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SelectorColorAparato } from "@/components/neurons/selector-color-aparato";
import { useComprobacionId } from "@/components/settings/neurons/use-comprobacion-id";
import { idCanonico } from "@/lib/neurons/id-unico-red";
import { normalizarColor } from "@/lib/neurons/color-publico";
import { neuronDeviceSyncId } from "@/lib/network/identidad-dispositivo";
import { NEURON_EVENT, colorEsteAparato, guardarIdUnicoEsteAparato, nombreEsteAparato, renombrarEsteAparato } from "@/lib/neurons/neurons";

const CLAVE_ID_UNICO_APARATO = "starseed.aparato.id-unico.v1";
const CLAVE_COLOR_APARATO = "starseed.aparato.color.v1";

const btn = "h-10 min-h-10 cursor-pointer text-xs focus-visible:ring-2 focus-visible:ring-cyan-300 [@media(pointer:coarse)]:h-11";

export default function IdentidadEsteAparato({ onCerrar }: { onCerrar: () => void }) {
  const uid = useId();
  const [idUnico, setIdUnico] = useState("");
  const [idGuardado, setIdGuardado] = useState("");
  const [color, setColor] = useState("");
  const [rechazo, setRechazo] = useState<{ mensaje: string; sugerencias: string[] } | null>(null);
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    let leido = "";
    try {
      leido = window.localStorage.getItem(CLAVE_ID_UNICO_APARATO) ?? "";
    } catch {
      /* sin almacenamiento */
    }
    setIdUnico(leido);
    setIdGuardado(leido);
    setColor(colorEsteAparato());
  }, []);

  const cambiaId = idUnico.trim() !== "" && idCanonico(idUnico) !== idCanonico(idGuardado);
  const comprobacion = useComprobacionId(idUnico, cambiaId, neuronDeviceSyncId() || undefined);
  const sugerencias = rechazo?.sugerencias ?? comprobacion.sugerencias;

  async function guardar() {
    setGuardando(true);
    try {
      const limpio = idUnico.trim();
      if (limpio && idCanonico(limpio) !== idCanonico(idGuardado)) {
        const r = await guardarIdUnicoEsteAparato(limpio);
        if (r.estado === "ocupado") return setRechazo({ mensaje: r.mensaje, sugerencias: r.sugerencias });
        if (r.estado === "invalido") return setRechazo({ mensaje: r.mensaje, sugerencias: [] });
        setIdUnico(r.visible);
        setIdGuardado(r.visible);
        setRechazo(null);
        if (r.estado === "pendiente") {
          toast.info("ID pendiente de confirmar", { description: "Sin internet no se puede comprobar que sea único en la red. Se reservará al volver la conexión." });
        }
      } else if (!limpio) {
        try { window.localStorage.removeItem(CLAVE_ID_UNICO_APARATO); } catch { /* sin almacenamiento */ }
        setIdGuardado("");
      }
      const c = normalizarColor(color);
      if (c) {
        try { window.localStorage.setItem(CLAVE_COLOR_APARATO, c); } catch { /* sin almacenamiento */ }
      }
      // Republica la entrada del aparato (nombre, ID y color) en su neurona.
      await renombrarEsteAparato(nombreEsteAparato());
      try { window.dispatchEvent(new Event(NEURON_EVENT)); } catch { /* sin ventana */ }
      toast.success("ID y color de este aparato guardados.");
      onCerrar();
    } finally {
      setGuardando(false);
    }
  }

  return (
    <form
      className="space-y-2 rounded-xl border border-cyan-300/25 bg-black/25 p-2 text-xs text-white/80"
      aria-label="ID único y color de este aparato"
      data-testid="identidad-este-aparato"
      onSubmit={(e) => { e.preventDefault(); void guardar(); }}
    >
      <label htmlFor={`${uid}-id`} className="block text-white/70">ID único en la red</label>
      <Input
        id={`${uid}-id`}
        value={idUnico}
        maxLength={40}
        onChange={(e) => { setIdUnico(e.target.value); setRechazo(null); }}
        placeholder="ej. maggapixel-01"
        aria-invalid={rechazo !== null || comprobacion.estado === "ocupado" || comprobacion.estado === "invalido"}
        aria-describedby={`${uid}-estado`}
        className="h-10 font-mono text-xs"
      />
      <div id={`${uid}-estado`} aria-live="polite" className="min-h-4 space-y-1">
        {rechazo ? (
          <p className="text-red-300">{rechazo.mensaje}</p>
        ) : comprobacion.estado === "libre" ? (
          <p className="text-emerald-300">{comprobacion.mensaje}</p>
        ) : comprobacion.estado === "ocupado" || comprobacion.estado === "invalido" ? (
          <p className={comprobacion.estado === "ocupado" ? "text-red-300" : "text-amber-200"}>{comprobacion.mensaje}</p>
        ) : comprobacion.estado === "comprobando" ? (
          <p className="text-white/55">{comprobacion.mensaje}</p>
        ) : null}
        {sugerencias.length > 0 && (
          <p className="text-white/60">
            Prueba con:{" "}
            {sugerencias.map((sug) => (
              <button key={sug} type="button" onClick={() => { setIdUnico(sug); setRechazo(null); }} className="mr-1 cursor-pointer font-mono underline">{sug}</button>
            ))}
          </p>
        )}
      </div>
      <SelectorColorAparato valor={color} alCambiar={setColor} etiqueta="Color de este aparato" compacto />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="sm" className={btn} disabled={guardando}>
          {guardando && <Loader2 className="mr-1 size-3.5 animate-spin motion-reduce:animate-none" aria-hidden />}Guardar
        </Button>
        <Button type="button" size="sm" variant="ghost" className={btn} onClick={onCerrar}>Cancelar</Button>
      </div>
    </form>
  );
}
