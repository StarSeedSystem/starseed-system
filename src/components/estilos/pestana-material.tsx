"use client";

/** «Estilos» → Transparencia y Tonos (EST1222B). Las dos pestañas editan el mismo material y se comparten juntas. */

import { useState, type CSSProperties } from "react";
import { Share2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useAppearance } from "@/context/appearance-context";
import {
  DE_SERIE, LUZ_CLARA, LUZ_OSCURA, TONOS_CLAROS, TONOS_OSCUROS, TRANSPARENCIAS, componerMaterial, idTono, idTransparencia, leerMaterial,
  resolverTono, resolverTransparencia, type PartesMaterial,
} from "@/lib/estilos/material/material";
import type { PiezaMaterial } from "@/lib/estilos/paquete";
import { Coleccion, ImportarEstilo } from "./coleccion";
import { CompartirPieza } from "./compartir-pieza";
import { CrearConAstraura } from "./crear-con-astraura";
import { Deslizador, Opciones, REJILLA, TarjetaEstilo } from "./piezas-ui";
import { ESCENA } from "./vista-menus";

type Modo = "oscuro" | "claro";

function Muestra({ partes, modo, alta = true, minima = 0 }: { partes: PartesMaterial; modo: Modo; alta?: boolean; /** Opacidad mínima: al elegir tono, el color tiene que distinguirse. */ minima?: number }) {
  const t = resolverTransparencia(partes.transparencia);
  const c = resolverTono(modo, modo === "oscuro" ? partes.oscuro : partes.claro) ?? (modo === "oscuro" ? { h: 260, s: 40, l: 8 } : { h: 220, s: 20, l: 97 });
  const filtro = t?.desenfoque ? `blur(${t.desenfoque / 2}px)` : undefined;
  const panel: CSSProperties = {
    background: `hsl(${c.h} ${c.s}% ${c.l + (modo === "oscuro" ? 3 : 0)}% / ${Math.max(minima, t?.opacidad ?? 0.72)})`, backdropFilter: filtro, WebkitBackdropFilter: filtro,
    border: `1px solid ${modo === "oscuro" ? "rgb(255 255 255 / .18)" : "rgb(0 0 0 / .12)"}`, boxShadow: t ? `inset 0 1px 0 rgb(255 255 255 / ${t.brillo})` : undefined, color: modo === "oscuro" ? "#fff" : "#141a24",
  };
  return (
    <span className={`relative block w-full overflow-hidden rounded-xl ${alta ? "aspect-[16/9]" : "aspect-[16/7]"}`} style={{ background: ESCENA }}>
      <span className="absolute inset-[14%_12%] flex flex-col justify-center gap-1.5 rounded-xl px-4" style={panel}>
        <span className="block h-1.5 w-1/2 rounded-full bg-current" /><span className="block h-1 w-4/5 rounded-full bg-current opacity-60" /><span className="block h-1 w-3/5 rounded-full bg-current opacity-60" />
      </span>
    </span>
  );
}

function useMaterial() {
  const { config, updateConfig } = useAppearance();
  const partes = leerMaterial(config.estilos?.material);
  // Quitarlo del todo va como `undefined` explícito: `updateConfig` mezcla, no sustituye.
  const poner = (c: Partial<PartesMaterial>) => updateConfig({ estilos: { material: componerMaterial({ ...partes, ...c }) } });
  return { partes, poner };
}

/** Compartir lo elegido, traer lo de otros y crear con Astraura: igual en las dos pestañas. */
function MasMateriales({ partes, poner }: ReturnType<typeof useMaterial>) {
  const [origen, setOrigen] = useState<"biblioteca" | "libreria" | null>(null);
  const [compartir, setCompartir] = useState(false);
  const [propuestas, setPropuestas] = useState<PiezaMaterial[]>([]);
  const [vuelta, setVuelta] = useState(0);
  const material = componerMaterial(partes);
  const tarjeta = (p: PiezaMaterial, clave: string) => (
    <TarjetaEstilo key={clave} nombre={p.nombre} pie={p.autor && `De ${p.autor}`} enUso={p.material === material} alUsar={() => poner(leerMaterial(p.material))}
      vista={<span className="grid gap-1.5"><Muestra partes={leerMaterial(p.material)} modo="oscuro" alta={false} /><Muestra partes={leerMaterial(p.material)} modo="claro" alta={false} /></span>} />
  );
  return (
    <div className="space-y-4 border-t border-border pt-4">
      <CrearConAstraura area="material" alProponer={(l) => setPropuestas(l.flatMap((p) => (p.area === "material" ? [p] : [])))} />
      {propuestas.length > 0 && <ul className={REJILLA}>{propuestas.map((p) => tarjeta(p, p.material + p.nombre))}</ul>}
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="outline" disabled={!material} onClick={() => setCompartir(true)} className="min-h-11 cursor-pointer"><Share2 aria-hidden /> Compartir mi combinación</Button>
        <ImportarEstilo alImportar={(p) => {
          if (p.area !== "material") { toast.error("Ese archivo es de un menú: impórtalo en la pestaña «Menús»."); return; }
          poner(leerMaterial(p.material));
          toast.success(`«${p.nombre}» en uso`);
        }} />
      </div>
      {compartir && material && <CompartirPieza pieza={{ area: "material", nombre: "Mi material", material }} alGuardar={() => setVuelta((n) => n + 1)} alCerrar={() => setCompartir(false)} />}
      <Opciones rotulo="Más combinaciones" valor={origen ?? ""} opciones={[["biblioteca", "Mi Biblioteca"], ["libreria", "Librería"]]} alElegir={(o) => setOrigen(o as "biblioteca" | "libreria")} />
      {origen && <Coleccion key={`${origen}${vuelta}`} area="material" origen={origen} pintar={({ id, pieza }) => (pieza.area === "material" ? tarjeta(pieza, id) : null)} />}
    </div>
  );
}

export function PestanaTransparencia() {
  const m = useMaterial();
  const { partes, poner } = m;
  const t = resolverTransparencia(partes.transparencia);
  const medida = (o: number, d: number) => poner({ transparencia: idTransparencia(o, d) });
  return (
    <div className="space-y-4">
      <p className="text-xs text-muted-foreground">Cuánto dejan ver las tarjetas, ventanas y paneles. Los textos y las ventanas que se abren encima conservan siempre un mínimo para que se lean.</p>
      <ul className={REJILLA}>
        <TarjetaEstilo nombre="StarSeed" texto="La transparencia de siempre." enUso={!t} vista={<Muestra partes={{ ...partes, transparencia: DE_SERIE }} modo="oscuro" />} alUsar={() => poner({ transparencia: DE_SERIE })} />
        {TRANSPARENCIAS.map((x) => <TarjetaEstilo key={x.id} nombre={x.nombre} texto={x.descripcion} enUso={partes.transparencia === x.id} vista={<Muestra partes={{ ...partes, transparencia: x.id }} modo="oscuro" />} alUsar={() => poner({ transparencia: x.id })} />)}
      </ul>
      <section aria-label="A tu medida" className="grid gap-x-6 gap-y-2 rounded-2xl border border-border bg-muted/25 p-3 sm:grid-cols-2">
        <Deslizador rotulo="Opacidad" valor={Math.round((t?.opacidad ?? 0.72) * 100)} min={10} max={100} unidad=" %" alCambiar={(v) => medida(v / 100, t?.desenfoque ?? 20)} />
        <Deslizador rotulo="Desenfoque" valor={t?.desenfoque ?? 20} min={0} max={48} unidad=" px" alCambiar={(v) => medida(t?.opacidad ?? 0.72, v)} />
      </section>
      <MasMateriales {...m} />
    </div>
  );
}

function Tonos({ modo, partes, poner }: { modo: Modo } & ReturnType<typeof useMaterial>) {
  const [min, max] = modo === "oscuro" ? LUZ_OSCURA : LUZ_CLARA;
  const id = modo === "oscuro" ? partes.oscuro : partes.claro;
  const parte = (v: string): Partial<PartesMaterial> => (modo === "oscuro" ? { oscuro: v } : { claro: v });
  const t = resolverTono(modo, id) ?? { h: 230, s: 20, l: modo === "oscuro" ? 7 : 95 };
  const medida = (c: Partial<typeof t>) => { const x = { ...t, ...c }; poner(parte(idTono(modo, x.h, x.s, x.l))); };
  const lista = modo === "oscuro" ? TONOS_OSCUROS : TONOS_CLAROS;
  return (
    <section aria-label={modo === "oscuro" ? "Tonos oscuros" : "Tonos claros"} className="space-y-3">
      <h3 className="text-sm font-semibold">{modo === "oscuro" ? "En modo oscuro" : "En modo claro"}</h3>
      <ul className={REJILLA}>
        <TarjetaEstilo nombre="StarSeed" texto="El tono de siempre." enUso={id === DE_SERIE} vista={<Muestra partes={{ ...partes, ...parte(DE_SERIE) }} modo={modo} alta={false} minima={0.94} />} alUsar={() => poner(parte(DE_SERIE))} />
        {lista.map((x) => <TarjetaEstilo key={x.id} nombre={x.nombre} texto={x.descripcion} enUso={id === x.id} vista={<Muestra partes={{ ...partes, ...parte(x.id) }} modo={modo} alta={false} minima={0.94} />} alUsar={() => poner(parte(x.id))} />)}
      </ul>
      <div className="grid gap-x-6 gap-y-2 rounded-2xl border border-border bg-muted/25 p-3 sm:grid-cols-3">
        <Deslizador rotulo="Color" valor={t.h} min={0} max={359} unidad="°" alCambiar={(h) => medida({ h })} />
        <Deslizador rotulo="Intensidad" valor={t.s} min={0} max={70} unidad=" %" alCambiar={(s) => medida({ s })} />
        <Deslizador rotulo="Luz" valor={t.l} min={min} max={max} unidad=" %" alCambiar={(l) => medida({ l })} />
      </div>
    </section>
  );
}

export function PestanaTonos() {
  const m = useMaterial();
  return <div className="space-y-6"><Tonos modo="oscuro" {...m} /><Tonos modo="claro" {...m} /><MasMateriales {...m} /></div>;
}
