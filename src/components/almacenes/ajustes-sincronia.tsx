"use client";

/**
 * AjustesSincronia — Cerebros › Almacenes: ajustes de sincronía por vínculo.
 * Contrato: architecture/almacenes-cerebros.md §4 y la petición del 25-11.
 *
 * Reglas que no se quitan:
 * - Lo que llega de otros se acepta a mano; «aceptar sin preguntar» solo con
 *   neurona reconocida y apagado por defecto.
 * - Los conflictos se guardan como variaciones y nunca pisan.
 * - Nada se borra sin confirmación local.
 */

import { useId, type ReactNode } from "react";
import { RefreshCw, ShieldCheck } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import type {
  Cuando,
  Direccion,
  FiltroSync,
  ModoCopia,
  PlanSincronia,
} from "@/lib/almacenes/sincronia";

export interface AjustesSincroniaProps {
  plan: PlanSincronia;
  onPlan: (plan: PlanSincronia) => void;
  /** Solo una neurona reconocida del dueño puede aceptar sin preguntar. */
  neuronaReconocida?: boolean;
}

export const DIRECCIONES: { id: Direccion; etiqueta: string }[] = [
  { id: "ambas", etiqueta: "Ambas direcciones" },
  { id: "enviar", etiqueta: "Solo enviar" },
  { id: "recibir", etiqueta: "Solo recibir" },
];

export const CUANDOS: { id: Cuando; etiqueta: string }[] = [
  { id: "tiempo_real", etiqueta: "Tiempo real" },
  { id: "al_conectar", etiqueta: "Al conectarse" },
  { id: "programada", etiqueta: "Programada" },
  { id: "manual", etiqueta: "A mano" },
];

export const MODOS_COPIA: { id: ModoCopia; etiqueta: string }[] = [
  { id: "respaldo_vivo", etiqueta: "Respaldo vivo" },
  { id: "replica_congelada", etiqueta: "Réplica congelada" },
];

function etiqueta<T extends string>(opciones: { id: T; etiqueta: string }[], valor: T): string {
  return opciones.find((o) => o.id === valor)?.etiqueta ?? valor;
}

export function etiquetaDireccion(direccion: Direccion): string {
  return etiqueta(DIRECCIONES, direccion);
}

export function etiquetaCuando(cuando: Cuando): string {
  return etiqueta(CUANDOS, cuando);
}

export function etiquetaModoCopia(modo: ModoCopia): string {
  return etiqueta(MODOS_COPIA, modo);
}

/** Intervalo de una sincronía programada, en unidades legibles. */
export function intervaloLegible(ms?: number): string {
  const total = ms ?? 3_600_000;
  if (total >= 86_400_000) {
    const dias = Math.round(total / 86_400_000);
    return dias === 1 ? "Cada 1 día" : `Cada ${dias} días`;
  }
  if (total >= 3_600_000) {
    const horas = Math.round(total / 3_600_000);
    return horas === 1 ? "Cada 1 h" : `Cada ${horas} h`;
  }
  const minutos = Math.max(1, Math.round(total / 60_000));
  return minutos === 1 ? "Cada 1 min" : `Cada ${minutos} min`;
}

/** Convierte «fotos, música» o «.JPG, png» en una lista limpia y sin repetidos. */
export function normalizarLista(texto: string): string[] | undefined {
  const lista = texto
    .split(",")
    .map((x) => x.trim().replace(/^\./, "").toLowerCase())
    .filter(Boolean);
  const unica = Array.from(new Set(lista));
  return unica.length ? unica : undefined;
}

/** Resumen breve del filtro para leerlo de un vistazo. */
export function resumenFiltro(filtro: FiltroSync): string {
  const partes: string[] = [];
  if (filtro.carpetas?.length) {
    partes.push(`${filtro.carpetas.length} ${filtro.carpetas.length === 1 ? "carpeta" : "carpetas"}`);
  }
  if (filtro.extensiones?.length) {
    partes.push(`${filtro.extensiones.length} ${filtro.extensiones.length === 1 ? "tipo" : "tipos"}`);
  }
  if (filtro.tamMaximo) {
    partes.push(`≤ ${Math.round(filtro.tamMaximo / 1_048_576)} MB`);
  }
  return partes.length ? partes.join(" · ") : "Todo";
}

/** Fusiona un cambio de filtro y quita lo vacío para no guardar ruido. */
export function conFiltro(plan: PlanSincronia, parcial: Partial<FiltroSync>): PlanSincronia {
  const filtro: FiltroSync = { ...plan.filtro, ...parcial };
  if (!filtro.carpetas?.length) delete filtro.carpetas;
  if (!filtro.extensiones?.length) delete filtro.extensiones;
  if (filtro.tamMaximo === undefined) delete filtro.tamMaximo;
  return { ...plan, filtro };
}

/** Guarda dura: sin neurona reconocida el plan nunca acepta sin preguntar. */
export function conAceptarSinPreguntar(
  plan: PlanSincronia,
  activo: boolean,
  neuronaReconocida: boolean,
): PlanSincronia {
  return { ...plan, aceptarSinPreguntar: activo && neuronaReconocida };
}

function Campo({
  label,
  htmlFor,
  children,
}: {
  label: string;
  htmlFor: string;
  children: ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={htmlFor} className="text-xs text-white/70">
        {label}
      </Label>
      {children}
    </div>
  );
}

export function AjustesSincronia({
  plan,
  onPlan,
  neuronaReconocida = false,
}: AjustesSincroniaProps) {
  const id = useId();
  const programada = plan.cuando === "programada";
  const minutos = plan.cadaMs ? Math.max(1, Math.round(plan.cadaMs / 60_000)) : "";
  const tamMb = plan.filtro.tamMaximo ? Math.round(plan.filtro.tamMaximo / 1_048_576) : "";
  const campoClase = "border-white/15 bg-black/20 text-white placeholder:text-white/30";

  return (
    <div className="space-y-3" aria-label="Ajustes de sincronía">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-sm font-medium text-violet-50">
          <RefreshCw className="h-4 w-4 text-cyan-300" aria-hidden="true" />
          Sincronía
        </div>
        <span className="text-[11px] text-white/50">{resumenFiltro(plan.filtro)}</span>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <Campo label="Dirección" htmlFor={`${id}-direccion`}>
          <Select
            value={plan.direccion}
            onValueChange={(v) => onPlan({ ...plan, direccion: v as Direccion })}
          >
            <SelectTrigger
              id={`${id}-direccion`}
              className={`cursor-pointer ${campoClase}`}
              aria-label="Dirección de la sincronía"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {DIRECCIONES.map((o) => (
                <SelectItem key={o.id} value={o.id} className="cursor-pointer">
                  {o.etiqueta}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Campo>

        <Campo label="Cuándo" htmlFor={`${id}-cuando`}>
          <Select
            value={plan.cuando}
            onValueChange={(v) => onPlan({ ...plan, cuando: v as Cuando })}
          >
            <SelectTrigger
              id={`${id}-cuando`}
              className={`cursor-pointer ${campoClase}`}
              aria-label="Cuándo sincronizar"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {CUANDOS.map((o) => (
                <SelectItem key={o.id} value={o.id} className="cursor-pointer">
                  {o.etiqueta}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Campo>

        <Campo label="Modo" htmlFor={`${id}-modo`}>
          <Select
            value={plan.modo}
            onValueChange={(v) => onPlan({ ...plan, modo: v as ModoCopia })}
          >
            <SelectTrigger
              id={`${id}-modo`}
              className={`cursor-pointer ${campoClase}`}
              aria-label="Modo de copia"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {MODOS_COPIA.map((o) => (
                <SelectItem key={o.id} value={o.id} className="cursor-pointer">
                  {o.etiqueta}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Campo>
      </div>

      {programada ? (
        <Campo label="Cada cuántos minutos" htmlFor={`${id}-cada`}>
          <Input
            id={`${id}-cada`}
            type="number"
            min={1}
            inputMode="numeric"
            placeholder="60"
            value={minutos}
            onChange={(e) =>
              onPlan({
                ...plan,
                cadaMs: Math.max(1, Number(e.target.value) || 1) * 60_000,
              })
            }
            className={campoClase}
          />
        </Campo>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-3">
        <Campo label="Carpetas" htmlFor={`${id}-carpetas`}>
          <Input
            id={`${id}-carpetas`}
            placeholder="fotos, música"
            value={(plan.filtro.carpetas ?? []).join(", ")}
            onChange={(e) => onPlan(conFiltro(plan, { carpetas: normalizarLista(e.target.value) }))}
            className={campoClase}
          />
        </Campo>

        <Campo label="Extensiones" htmlFor={`${id}-extensiones`}>
          <Input
            id={`${id}-extensiones`}
            placeholder="jpg, png, pdf"
            value={(plan.filtro.extensiones ?? []).join(", ")}
            onChange={(e) =>
              onPlan(conFiltro(plan, { extensiones: normalizarLista(e.target.value) }))
            }
            className={campoClase}
          />
        </Campo>

        <Campo label="Tamaño máximo (MB)" htmlFor={`${id}-tam`}>
          <Input
            id={`${id}-tam`}
            type="number"
            min={0}
            inputMode="numeric"
            placeholder="Sin límite"
            value={tamMb}
            onChange={(e) => {
              const mb = Number(e.target.value);
              onPlan(conFiltro(plan, { tamMaximo: mb > 0 ? mb * 1_048_576 : undefined }));
            }}
            className={campoClase}
          />
        </Campo>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-white/10 bg-black/15 px-3 py-2">
        <div className="min-w-0">
          <p className="text-xs text-white/80">Aceptar sin preguntar</p>
          <p className="text-[11px] text-white/45">
            Solo neuronas reconocidas del dueño. Apagado por defecto.
          </p>
        </div>
        <Switch
          checked={plan.aceptarSinPreguntar}
          disabled={!neuronaReconocida}
          onCheckedChange={(v) => onPlan(conAceptarSinPreguntar(plan, v, neuronaReconocida))}
          aria-label="Aceptar sin preguntar"
          className="cursor-pointer"
        />
      </div>

      <p className="flex items-start gap-2 text-[11px] text-white/50">
        <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-300" aria-hidden="true" />
        Los conflictos se guardan como variaciones y nunca pisan; nada se borra sin tu
        confirmación local.
      </p>
    </div>
  );
}
