"use client";

/** «Estilos» → Menús (EST1222B): elegir, personalizar, crear, instalar y compartir el estilo de cada menú. */

import { useState } from "react";
import { Pencil, Share2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useAppearance } from "@/context/appearance-context";
import { ESTILOS_MENU, estiloMenuDeSerie } from "@/lib/estilos/menus/catalogo";
import type { EstiloMenu } from "@/lib/estilos/menus/modelo";
import { borrarMenuPropio, guardarMenuPropio, idPropio, resolverEstiloMenu, useMenusPropios } from "@/lib/estilos/menus/propios";
import { cambioDeMenu, estiloDeMenu, type OrillaMenu } from "@/lib/estilos/seleccion";
import { Coleccion, ImportarEstilo } from "./coleccion";
import { CompartirPieza } from "./compartir-pieza";
import { CrearConAstraura } from "./crear-con-astraura";
import { EditorMenu, NOMBRE_ORILLA } from "./editor-menu";
import { Aviso, Opciones, REJILLA, TarjetaEstilo } from "./piezas-ui";
import { VistaMenus } from "./vista-menus";

type Donde = "todos" | OrillaMenu;
type Origen = "serie" | "mios" | "biblioteca" | "libreria";
const DONDE: [Donde, string][] = [["todos", "Los cuatro"], ...(Object.entries(NOMBRE_ORILLA) as [OrillaMenu, string][])];
const ORIGENES: [Origen, string][] = [["serie", "De serie"], ["mios", "Míos"], ["biblioteca", "Mi Biblioteca"], ["libreria", "Librería"]];

export function PestanaMenus() {
  const { config, updateConfig } = useAppearance();
  const propios = useMenusPropios();
  const [donde, setDonde] = useState<Donde>("todos");
  const [origen, setOrigen] = useState<Origen>("serie");
  const [editando, setEditando] = useState<EstiloMenu | null>(null);
  const [compartiendo, setCompartiendo] = useState<EstiloMenu | null>(null);
  const [propuestas, setPropuestas] = useState<EstiloMenu[]>([]);
  const [vuelta, setVuelta] = useState(0);

  const menus = config.estilos?.menus;
  const mezclados = donde === "todos" && Object.keys(menus?.porOrilla ?? {}).some((o) => menus?.porOrilla?.[o as OrillaMenu]);
  const actual = donde === "todos" ? (mezclados ? undefined : resolverEstiloMenu(menus?.todos, propios)) : resolverEstiloMenu(estiloDeMenu(config.estilos, donde), propios);
  const orilla = donde === "todos" ? undefined : donde;

  const usar = (e: EstiloMenu | null): boolean => {
    // Lo que no es de serie se instala al usarlo; así sigue ahí aunque se quite de la Biblioteca.
    const listo = e && !estiloMenuDeSerie(e.id) ? guardarMenuPropio(e) : e;
    if (e && !listo) { toast.error("Ya tienes 40 estilos propios. Borra alguno en «Míos»."); return false; }
    updateConfig(cambioDeMenu(donde, listo?.id ?? null));
    return true;
  };

  const tarjeta = (e: EstiloMenu, clave = e.id) => (
    <TarjetaEstilo
      key={clave} nombre={e.nombre} texto={e.caracter} pie={e.autor && `De ${e.autor}`} enUso={actual?.id === e.id}
      vista={<VistaMenus estilo={e} orilla={orilla} />} alUsar={() => usar(e)}
      acciones={<>
        <Button type="button" variant="ghost" size="sm" onClick={() => { setCompartiendo(null); setEditando(e); }} className="min-h-11 cursor-pointer"><Pencil aria-hidden /> Personalizar</Button>
        <Button type="button" variant="ghost" size="sm" onClick={() => { setEditando(null); setCompartiendo(e); }} className="min-h-11 cursor-pointer"><Share2 aria-hidden /> Compartir</Button>
        {propios.some((p) => p.id === e.id) && origen === "mios" && (
          <Button type="button" variant="ghost" size="sm" onClick={() => { borrarMenuPropio(e.id); toast.success(`«${e.nombre}» borrado`, { action: { label: "Deshacer", onClick: () => guardarMenuPropio(e) } }); }} className="min-h-11 cursor-pointer"><Trash2 aria-hidden /> Borrar</Button>
        )}
      </>}
    />
  );

  return (
    <div className="space-y-4">
      <Opciones rotulo="Qué menú cambias" valor={donde} opciones={DONDE} alElegir={setDonde} />
      {mezclados && <p className="text-xs text-muted-foreground">Ahora cada menú lleva su propio estilo. Si eliges uno aquí, lo llevarán los cuatro.</p>}
      {editando && <EditorMenu key={editando.id} base={estiloMenuDeSerie(editando.id) ? { ...editando, id: idPropio(), nombre: `${editando.nombre} mío`, autor: undefined } : editando} alCerrar={() => setEditando(null)} alGuardar={(e) => { if (usar(e)) { setEditando(null); setOrigen("mios"); } }} />}
      {compartiendo && <CompartirPieza key={compartiendo.id} pieza={{ area: "menus", estilo: compartiendo }} alGuardar={() => setVuelta((n) => n + 1)} alCerrar={() => setCompartiendo(null)} />}
      <Opciones rotulo="De dónde" visible={false} valor={origen} opciones={ORIGENES} alElegir={setOrigen} />
      {origen === "serie" && (
        <ul className={REJILLA}>
          <TarjetaEstilo nombre="StarSeed" texto="El diseño de siempre." enUso={actual === null} vista={<VistaMenus estilo={null} orilla={orilla} />} alUsar={() => usar(null)} />
          {ESTILOS_MENU.map((e) => tarjeta(e))}
        </ul>
      )}
      {origen === "mios" && (propios.length ? <ul className={REJILLA}>{propios.map((e) => tarjeta(e))}</ul> : <Aviso>Aquí quedan los que personalices, instales o crees con Astraura.</Aviso>)}
      {(origen === "biblioteca" || origen === "libreria") && <Coleccion key={`${origen}${vuelta}`} area="menus" origen={origen} pintar={({ id, pieza }) => (pieza.area === "menus" ? tarjeta(pieza.estilo, id) : null)} />}
      <CrearConAstraura area="menus" alProponer={(l) => setPropuestas(l.flatMap((p) => (p.area === "menus" ? [p.estilo] : [])))} />
      {propuestas.length > 0 && <ul className={REJILLA}>{propuestas.map((e) => tarjeta(e))}</ul>}
      <ImportarEstilo alImportar={(p) => {
        if (p.area !== "menus") { toast.error("Ese archivo es de transparencia y tonos: impórtalo en esas pestañas."); return; }
        const e = guardarMenuPropio(p.estilo);
        if (e) { setOrigen("mios"); toast.success(`«${e.nombre}» instalado en «Míos»`); } else toast.error("Ya tienes 40 estilos propios. Borra alguno en «Míos».");
      }} />
    </div>
  );
}
