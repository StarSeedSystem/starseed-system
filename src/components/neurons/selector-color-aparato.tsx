"use client";

/**
 * DIR1128H · Color de un aparato: los colores básicos de siempre y, aparte, CUALQUIER color (selector universal del
 * sistema y código `#rrggbb`). Maggasukha (28-11): «la selección del color debe ser libre con un selector de paleta de
 * color universal como opción aparte de los colores básicos predeterminados».
 * Una sola pieza para la ventana de neurona nueva y para Señales › Ajustes: antes cada sitio pintaba sus bolitas y
 * solo se podía elegir entre ocho.
 */

import { useEffect, useId, useState } from "react";
import { Palette } from "lucide-react";
import { PALETA_COLOR_PUBLICO, normalizarColor } from "@/lib/neurons/color-publico";

export interface SelectorColorAparatoProps {
  /** Color actual (`#rrggbb`); vacío si aún no hay ninguno. */
  valor: string;
  alCambiar: (color: string) => void;
  /** Nombre accesible del grupo («Color de este aparato»). */
  etiqueta: string;
  /** Cuántos colores básicos se ofrecen (por defecto, los doce de la paleta). */
  basicos?: number;
  /** Bolitas más chicas, para filas apretadas. */
  compacto?: boolean;
}

const ARCOIRIS = "conic-gradient(#e5484d, #d9a400, #46a758, #12a594, #0091ff, #8e4ec6, #d6409f, #e5484d)";

export function SelectorColorAparato({
  valor,
  alCambiar,
  etiqueta,
  basicos = PALETA_COLOR_PUBLICO.length,
  compacto = false,
}: SelectorColorAparatoProps) {
  const uid = useId();
  const actual = normalizarColor(valor) ?? "";
  const paleta = PALETA_COLOR_PUBLICO.slice(0, Math.max(1, basicos));
  const esBasico = paleta.some((c) => c.color === actual);
  const libre = Boolean(actual) && !esBasico;
  const [texto, setTexto] = useState(actual);
  // El campo de código sigue al color elegido por otra vía (bolita o selector), sin pisar lo que se está tecleando.
  useEffect(() => {
    setTexto((previo) => (normalizarColor(previo) === actual ? previo : actual));
  }, [actual]);
  const lado = compacto ? "h-5 w-5" : "h-6 w-6";
  const marcado = "scale-110 border-white ring-2 ring-white/50";

  return (
    <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label={etiqueta} data-testid="selector-color-aparato">
      {paleta.map((c) => (
        <button
          key={c.color}
          type="button"
          title={c.nombre}
          onClick={() => alCambiar(c.color)}
          aria-pressed={actual === c.color}
          className={`${lado} shrink-0 cursor-pointer rounded-full border transition-transform ${actual === c.color ? marcado : "border-white/25"}`}
          style={{ backgroundColor: c.color }}
        />
      ))}
      <label
        title="Cualquier color"
        className={`relative inline-flex ${lado} shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-full border transition-transform ${libre ? marcado : "border-white/40"}`}
        style={{ background: libre ? actual : ARCOIRIS }}
      >
        {!libre && <Palette className="h-3 w-3 text-white drop-shadow" aria-hidden />}
        <span className="sr-only">{etiqueta}: cualquier color</span>
        <input
          type="color"
          value={actual || "#0091ff"}
          onChange={(e) => alCambiar(e.target.value.toLowerCase())}
          className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
          data-testid="color-libre"
        />
      </label>
      <label htmlFor={`${uid}-hex`} className="sr-only">
        {etiqueta}: código del color
      </label>
      <input
        id={`${uid}-hex`}
        value={texto}
        onChange={(e) => {
          setTexto(e.target.value);
          const c = normalizarColor(e.target.value);
          if (c) alCambiar(c);
        }}
        placeholder="#rrggbb"
        maxLength={7}
        inputMode="text"
        autoComplete="off"
        spellCheck={false}
        aria-invalid={texto.trim() !== "" && !normalizarColor(texto)}
        className="h-6 w-[5.25rem] min-w-0 rounded-md border border-white/20 bg-black/40 px-1.5 font-mono text-[11px] text-white outline-none placeholder:text-white/35 focus:border-white/50"
        data-testid="color-codigo"
      />
    </div>
  );
}
