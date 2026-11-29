"use client";

/**
 * AjustesSincronia — Cerebros › Almacenes: sincronía por vínculo.
 *
 * Contrato: architecture/almacenes-cerebros.md §4.
 * - Dirección (enviar, recibir, ambas), cuándo (tiempo real, al conectar,
 *   programada o a mano) y qué (carpetas, tipos, tamaños).
 * - El medio lo elige el autoenrutado: malla local, Bluetooth, internet o
 *   servidor según disponibilidad y coste.
 * - Los conflictos nunca pisan: se guardan las dos versiones y se avisa.
 * - Lo que llega de otros se acepta a mano por defecto; «aceptar sin preguntar»
 *   solo con neurona reconocida y apagado por defecto.
 */

import { useState } from "react";
import { ArrowLeftRight, Info, RefreshCw, ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import type { Cuando, Direccion, FiltroSync, ModoCopia, PlanSincronia } from "@/lib/almacenes/sincronia";

export interface AjustesSincroniaProps {
  plan: PlanSincronia;
  onChange: (plan: PlanSincronia) => void;
  /** Neurona reconocida del dueño: la única que puede activar «aceptar sin preguntar». */
  neuronaReconocida?: boolean;
  /** Nombre del medio, para nombrar el vínculo. */
  medio?: string;
  onSincronizarAhora?: () => void;
}

export const DIRECCIONES: readonly Direccion[] = ["enviar", "recibir", "ambas"];
export const CUANDOS: readonly Cuando[] = ["tiempo_real", "al_conectar", "programada", "manual"];
export const MODOS_COPIA: readonly ModoCopia[] = ["replica_congelada", "respaldo_vivo"];

export interface IntervaloSincronia {
  valor: number;
  etiqueta: string;
}

export const INTERVALOS: readonly IntervaloSincronia[] = [
  { valor: 900_000, etiqueta: "Cada 15 minutos" },
  { valor: 3_600_000, etiqueta: "Cada hora" },
  { valor: 86_400_000, etiqueta: "Cada día" },
  { valor: 604_800_000, etiqueta: "Cada semana" },
];

const ETIQUETAS_DIRECCION: Record<Direccion, string> = {
  enviar: "Enviar",
  recibir: "Recibir",
  ambas: "Enviar y recibir",
};

const ETIQUETAS_CUANDO: Record<Cuando, string> = {
  tiempo_real: "Tiempo real",
  al_conectar: "Al conectar",
  programada: "Programada",
  manual: "A mano",
};

const ETIQUETAS_MODO: Record<ModoCopia, string> = {
  replica_congelada: "Réplica congelada",
  respaldo_vivo: "Respaldo vivo",
};

export function etiquetaDireccion(direccion: Direccion): string {
  return ETIQUETAS_DIRECCION[direccion];
}

export function etiquetaCuando(cuando: Cuando): string {
  return ETIQUETAS_CUANDO[cuando];
}

export function etiquetaModoCopia(modo: ModoCopia): string {
  return ETIQUETAS_MODO[modo];
}

/** El intervalo programado se lee en español. */
export function intervaloLegible(cadaMs: number | undefined): string {
  const ms = cadaMs && cadaMs > 0 ? cadaMs : 3_600_000;
  const conocido = INTERVALOS.find((i) => i.valor === ms);
  if (conocido) return conocido.etiqueta;
  if (ms % 86_400_000 === 0) return `Cada ${ms / 86_400_000} días`;
  if (ms % 3_600_000 === 0) return `Cada ${ms / 3_600_000} horas`;
  if (ms % 60_000 === 0) return `Cada ${ms / 60_000} minutos`;
  return "Cada hora";
}

/** Una lista escrita por la persona: comas, espacios y repeticiones se limpian. */
export function parsearLista(texto: string): string[] {
  const limpio = texto
    .split(",")
    .map((x) => x.trim())
    .filter((x) => x !== "");
  return [...new Set(limpio)];
}

/** «Aceptar sin preguntar» solo con neurona reconocida y con recepción activada. */
export function puedeAceptarSinPreguntar(plan: PlanSincronia, neuronaReconocida: boolean): boolean {
  if (!neuronaReconocida) return false;
  return plan.direccion !== "enviar";
}

/** Sanea el plan según las guardas del contrato antes de entregarlo. */
export function normalizarPlan(plan: PlanSincronia, neuronaReconocida: boolean): PlanSincronia {
  const aceptar = plan.aceptarSinPreguntar === true && puedeAceptarSinPreguntar(plan, neuronaReconocida);
  const cadaMs =
    plan.cuando === "programada"
      ? plan.cadaMs && plan.cadaMs > 0
        ? Math.floor(plan.cadaMs)
        : 3_600_000
      : plan.cadaMs;
  return { ...plan, cadaMs, aceptarSinPreguntar: aceptar };
}

/** Una línea que dice qué hace este vínculo. */
export function resumenSincronia(plan: PlanSincronia): string {
  const partes = [etiquetaDireccion(plan.direccion), etiquetaCuando(plan.cuando)];
  if (plan.cuando === "programada") partes.push(intervaloLegible(plan.cadaMs));
  partes.push(etiquetaModoCopia(plan.modo));
  return partes.join(" · ");
}

/** Dos filtros son el mismo cuando coinciden carpetas, tipos y tamaño. */
export function mismoFiltro(a: FiltroSync, b: FiltroSync): boolean {
  return (
    (a.carpetas ?? []).join("|") === (b.carpetas ?? []).join("|") &&
    (a.extensiones ?? []).join("|") === (b.extensiones ?? []).join("|") &&
    (a.tamMaximo ?? 0) === (b.tamMaximo ?? 0)
  );
}

/** Un grupo de opciones excluyentes: tarjeta corta con su texto visible. */
function GrupoOpciones({
  leyenda,
  valor,
  opciones,
  onCambio,
  columnas,
}: {
  leyenda: string;
  valor: string;
  opciones: readonly { valor: string; etiqueta: string }[];
  onCambio: (valor: string) => void;
  columnas: string;
}) {
  return (
    <fieldset className="space-y-2">
      <legend className="text-xs text-white/70">{leyenda}</legend>
      <RadioGroup value={valor} onValueChange={onCambio} className={cn("grid gap-2", columnas)}>
        {opciones.map((o) => (
          <label
            key={o.valor}
            className="flex min-h-11 cursor-pointer items-center gap-2 rounded-md border border-white/10 bg-black/15 px-3 py-2 text-xs text-white/80"
          >
            <RadioGroupItem value={o.valor} aria-label={o.etiqueta} />
            <span>{o.etiqueta}</span>
          </label>
        ))}
      </RadioGroup>
    </fieldset>
  );
}

export function AjustesSincronia({
  plan,
  onChange,
  neuronaReconocida = false,
  medio,
  onSincronizarAhora,
}: AjustesSincroniaProps) {
  const [textoCarpetas, setTextoCarpetas] = useState((plan.filtro.carpetas ?? []).join(", "));
  const [textoExtensiones, setTextoExtensiones] = useState((plan.filtro.extensiones ?? []).join(", "));
  const [textoTamano, setTextoTamano] = useState(plan.filtro.tamMaximo ? String(plan.filtro.tamMaximo) : "");

  const emitir = (cambio: Partial<PlanSincronia>) => {
    onChange(normalizarPlan({ ...plan, ...cambio }, neuronaReconocida));
  };

  const filtroDesdeTexto = (carpetas: string, extensiones: string, tamano: string): FiltroSync => {
    const filtro: FiltroSync = {};
    const listaCarpetas = parsearLista(carpetas);
    const listaExtensiones = parsearLista(extensiones);
    if (listaCarpetas.length > 0) filtro.carpetas = listaCarpetas;
    if (listaExtensiones.length > 0) filtro.extensiones = listaExtensiones;
    const tam = Number(tamano);
    if (Number.isFinite(tam) && tam > 0) filtro.tamMaximo = tam;
    return filtro;
  };

  const aplicarFiltro = () => {
    const filtro = filtroDesdeTexto(textoCarpetas, textoExtensiones, textoTamano);
    if (mismoFiltro(filtro, plan.filtro)) return;
    emitir({ filtro });
  };

  const permiteAceptar = puedeAceptarSinPreguntar(plan, neuronaReconocida);

  return (
    <section aria-labelledby="titulo-sincronia" className="space-y-4">
      <div className="space-y-1">
        <h3 id="titulo-sincronia" className="flex items-center gap-2 text-sm font-medium text-violet-50">
          <ArrowLeftRight className="h-4 w-4 text-cyan-300" aria-hidden="true" />
          Sincronía
        </h3>
        <p className="text-[11px] text-white/60">
          {medio ? `Vínculo con ${medio} · ` : ""}
          {resumenSincronia(plan)}
        </p>
      </div>

      <GrupoOpciones
        leyenda="Dirección"
        valor={plan.direccion}
        opciones={DIRECCIONES.map((d) => ({ valor: d, etiqueta: etiquetaDireccion(d) }))}
        onCambio={(v) => emitir({ direccion: v as Direccion })}
        columnas="sm:grid-cols-3"
      />

      <GrupoOpciones
        leyenda="Cuándo"
        valor={plan.cuando}
        opciones={CUANDOS.map((c) => ({ valor: c, etiqueta: etiquetaCuando(c) }))}
        onCambio={(v) => emitir({ cuando: v as Cuando })}
        columnas="sm:grid-cols-2"
      />

      {plan.cuando === "programada" ? (
        <div className="space-y-1.5">
          <Label htmlFor="intervalo-sincronia" className="text-xs text-white/70">
            Cada cuánto
          </Label>
          <Select value={String(plan.cadaMs ?? 3_600_000)} onValueChange={(v) => emitir({ cadaMs: Number(v) })}>
            <SelectTrigger
              id="intervalo-sincronia"
              aria-label="Cada cuánto"
              className="cursor-pointer h-11 border-white/15 bg-black/20 text-white"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {INTERVALOS.map((i) => (
                <SelectItem key={i.valor} value={String(i.valor)} className="cursor-pointer">
                  {i.etiqueta}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      ) : null}

      <GrupoOpciones
        leyenda="Tipo de copia"
        valor={plan.modo}
        opciones={MODOS_COPIA.map((m) => ({ valor: m, etiqueta: etiquetaModoCopia(m) }))}
        onCambio={(v) => emitir({ modo: v as ModoCopia })}
        columnas="sm:grid-cols-2"
      />

      <div className="space-y-2">
        <p className="text-xs text-white/70">Qué se sincroniza</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="carpetas-sincronia" className="text-[11px] text-white/60">
              Carpetas
            </Label>
            <Input
              id="carpetas-sincronia"
              value={textoCarpetas}
              onChange={(e) => setTextoCarpetas(e.target.value)}
              onBlur={aplicarFiltro}
              placeholder="fotos, musica"
              aria-label="Carpetas que se sincronizan"
              className="h-11 text-sm"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="extensiones-sincronia" className="text-[11px] text-white/60">
              Tipos (extensiones)
            </Label>
            <Input
              id="extensiones-sincronia"
              value={textoExtensiones}
              onChange={(e) => setTextoExtensiones(e.target.value)}
              onBlur={aplicarFiltro}
              placeholder="jpg, mp4"
              aria-label="Tipos de archivo que se sincronizan"
              className="h-11 text-sm"
            />
          </div>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="tamano-sincronia" className="text-[11px] text-white/60">
            Tamaño máximo (MB)
          </Label>
          <Input
            id="tamano-sincronia"
            type="number"
            min={0}
            value={textoTamano}
            onChange={(e) => setTextoTamano(e.target.value)}
            onBlur={aplicarFiltro}
            placeholder="Sin límite"
            aria-label="Tamaño máximo que se sincroniza en megabytes"
            className="h-11 text-sm"
          />
        </div>
        <p className="text-[11px] text-white/50">Vacío = todo. El filtro se guarda al salir del campo.</p>
      </div>

      <div className="space-y-1 rounded-md border border-white/10 bg-black/15 p-3">
        <p className="flex items-center gap-2 text-xs text-white/80">
          <Info className="h-3.5 w-3.5 text-cyan-300" aria-hidden="true" />
          Medio de transporte
        </p>
        <p className="text-[11px] text-white/60">
          Autoenrutado: malla local, Bluetooth, internet o servidor, según disponibilidad y coste.
        </p>
      </div>

      <div className="flex items-start justify-between gap-3 rounded-md border border-white/10 bg-black/15 p-3">
        <div className="min-w-0 space-y-1">
          <Label htmlFor="aceptar-sincronia" className="text-xs text-white/80">
            Aceptar sin preguntar
          </Label>
          <p className="text-[11px] text-white/55">
            {permiteAceptar
              ? "Solo en esta neurona reconocida. Los conflictos siguen guardándose aparte."
              : "Apagado por defecto. Solo una neurona reconocida del dueño puede activarlo."}
          </p>
        </div>
        <Switch
          id="aceptar-sincronia"
          checked={plan.aceptarSinPreguntar}
          disabled={!permiteAceptar}
          onCheckedChange={(v) => emitir({ aceptarSinPreguntar: v })}
          aria-label="Aceptar sin preguntar"
          className="cursor-pointer"
        />
      </div>

      <div className="space-y-1 rounded-md border border-amber-500/30 bg-amber-500/10 p-3">
        <p className="flex items-center gap-2 text-xs text-amber-200">
          <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
          Conflictos
        </p>
        <p className="text-[11px] text-amber-100/90">
          Los conflictos nunca pisan: se guardan las dos versiones como variaciones y se avisa.
        </p>
      </div>

      {onSincronizarAhora ? (
        <Button type="button" size="sm" className="w-full cursor-pointer gap-1.5" onClick={onSincronizarAhora}>
          <RefreshCw className="h-4 w-4" aria-hidden="true" />
          Sincronizar ahora
        </Button>
      ) : null}
    </section>
  );
}
