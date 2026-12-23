"use client";

/** Describir un estilo y recibir propuestas de Astraura (EST1222B). Quien lo usa decide cómo pintar cada una. */

import { useEffect, useId, useRef, useState } from "react";
import { Loader2, WandSparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { pedirEstilos } from "@/lib/estilos/ia";
import { MAX_PETICION, type AreaIA, type PropuestaIA } from "@/lib/estilos/ia-prompt";

const EJEMPLO: Record<AreaIA, string> = {
  iconos: "Ej.: iconos de cerámica azul portuguesa con borde dorado",
  menus: "Ej.: una biblioteca antigua de noche, con madera y lámparas cálidas",
  material: "Ej.: vidrio de invernadero al amanecer, verde y rosado",
};

export function CrearConAstraura({ area, alProponer }: { area: AreaIA; alProponer: (p: PropuestaIA[]) => void }) {
  const id = useId();
  const [texto, setTexto] = useState("");
  const [estado, setEstado] = useState<{ pidiendo?: boolean; nota?: string }>({});
  const control = useRef<AbortController | null>(null);
  useEffect(() => () => control.current?.abort(), []);

  const pedir = async () => {
    control.current = new AbortController();
    setEstado({ pidiendo: true });
    const r = await pedirEstilos(area, texto, control.current.signal);
    if ("motivo" in r) { setEstado({ nota: r.motivo }); return; }
    setEstado({ nota: r.via ? `Hecho con ${r.via}.` : undefined });
    alProponer(r.propuestas);
  };

  return (
    <section aria-label="Crear con Astraura" className="space-y-2.5 rounded-2xl border border-border bg-muted/25 p-3">
      <Label htmlFor={id} className="text-sm font-semibold">Crear con Astraura</Label>
      <Textarea id={id} value={texto} maxLength={MAX_PETICION} rows={2} placeholder={EJEMPLO[area]} onChange={(e) => setTexto(e.target.value)} />
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" onClick={() => void pedir()} disabled={estado.pidiendo} className="min-h-11 cursor-pointer">
          {estado.pidiendo ? <Loader2 className="motion-safe:animate-spin" aria-hidden /> : <WandSparkles aria-hidden />} {estado.pidiendo ? "Creando…" : "Proponer tres estilos"}
        </Button>
        {estado.pidiendo && <Button type="button" variant="ghost" onClick={() => control.current?.abort()} className="min-h-11 cursor-pointer">Cancelar</Button>}
        <p role="status" className="min-w-0 flex-1 basis-48 text-xs text-muted-foreground">{estado.nota ?? "Usa solo modelos gratuitos o los de tus aparatos."}</p>
      </div>
    </section>
  );
}
