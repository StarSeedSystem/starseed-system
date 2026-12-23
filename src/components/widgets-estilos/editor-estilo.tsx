"use client";
/** Editor de un estilo (EST1222B): cada mando escribe un campo del dato; `normalizarEstilo` lo acota. */
import * as React from "react";
import { Minus, Plus, RotateCcw } from "lucide-react";
import { cn } from "@/lib/utils";
import { Slider } from "@/components/ui/slider";
import {
  BORDES, FORMAS_ESTILO, LETRAS, MOVIMIENTOS, normalizarEstilo, SOMBRAS, TEXTURAS, TONOS, type EstiloWidget,
} from "@/lib/widgets/estilos/modelo";
import { fuenteDe } from "@/lib/widgets/estilos/pintar";

const NOMBRES: Record<string, string> = {
  oscuro: "Oscuro", claro: "Claro",
  ninguno: "Ninguno", ninguna: "Ninguna", filo: "Filo de cristal", liso: "Liso", doble: "Doble", discontinuo: "Discontinuo", neon: "Neón", esquinas: "Esquinas",
  recta: "Recta", suave: "Suave", redonda: "Redonda", capsula: "Cápsula", hoja: "Hoja", pestana: "Pestaña",
  halo: "Halo", dura: "Dura", relieve: "Relieve",
  puntos: "Puntos", lineas: "Renglones", cuadricula: "Cuadrícula", grano: "Grano", ondas: "Ondas", estrellas: "Estrellas", hojas: "Hojas",
  hexagonos: "Hexágonos", flor: "Flor de la vida", manchas: "Acuarela", barrido: "Pantalla antigua", tramado: "Tela", vetas: "Vetas",
  sistema: "La de siempre", titular: "Titular", maquina: "Máquina", serif: "Con remates", redondeada: "Redondeada",
  respirar: "Respirar", deriva: "Deriva", destello: "Destello",
};

function Grupo({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return <fieldset className="min-w-0 space-y-2.5"><legend className="mb-2 text-[13px] font-semibold text-white">{titulo}</legend>{children}</fieldset>;
}

function Opciones<T extends string>({ etiqueta, valores, valor, onCambiar, letra }: { etiqueta: string; valores: readonly T[]; valor: T; onCambiar: (v: T) => void; letra?: boolean }) {
  return (
    <div role="radiogroup" aria-label={etiqueta} className="flex flex-wrap gap-1.5">
      {valores.map((v) => (
        <button key={v} type="button" role="radio" aria-checked={v === valor} onClick={() => onCambiar(v)} style={letra ? { fontFamily: fuenteDe(v as never) } : undefined}
          className={cn("cursor-pointer rounded-full px-3 py-1.5 text-[12.5px] outline-none transition-colors duration-200 focus-visible:ring-2 focus-visible:ring-white/80",
            v === valor ? "bg-white text-slate-950" : "bg-white/10 text-white/85 hover:bg-white/20")}>
          {NOMBRES[v] ?? v}
        </button>
      ))}
    </div>
  );
}

function Deslizador({ etiqueta, valor, min, max, paso, unidad = "", onCambiar }: { etiqueta: string; valor: number; min: number; max: number; paso: number; unidad?: string; onCambiar: (v: number) => void }) {
  const texto = unidad === "%" ? `${Math.round(valor * 100)} %` : `${Math.round(valor * 10) / 10}${unidad}`;
  return (
    <label className="grid grid-cols-[8.5rem_1fr_3.2rem] items-center gap-3 text-[12.5px] text-white/80">
      <span>{etiqueta}</span>
      <Slider aria-label={etiqueta} value={[valor]} min={min} max={max} step={paso} onValueChange={([v]) => onCambiar(v)} />
      <span className="text-right tabular-nums text-white/60">{texto}</span>
    </label>
  );
}

function Color({ etiqueta, valor, onCambiar, onQuitar }: { etiqueta: string; valor: string; onCambiar: (v: string) => void; onQuitar?: () => void }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 py-1 pl-1 pr-2.5 text-[12.5px] text-white/85">
      <input type="color" aria-label={etiqueta} value={valor} onChange={(e) => onCambiar(e.target.value)} className="size-7 cursor-pointer rounded-full border-0 bg-transparent p-0" />
      {etiqueta}
      {onQuitar && <button type="button" onClick={onQuitar} aria-label={`Quitar ${etiqueta.toLowerCase()}`} className="grid size-5 cursor-pointer place-items-center rounded-full hover:bg-white/20"><Minus aria-hidden className="size-3" /></button>}
    </span>
  );
}

export function EditorEstilo({ estilo, original, acento, onCambiar }: {
  estilo: EstiloWidget;
  /** Para «Deshacer cambios». */
  original: EstiloWidget;
  acento: string;
  onCambiar: (e: EstiloWidget) => void;
}) {
  const poner = (p: Partial<EstiloWidget>) => {
    // El nombre se deja a medio escribir; lo demás se acota al momento.
    const limpio = normalizarEstilo({ ...estilo, ...p, nombre: "x" }, estilo.id);
    if (limpio) onCambiar({ ...limpio, nombre: p.nombre ?? estilo.nombre });
  };
  const { tinte } = estilo;
  const cambiado = JSON.stringify(estilo) !== JSON.stringify(original);
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end gap-3">
        <label className="min-w-[12rem] flex-1 space-y-1 text-[12.5px] text-white/70">Nombre
          <input value={estilo.nombre} maxLength={40} onChange={(e) => poner({ nombre: e.target.value })} className="block w-full rounded-lg bg-white/10 px-3 py-2 text-[14px] text-white outline-none focus-visible:ring-2 focus-visible:ring-white/80" />
        </label>
        <button type="button" disabled={!cambiado} onClick={() => onCambiar(original)} className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-2 text-[12.5px] text-white/80 transition-colors duration-200 hover:bg-white/10 disabled:cursor-default disabled:opacity-40">
          <RotateCcw aria-hidden className="size-3.5" />Deshacer cambios
        </button>
      </div>
      <Grupo titulo="Tono y colores">
        <Opciones etiqueta="Tono" valores={TONOS} valor={estilo.tono} onCambiar={(tono) => poner({ tono })} />
        <div className="flex flex-wrap items-center gap-2">
          {estilo.fondo.map((c, i) => (
            <Color key={i} etiqueta={`Fondo ${i + 1}`} valor={c} onCambiar={(v) => poner({ fondo: estilo.fondo.map((x, j) => (j === i ? v : x)) })}
              onQuitar={estilo.fondo.length > 1 ? () => poner({ fondo: estilo.fondo.filter((_, j) => j !== i) }) : undefined} />
          ))}
          {estilo.fondo.length < 3 && (
            <button type="button" onClick={() => poner({ fondo: [...estilo.fondo, estilo.fondo[estilo.fondo.length - 1]] })} className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-white/10 px-3 py-2 text-[12.5px] text-white/85 hover:bg-white/20"><Plus aria-hidden className="size-3.5" />Color de fondo</button>
          )}
          <Color etiqueta="Acento" valor={estilo.acento ?? acento} onCambiar={(v) => poner({ acento: v })} onQuitar={estilo.acento ? () => poner({ acento: undefined }) : undefined} />
          <Color etiqueta="Segundo acento" valor={estilo.acento2 ?? estilo.acento ?? acento} onCambiar={(v) => poner({ acento2: v })} onQuitar={estilo.acento2 ? () => poner({ acento2: undefined }) : undefined} />
        </div>
        <p className="text-[12px] text-white/55">Si un fondo dejaría el texto difícil de leer, se ajusta solo hasta que se lea.</p>
      </Grupo>
      <Grupo titulo="Transparencia y luz">
        <Deslizador etiqueta="Opacidad" valor={estilo.opacidad} min={0} max={1} paso={0.05} unidad="%" onCambiar={(opacidad) => poner({ opacidad })} />
        <Deslizador etiqueta="Desenfoque" valor={estilo.desenfoque} min={0} max={40} paso={1} unidad=" px" onCambiar={(desenfoque) => poner({ desenfoque })} />
        <Deslizador etiqueta="Luz del acento" valor={estilo.luz} min={0} max={1} paso={0.05} unidad="%" onCambiar={(luz) => poner({ luz })} />
        <Deslizador etiqueta="Brillo de cristal" valor={estilo.brillo} min={0} max={1} paso={0.05} unidad="%" onCambiar={(brillo) => poner({ brillo })} />
      </Grupo>
      <Grupo titulo="Forma">
        <Opciones etiqueta="Forma" valores={FORMAS_ESTILO} valor={estilo.forma} onCambiar={(forma) => poner({ forma })} />
      </Grupo>
      <Grupo titulo="Borde">
        <Opciones etiqueta="Borde" valores={BORDES} valor={estilo.borde} onCambiar={(borde) => poner({ borde })} />
        {estilo.borde !== "ninguno" && <Deslizador etiqueta="Grosor" valor={estilo.grosor} min={1} max={4} paso={0.5} unidad=" px" onCambiar={(grosor) => poner({ grosor })} />}
      </Grupo>
      <Grupo titulo="Sombra">
        <Opciones etiqueta="Sombra" valores={SOMBRAS} valor={estilo.sombra} onCambiar={(sombra) => poner({ sombra })} />
      </Grupo>
      <Grupo titulo="Textura">
        <Opciones etiqueta="Textura" valores={TEXTURAS} valor={estilo.textura} onCambiar={(textura) => poner({ textura })} />
        {estilo.textura !== "ninguna" && <Deslizador etiqueta="Intensidad" valor={estilo.fuerzaTextura} min={0} max={1} paso={0.05} unidad="%" onCambiar={(fuerzaTextura) => poner({ fuerzaTextura })} />}
      </Grupo>
      <Grupo titulo="Letra">
        <Opciones etiqueta="Letra" valores={LETRAS} valor={estilo.letra} onCambiar={(letra) => poner({ letra })} letra />
      </Grupo>
      <Grupo titulo="Movimiento">
        <Opciones etiqueta="Movimiento" valores={MOVIMIENTOS} valor={estilo.movimiento} onCambiar={(movimiento) => poner({ movimiento })} />
      </Grupo>
      <Grupo titulo="Color del contenido">
        <Deslizador etiqueta="Saturación" valor={tinte.saturacion} min={0} max={1.8} paso={0.05} unidad="%" onCambiar={(v) => poner({ tinte: { ...tinte, saturacion: v } })} />
        <Deslizador etiqueta="Giro de color" valor={tinte.matiz} min={-180} max={180} paso={5} unidad="°" onCambiar={(v) => poner({ tinte: { ...tinte, matiz: v } })} />
        <Deslizador etiqueta="Calidez" valor={tinte.sepia} min={0} max={1} paso={0.05} unidad="%" onCambiar={(v) => poner({ tinte: { ...tinte, sepia: v } })} />
      </Grupo>
    </div>
  );
}
