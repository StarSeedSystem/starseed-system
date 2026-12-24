"use client";

/** Ventana «Dónde ejecutar…»: se monta una vez y la abre cualquier menú con `pedirDondeEjecutar`. */
import { useEffect, useState } from "react";
import Link from "next/link";
import { Cloud, CloudCog, Cpu, Laptop, Network, Sparkles, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { EVENTO_DONDE_EJECUTAR, lugaresParaEjecutar, type LugarEjecucion, type PeticionEjecutar } from "@/lib/servidores-starseed/abrir";
import { nodoAutorizado, useCuentaStarseed } from "@/lib/servidores-starseed/cuenta";
import { enSemillas, estimarHora } from "@/lib/servidores-starseed/tarifas";
import { PROPOSITO } from "@/lib/servidores-starseed/textos";
import { EjecutarEnNodo } from "./ejecutar-en-nodo";

const ICONO: Record<LugarEjecucion, LucideIcon> = { aqui: Laptop, "otra-neurona": Network, refuerzo: Cpu, servidor: CloudCog, automatico: Sparkles };

export function VentanaDondeEjecutar() {
  const [peticion, setPeticion] = useState<PeticionEjecutar | null>(null);
  const [enNodo, setEnNodo] = useState(false);
  const cuenta = useCuentaStarseed(peticion !== null);
  useEffect(() => {
    const abrir = (e: Event) => {
      const d = (e as CustomEvent<Partial<PeticionEjecutar> | undefined>).detail;
      if (typeof d?.nombre === "string" && typeof d.abrirAqui === "function") { setEnNodo(false); setPeticion({ nombre: d.nombre, abrirAqui: d.abrirAqui, archivo: d.archivo }); }
    };
    window.addEventListener(EVENTO_DONDE_EJECUTAR, abrir);
    return () => window.removeEventListener(EVENTO_DONDE_EJECUTAR, abrir);
  }, []);
  if (!peticion) return null;
  const nodo = nodoAutorizado(cuenta);
  const archivo = peticion.archivo;
  const cerrar = () => setPeticion(null);
  const fila = "flex min-h-14 w-full items-start gap-3 rounded-xl border border-border/60 px-3 py-2.5 text-left transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";
  return (
    <Dialog open onOpenChange={(o) => { if (!o) cerrar(); }}>
      <DialogContent className="max-h-[85dvh]">
        <DialogHeader>
          <DialogTitle className="break-words pr-6">Dónde ejecutar «{peticion.nombre}»</DialogTitle>
          <DialogDescription>Tus aparatos no gastan Semillas.</DialogDescription>
        </DialogHeader>
        <div className="min-h-0 space-y-3 overflow-y-auto pt-2">
        {enNodo && nodo && archivo ? <EjecutarEnNodo nodo={nodo} archivo={archivo} alVolver={() => setEnNodo(false)} /> : (<>
        <div className="space-y-2">
          {lugaresParaEjecutar(nodo ? { archivo: archivo?.nombre } : undefined).map((l) => {
            const Icono = ICONO[l.id];
            const dentro = (
              <>
                <Icono className="mt-0.5 size-5 shrink-0" aria-hidden />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold">{l.etiqueta}</span>
                  <span className="block text-xs leading-relaxed text-muted-foreground">{l.detalle}</span>
                  {l.motivo && <span className="mt-1 block text-xs text-amber-200">{l.motivo}</span>}
                </span>
              </>
            );
            if (l.id === "otra-neurona") return <Link key={l.id} href="/red-mesh" onClick={cerrar} className={cn(fila, "cursor-pointer hover:bg-foreground/10")}>{dentro}</Link>;
            return (
              <button key={l.id} type="button" disabled={!l.disponible} className={cn(fila, l.disponible ? "cursor-pointer hover:bg-foreground/10" : "cursor-not-allowed opacity-75")}
                onClick={() => { if (l.id === "servidor") { setEnNodo(true); return; } cerrar(); peticion.abrirAqui(); }}>
                {dentro}
              </button>
            );
          })}
        </div>
        <p className="text-xs leading-relaxed text-muted-foreground">
          {!nodo && <>Como ejemplo, un servidor con GPU de 24 GB, 8 procesadores y 16 GB de memoria costaría unas {enSemillas(estimarHora({ vcpu: 8, ramGb: 16, gpu: "24" }))} por hora. Antes de abrir verías el coste, tu límite y qué archivos saldrían de este aparato. </>}{PROPOSITO.corto}
        </p>
        <Link href="/servidores-starseed" onClick={cerrar} className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-foreground underline underline-offset-4"><Cloud className="size-4" aria-hidden /> Servidores StarSeed</Link>
        </>)}
        </div>
      </DialogContent>
    </Dialog>
  );
}

export default VentanaDondeEjecutar;
