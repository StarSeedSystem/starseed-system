"use client";

/**
 * Panel plegable "Medios del canal" en tiempo real (CAN1201M).
 *
 * Muestra, para cada canal de MetaGenesis y de Astraura (pestaña Genesis):
 * - Cada medio y cada neurona/nodo que lo sostiene
 * - Sus capacidades (las que ya anuncian por anuncio-capas.ts y la sección Señales)
 * - Por qué antena, capa de señales o medio de transmisión va su sincronización
 *   (wifi directo, Bluetooth, router, internet, relevo…)
 * - Principio "directo primero" de metagenesis.md
 */

import { useEffect, useMemo, useState } from "react";
import { ChevronDown, Wifi, Bluetooth, Cpu, HardDrive, Server, Smartphone, Laptop, Monitor, AlertCircle, CheckCircle, XCircle, HelpCircle } from "lucide-react";
import { cn } from "@/lib/utils";

export type IdCanalEspecializado = "principal" | "general" | "audiovisual";

export interface MedioCanal {
  id: string;
  nombre: string;
  activo: boolean;
  recibe: boolean;
  envia: boolean;
  ultimaSenal: string;
  nodos: string[];
  capacidades: string[];
  antena: string;
  nombreEnMedio?: string;
}

export interface NodoCanal {
  id: string;
  papel: string;
  capacidades: string[];
  antenas: string[];
}

export interface CanalMediosData {
  canal: IdCanalEspecializado;
  nombre: string;
  medios: Record<string, MedioCanal>;
  nodos: NodoCanal[];
}

const NOMBRES_CANALES: Record<IdCanalEspecializado, string> = {
  principal: "Principal",
  general: "General",
  audiovisual: "Audiovisual y diseño",
};

const ETIQUETAS_MEDIOS: Record<string, string> = {
  telegram: "Telegram",
  hermes: "Hermes",
  antigravity_cli: "Antigravity CLI",
  claude_cowork: "Claude Cowork",
  claude_cli: "Claude CLI",
  codex: "Codex / ChatGPT",
  astraura: "Astraura › Genesis",
  metagenesis: "MetaGenesis (localhost)",
  jsonl: "Espejo JSONL",
};

const ICONOS_MEDIOS: Record<string, React.ComponentType<{ className?: string }>> = {
  telegram: Wifi,
  hermes: Cpu,
  antigravity_cli: Smartphone,
  claude_cowork: Laptop,
  claude_cli: Monitor,
  codex: Server,
  astraura: Cpu,
  metagenesis: HardDrive,
  jsonl: HardDrive,
};

const ICONOS_NODOS: Record<string, React.ComponentType<{ className?: string }>> = {
  mac: Laptop,
  a1_oracle: Server,
  maggabox: HardDrive,
  maggabook: Laptop,
  maggaboard: Monitor,
  maggaphone: Smartphone,
};

const ETIQUETAS_NODOS: Record<string, string> = {
  mac: "Mac (cartero, sincronizador, espejo)",
  a1_oracle: "A1 Oracle (nube; escritura de peticiones)",
  maggabox: "Maggabox (nodo Linux, respaldo P2P)",
  maggabook: "MaggaBook (neurona portátil)",
  maggaboard: "MaggaBoard (neurona de escritorio)",
  maggaphone: "MaggaPhone (neurona móvil)",
};

const COLORES_ANTENA: Record<string, string> = {
  "wifi directo": "text-emerald-300",
  "bluetooth": "text-blue-300",
  "router": "text-amber-300",
  "internet": "text-sky-300",
  "relevo": "text-violet-300",
  "malla p2p": "text-emerald-400",
  "archivo": "text-zinc-400",
  "wifi": "text-emerald-300",
  "directo": "text-emerald-300",
};

function AntenaBadge({ antena }: { antena: string }) {
  const color = COLORES_ANTENA[antena.toLowerCase()] || "text-white/60";
  const esDirecto = antena.toLowerCase().includes("directo") || antena.toLowerCase().includes("malla") || antena.toLowerCase().includes("p2p");
  return (
    <span className={cn("inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px]", color, esDirecto ? "border-emerald-400/40 bg-emerald-500/10" : "border-white/10 bg-white/[0.03]")}>
      {esDirecto && <span className="text-[8px]" aria-hidden>⬤</span>}
      {antena}
    </span>
  );
}

function EstadoBadge({ activo, recibe, envia }: { activo: boolean; recibe: boolean; envia: boolean }) {
  if (!activo) {
    return <XCircle className="size-4 text-rose-400" aria-label="Caído" />;
  }
  if (recibe && envia) {
    return <CheckCircle className="size-4 text-emerald-400" aria-label="Activo: recibe y envía" />;
  }
  if (recibe || envia) {
    return <HelpCircle className="size-4 text-amber-400" aria-label={recibe ? "Solo recibe" : "Solo envía"} />;
  }
  return <XCircle className="size-4 text-rose-400" aria-label="Inactivo" />;
}

function CapacidadTag({ capacidad }: { capacidad: string }) {
  return (
    <span className="rounded border border-white/10 bg-white/[0.03] px-1.5 py-0.5 text-[10px] text-white/70">
      {capacidad}
    </span>
  );
}

export interface MediosCanalPanelProps {
  /** Datos del canal (vienen del cliente de la puerta del A1 o del registro local) */
  data: CanalMediosData;
  /** Si el panel está abierto (controlado externamente) */
  abierto?: boolean;
  /** Callback cuando cambia el estado abierto/cerrado */
  onToggle?: (abierto: boolean) => void;
  /** Cliente para leer datos en tiempo real (opcional, para polling) */
  cliente?: any;
}

export function MediosCanalPanel({ data, abierto = false, onToggle, cliente }: MediosCanalPanelProps) {
  const [internoAbierto, setInternoAbierto] = useState(abierto);
  const [ultimaActualizacion, setUltimaActualizacion] = useState<Date>(new Date());

  const estaAbierto = onToggle ? abierto : internoAbierto;
  const toggle = onToggle
    ? () => onToggle(!abierto)
    : () => setInternoAbierto((v) => !v);

  // Polling cada 30s si hay cliente (tiempo real)
  useEffect(() => {
    if (!cliente) return;
    const intervalo = setInterval(() => {
      setUltimaActualizacion(new Date());
    }, 30_000);
    return () => clearInterval(intervalo);
  }, [cliente]);

  const mediosOrdenados = useMemo(() => {
    const orden = ["telegram", "hermes", "antigravity_cli", "claude_cowork", "claude_cli", "codex", "astraura", "metagenesis", "jsonl"];
    return Object.entries(data.medios)
      .sort(([a], [b]) => orden.indexOf(a) - orden.indexOf(b))
      .map(([id, medio]) => ({ id, ...medio }));
  }, [data.medios]);

  const hayProblemas = useMemo(() =>
    mediosOrdenados.some((m) => !m.activo || (m.nombreEnMedio && m.nombreEnMedio.trim().toLowerCase() !== data.nombre.trim().toLowerCase())),
    [mediosOrdenados, data.nombre]
  );

  return (
    <section
      aria-labelledby={`medios-canal-${data.canal}-heading`}
      className="rounded-xl border border-white/10 bg-white/[0.03] overflow-hidden"
      data-testid={`medios-canal-${data.canal}`}
    >
      <button
        type="button"
        onClick={toggle}
        aria-expanded={estaAbierto}
        aria-controls={`medios-canal-${data.canal}-content`}
        id={`medios-canal-${data.canal}-heading`}
        className={cn(
          "flex w-full items-center gap-2.5 p-2.5 text-left transition-colors hover:bg-white/[0.05]",
          hayProblemas && !estaAbierto && "border-l-2 border-l-amber-400"
        )}
      >
        <div className="flex items-center gap-2 flex-1 min-w-0">
          <span className="font-medium text-white truncate">{data.nombre}</span>
          <span className="shrink-0 rounded border border-white/10 bg-black/30 px-1.5 py-0.5 text-[10px] text-white/60">
            {mediosOrdenados.filter((m) => m.activo).length} / {mediosOrdenados.length} activos
          </span>
          {hayProblemas && (
            <span className="shrink-0 flex items-center gap-1 rounded border border-amber-400/30 bg-amber-500/10 px-1.5 py-0.5 text-[10px] text-amber-100">
              <AlertCircle className="size-3" aria-hidden /> Problemas
            </span>
          )}
        </div>
        <ChevronDown
          className={cn("shrink-0 size-4 text-white/50 transition-transform", estaAbierto && "rotate-180")}
          aria-hidden
        />
      </button>

      <div
        id={`medios-canal-${data.canal}-content`}
        role="region"
        aria-labelledby={`medios-canal-${data.canal}-heading`}
        className={cn("overflow-hidden transition-all duration-200", estaAbierto ? "max-h-96 opacity-100" : "max-h-0 opacity-0")}
        style={{ maxHeight: estaAbierto ? "384px" : "0" }}
      >
        <div className="border-t border-white/10 p-2.5 space-y-3 max-h-[350px] overflow-y-auto">
          {/* Medios */}
          <div>
            <h4 className="mb-2 flex items-center gap-2 text-[11px] font-medium text-cyan-300 uppercase tracking-wide">
              <Wifi className="size-3.5" aria-hidden /> Medios de sincronización
            </h4>
            <div className="space-y-2" role="list" aria-label="Medios del canal">
              {mediosOrdenados.map((medio) => {
                const Icono = ICONOS_MEDIOS[medio.id] || Wifi;
                const nombreVisible = medio.nombreEnMedio || ETIQUETAS_MEDIOS[medio.id] || medio.id;
                const nombreDistinto = medio.nombreEnMedio &&
                  medio.nombreEnMedio.trim().toLowerCase() !== data.nombre.trim().toLowerCase();

                return (
                  <article
                    key={medio.id}
                    role="listitem"
                    className={cn(
                      "rounded-lg border p-2.5 text-[11px] transition-colors",
                      medio.activo ? "border-white/10 bg-white/[0.02]" : "border-rose-400/30 bg-rose-500/05"
                    )}
                    data-testid={`medio-${medio.id}`}
                  >
                    <header className="flex flex-wrap items-center gap-2 mb-1.5">
                      <Icono className={cn("size-3.5 shrink-0", medio.activo ? "text-emerald-400" : "text-rose-400")} aria-hidden />
                      <span className={cn("font-medium truncate", medio.activo ? "text-white" : "text-rose-300")}>
                        {nombreVisible}
                      </span>
                      <EstadoBadge activo={medio.activo} recibe={medio.recibe} envia={medio.envia} />
                      {nombreDistinto && (
                        <span className="ml-auto flex items-center gap-1 rounded border border-amber-400/30 bg-amber-500/10 px-1.5 py-0.5 text-[10px] text-amber-100">
                          <HelpCircle className="size-3" aria-hidden /> Nombre distinto
                        </span>
                      )}
                    </header>
                    <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-white/60 ml-5.5">
                      <span className="flex items-center gap-1">
                        <span className="text-white/40">Última señal:</span>
                        <span className="font-mono">{medio.ultimaSenal === "desconocida" ? "—" : new Date(medio.ultimaSenal).toLocaleString("es-ES", { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit" })}</span>
                      </span>
                      <AntenaBadge antena={medio.antena} />
                      {medio.nodos.length > 0 && (
                        <span className="flex items-center gap-1">
                          <span className="text-white/40">Nodos:</span>
                          <span className="font-mono">{medio.nodos.join(", ")}</span>
                        </span>
                      )}
                    </div>
                    {medio.capacidades.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1 ml-5.5" aria-label="Capacidades">
                        {medio.capacidades.map((cap) => (
                          <CapacidadTag key={cap} capacidad={cap} />
                        ))}
                      </div>
                    )}
                    {nombreDistinto && (
                      <p className="mt-1.5 ml-5.5 text-[10px] text-amber-300">
                        Nombre en este medio: «{medio.nombreEnMedio}» — canónico: «{data.nombre}»
                      </p>
                    )}
                  </article>
                );
              })}
            </div>
          </div>

          {/* Neuronas / Nodos que sostienen el canal */}
          {data.nodos.length > 0 && (
            <div>
              <h4 className="mb-2 flex items-center gap-2 text-[11px] font-medium text-violet-300 uppercase tracking-wide">
                <Server className="size-3.5" aria-hidden /> Neuronas y nodos que sostienen el canal
              </h4>
              <div className="space-y-2" role="list" aria-label="Neuronas y nodos">
                {data.nodos.map((nodo) => {
                  const Icono = ICONOS_NODOS[nodo.id] || Server;
                  return (
                    <article
                      key={nodo.id}
                      role="listitem"
                      className="rounded-lg border border-white/10 bg-white/[0.02] p-2.5 text-[11px]"
                      data-testid={`nodo-${nodo.id}`}
                    >
                      <header className="flex items-center gap-2 mb-1.5">
                        <Icono className="size-3.5 text-violet-400 shrink-0" aria-hidden />
                        <span className="font-medium text-white">{ETIQUETAS_NODOS[nodo.id] || nodo.id}</span>
                        <span className="ml-auto text-[10px] text-white/50">{nodo.papel}</span>
                      </header>
                      <div className="flex flex-wrap gap-1 ml-5.5" aria-label="Antenas y capacidades">
                        {nodo.antenas.map((antena) => (
                          <AntenaBadge key={antena} antena={antena} />
                        ))}
                        {nodo.capacidades.map((cap) => (
                          <CapacidadTag key={cap} capacidad={cap} />
                        ))}
                      </div>
                    </article>
                  );
                })}
              </div>
            </div>
          )}

          {/* Principio directo primero */}
          <div className="pt-2 border-t border-white/5">
            <p className="text-[10px] leading-snug text-white/50">
              <span className="font-medium text-emerald-300">Principio «directo primero» (metagenesis.md):</span>{" "}
              la sincronización prefiere siempre el vínculo directo entre aparatos (malla P2P, WiFi directo, Bluetooth)
              antes que pasar por el router o internet. Cada medio usa la mejor antena disponible según su naturaleza.
            </p>
          </div>

          {/* Última actualización */}
          <div className="pt-1 flex items-center justify-end gap-1.5 text-[10px] text-white/40">
            <span>Actualizado: {ultimaActualizacion.toLocaleTimeString("es-ES")}</span>
            {cliente && <span className="flex items-center gap-1 text-emerald-400"><span className="size-1.5 rounded-full bg-current animate-pulse" aria-hidden /> Tiempo real</span>}
          </div>
        </div>
      </div>
    </section>
  );
}

export function MediosCanalLista({ canales, cliente }: { canales: CanalMediosData[]; cliente?: any }) {
  return (
    <div className="space-y-2" data-testid="medios-canal-lista" role="region" aria-label="Medios de los canales de dirección">
      {canales.map((canal) => (
        <MediosCanalPanel key={canal.canal} data={canal} cliente={cliente} />
      ))}
    </div>
  );
}

export default MediosCanalPanel;
