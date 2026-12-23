"use client";

/** Lo que trae un tema de otra persona, para leerlo antes de instalarlo (PRE1222). Nada cambia hasta que se acepta. */
import { TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { usePresetsInicio } from "@/hooks/use-presets-inicio";
import { resumenTema, type TemaRevisado } from "@/lib/estilos/tema-completo";
import { guardarTema } from "@/lib/estilos/temas-almacen";

export function RevisarTema({ revisado, onCerrar }: { revisado: TemaRevisado | null; onCerrar: () => void }) {
  const { aplicar, ponerInicio } = usePresetsInicio();
  const t = revisado?.tema;

  const instalar = (usar: boolean): void => {
    if (!t) return;
    const r = guardarTema(t);
    if (!r.ok) { toast.error(r.motivo); return; }
    const conservado = usar && !aplicar(t.id).inicioAplicado;
    toast.success(usar ? `«${t.nombre}» instalado y en uso.` : `«${t.nombre}» instalado. Lo tienes en Ajustes, en Apariencia.`, conservado ? {
      description: "Tu Inicio ya lo habías cambiado, así que sigue como estaba.",
      action: { label: "Poner sus widgets", onClick: () => { ponerInicio(t.id); } },
    } : undefined);
    onCerrar();
  };

  return (
    <Dialog open={!!revisado} onOpenChange={(abierto) => { if (!abierto) onCerrar(); }}>
      <DialogContent className="max-w-md">
        {t && revisado && (
          <div className="space-y-4">
            <DialogHeader>
              <DialogTitle>Instalar «{t.nombre}»</DialogTitle>
              <DialogDescription>{[t.autor && `De ${t.autor}.`, t.descripcion].filter(Boolean).join(" ") || "Esto es lo que cambia en tu sistema."}</DialogDescription>
            </DialogHeader>
            <ul className="list-disc space-y-1.5 pl-5 text-sm">
              {resumenTema(t).map((linea) => <li key={linea}>{linea}</li>)}
            </ul>
            {revisado.avisos.length > 0 && (
              <div className="flex gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-[13px]">
                <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" aria-hidden />
                <ul className="space-y-1">{revisado.avisos.map((a) => <li key={a}>{a}</li>)}</ul>
              </div>
            )}
            <DialogFooter className="gap-2">
              <Button type="button" variant="outline" className="min-h-11 cursor-pointer" onClick={() => instalar(false)}>Solo instalar</Button>
              <Button type="button" className="min-h-11 cursor-pointer" onClick={() => instalar(true)}>Instalar y usar</Button>
            </DialogFooter>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
