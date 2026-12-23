"use client";

/** Guardar en la Biblioteca, publicar en la Librería o descargar un estilo de menú o un material (EST1222B). */

import { useId, useState } from "react";
import { Download, Library, Share2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PublishDialog } from "@/components/library/finder/publish-dialog";
import { readLibrarySnapshot, useMyLibraryDestinations, type SavedItem } from "@/lib/library/entity-library";
import { guardarPieza } from "@/lib/estilos/biblioteca";
import { LICENCIAS_ESTILO, archivoDePieza, autorDePieza, firmarPieza, nombreDePieza, piezaATexto, type PiezaEstilo } from "@/lib/estilos/paquete";

export function CompartirPieza({ pieza, alGuardar, alCerrar }: { pieza: PiezaEstilo; alGuardar?: () => void; alCerrar: () => void }) {
  const ids = useId();
  const ref = useMyLibraryDestinations().destinations[0]?.ref;
  const [nombre, setNombre] = useState(nombreDePieza(pieza));
  const [autor, setAutor] = useState(autorDePieza(pieza) ?? "");
  const [licencia, setLicencia] = useState<string>(LICENCIAS_ESTILO[0]);
  const [ocupado, setOcupado] = useState(false);
  const [publicar, setPublicar] = useState<SavedItem | null>(null);
  const firmada = () => firmarPieza(pieza, { nombre, autor, licencia });

  const guardar = async (luegoPublicar: boolean) => {
    if (!ref) return;
    setOcupado(true);
    const item = await guardarPieza(ref, firmada());
    setOcupado(false);
    if (!item) { toast.error("No se pudo guardar en tu Biblioteca."); return; }
    alGuardar?.();
    if (luegoPublicar) setPublicar(item);
    else toast.success("Guardado en tu Biblioteca");
  };
  const descargar = () => {
    const p = firmada();
    const url = URL.createObjectURL(new Blob([piezaATexto(p)], { type: "application/json" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: archivoDePieza(p) });
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <section aria-label={`Compartir ${nombreDePieza(pieza)}`} className="space-y-3 rounded-2xl border border-primary/50 bg-muted/30 p-3">
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="space-y-1"><Label htmlFor={`${ids}n`} className="text-xs">Nombre</Label><Input id={`${ids}n`} value={nombre} maxLength={40} onChange={(e) => setNombre(e.target.value)} className="h-11" /></div>
        <div className="space-y-1"><Label htmlFor={`${ids}a`} className="text-xs">Autoría</Label><Input id={`${ids}a`} value={autor} maxLength={60} placeholder="Tu nombre o alias" onChange={(e) => setAutor(e.target.value)} className="h-11" /></div>
        <div className="space-y-1"><Label htmlFor={`${ids}l`} className="text-xs">Licencia</Label>
          <select id={`${ids}l`} value={licencia} onChange={(e) => setLicencia(e.target.value)} className="h-11 w-full cursor-pointer rounded-full border border-input bg-background px-4 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            {LICENCIAS_ESTILO.map((l) => <option key={l}>{l}</option>)}
          </select></div>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="button" onClick={() => void guardar(false)} disabled={!ref || ocupado} className="min-h-11 cursor-pointer"><Library aria-hidden /> Guardar en mi Biblioteca</Button>
        <Button type="button" variant="outline" onClick={() => void guardar(true)} disabled={!ref || ocupado} className="min-h-11 cursor-pointer"><Share2 aria-hidden /> Publicar en la Librería</Button>
        <Button type="button" variant="outline" onClick={descargar} className="min-h-11 cursor-pointer"><Download aria-hidden /> Descargar archivo</Button>
        <Button type="button" variant="ghost" onClick={alCerrar} className="min-h-11 cursor-pointer">Cerrar</Button>
      </div>
      {!ref && <p className="text-xs text-muted-foreground">Para guardar o publicar hace falta iniciar sesión. El archivo se puede descargar sin cuenta.</p>}
      {publicar && ref && <PublishDialog mode="item" item={publicar} open onOpenChange={(a) => { if (!a) setPublicar(null); }} entityRef={ref} doc={readLibrarySnapshot(ref)} defaultCategory="design" />}
    </section>
  );
}
