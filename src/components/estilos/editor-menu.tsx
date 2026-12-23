"use client";

/** Personalizar un estilo de menú (EST1222B): se parte de cualquiera, se ve al momento y se guarda como propio. */

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { normalizarEstiloMenu, type BordeMenu, type DensidadMenu, type EntradaMenu, type EsquinasMenu, type EstiloMenu, type LetraMenu, type MotivoMenu, type TiradorMenu } from "@/lib/estilos/menus/modelo";
import { ORILLAS_MENU, type OrillaMenu } from "@/lib/estilos/seleccion";
import { CampoColor, Deslizador, Opciones } from "./piezas-ui";
import { VistaMenus } from "./vista-menus";

export const NOMBRE_ORILLA: Record<OrillaMenu, string> = { zenith: "Arriba · Exocórtex", horizon: "Izquierda · Creación", logic: "Derecha · Control", anchor: "Abajo · Dock" };

const pares = <T extends string>(r: Record<T, string>) => Object.entries(r) as [T, string][];
const MOTIVOS = pares<MotivoMenu>({ ninguno: "Ninguno", constelacion: "Constelación", hojas: "Hojas", olas: "Olas", rejilla: "Rejilla", flor: "Flor de la vida", tejido: "Tejido", renglones: "Renglones", lineas: "Líneas", circuito: "Circuito", montanas: "Montañas", puntos: "Puntos", arcos: "Arcos", burbujas: "Burbujas", rombos: "Rombos", aurora: "Aurora" });
const BORDES = pares<BordeMenu>({ fino: "Fino", ninguno: "Sin borde", doble: "Doble", neon: "Neón", grabado: "Grabado", punteado: "Punteado" });
const ESQUINAS = pares<EsquinasMenu>({ suaves: "Suaves", rectas: "Rectas", amplias: "Amplias", corte: "En corte", hoja: "Hoja", arco: "Arco" });
const ENTRADAS = pares<EntradaMenu>({ deslizar: "Desliza", fundir: "Se funde", flotar: "Flota", desplegar: "Se despliega" });
const TIRADORES = pares<TiradorMenu>({ pildora: "Píldora", linea: "Línea", gema: "Gema", puntos: "Puntos", hoja: "Hoja" });
const LETRAS = pares<LetraMenu>({ sistema: "Del sistema", redonda: "Redonda", serif: "Con remates", geometrica: "Geométrica", maquina: "De máquina" });
const DENSIDADES = pares<DensidadMenu>({ compacta: "Compacta", normal: "Normal", amplia: "Amplia" });

export function EditorMenu({ base, alGuardar, alCerrar }: { base: EstiloMenu; alGuardar: (e: EstiloMenu) => void; alCerrar: () => void }) {
  const [e, setE] = useState(base);
  const poner = (c: Partial<EstiloMenu>) => setE((p) => ({ ...p, ...c }));
  // Lo que se enseña es lo que se guardaría: si el texto no se leyera sobre el fondo, ya sale corregido.
  const limpio = normalizarEstiloMenu(e) ?? normalizarEstiloMenu({ ...e, nombre: base.nombre })!;
  const corregida = limpio.tinta !== e.tinta;

  return (
    <section aria-label={`Personalizar ${base.nombre}`} className="grid gap-4 rounded-2xl border border-primary/50 bg-muted/25 p-3 md:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
      <div className="space-y-3 md:sticky md:top-0 md:self-start">
        <VistaMenus estilo={limpio} />
        <div className="space-y-1"><Label htmlFor="nombre-menu" className="text-xs">Nombre</Label><Input id="nombre-menu" value={e.nombre} maxLength={40} onChange={(x) => poner({ nombre: x.target.value })} className="h-11" /></div>
        {corregida && <p role="status" className="text-xs text-muted-foreground">Ese color de texto no se leería sobre el fondo, así que se usa uno que sí.</p>}
        <div className="flex flex-wrap gap-2">
          <Button type="button" disabled={!e.nombre.trim()} onClick={() => alGuardar(limpio)} className="min-h-11 cursor-pointer">Guardar y usar</Button>
          <Button type="button" variant="ghost" onClick={alCerrar} className="min-h-11 cursor-pointer">Cancelar</Button>
        </div>
      </div>
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-2">
          <CampoColor rotulo="Fondo, inicio" valor={e.fondo.desde} alCambiar={(desde) => poner({ fondo: { ...e.fondo, desde } })} />
          <CampoColor rotulo="Fondo, final" valor={e.fondo.hasta} alCambiar={(hasta) => poner({ fondo: { ...e.fondo, hasta } })} />
          <CampoColor rotulo="Texto" valor={e.tinta} alCambiar={(tinta) => poner({ tinta })} />
          {ORILLAS_MENU.map((o) => <CampoColor key={o} rotulo={NOMBRE_ORILLA[o]} valor={e.acentos[o]} alCambiar={(c) => poner({ acentos: { ...e.acentos, [o]: c } })} />)}
        </div>
        <Deslizador rotulo="Opacidad" valor={Math.round(e.opacidad * 100)} min={55} max={100} unidad=" %" alCambiar={(v) => poner({ opacidad: v / 100 })} />
        <Deslizador rotulo="Desenfoque del fondo" valor={e.desenfoque} min={0} max={48} unidad=" px" alCambiar={(desenfoque) => poner({ desenfoque })} />
        <Deslizador rotulo="Luz de color" valor={Math.round(e.brillo * 100)} min={0} max={100} unidad=" %" alCambiar={(v) => poner({ brillo: v / 100 })} />
        <div className="space-y-2">
          <p className="text-xs text-muted-foreground">Dibujo de cada menú</p>
          <div className="grid gap-2 sm:grid-cols-2">
            {ORILLAS_MENU.map((o) => (
              <label key={o} className="space-y-1 text-xs"><span>{NOMBRE_ORILLA[o]}</span>
                <select value={e.motivos[o]} onChange={(x) => poner({ motivos: { ...e.motivos, [o]: x.target.value as MotivoMenu } })} className="h-11 w-full cursor-pointer rounded-full border border-input bg-background px-4 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                  {MOTIVOS.map(([id, t]) => <option key={id} value={id}>{t}</option>)}
                </select></label>
            ))}
          </div>
          <Deslizador rotulo="Presencia del dibujo" valor={Math.round(e.fuerzaMotivo * 100)} min={0} max={100} unidad=" %" alCambiar={(v) => poner({ fuerzaMotivo: v / 100 })} />
        </div>
        <Opciones rotulo="Borde" valor={e.borde} opciones={BORDES} alElegir={(borde) => poner({ borde })} />
        <Opciones rotulo="Esquinas" valor={e.esquinas} opciones={ESQUINAS} alElegir={(esquinas) => poner({ esquinas })} />
        <Opciones rotulo="Cómo entra el menú" valor={e.entrada} opciones={ENTRADAS} alElegir={(entrada) => poner({ entrada })} />
        <Opciones rotulo="Tirador del borde" valor={e.tirador} opciones={TIRADORES} alElegir={(tirador) => poner({ tirador })} />
        <Opciones rotulo="Letra" valor={e.letra} opciones={LETRAS} alElegir={(letra) => poner({ letra })} />
        <Opciones rotulo="Espacio entre bloques" valor={e.densidad} opciones={DENSIDADES} alElegir={(densidad) => poner({ densidad })} />
      </div>
    </section>
  );
}
