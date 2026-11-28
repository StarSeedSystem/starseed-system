"use client";

/**
 * Lista de neuronas de Cerebros › Neuronas (NEU1126D, parte 1): buscar, filtrar, agrupar, ordenar,
 * rejilla o lista, selección múltiple y asistente «Duplicadas y olvidadas». Nunca borra: solo
 * apaga permisos, abre fichas, propone fusionar (la fusión real vive en fusionar-dialog.tsx) o archiva,
 * y todo con confirmación. Los efectos los hace quien monta la lista (props `on…`).
 */

import { useMemo, useState } from "react";
import { Search, Settings, Pencil, Unlink2, Wifi, WifiOff, Monitor, Smartphone, Server, Laptop, Tablet } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { aparatosDe, colorAparatoDe, estadoSyncAparato, idUnicoPorDefecto } from "@/lib/neurons/aparatos-de-neurona";
import type { Neuron } from "@/lib/neurons/neurons";

export type FiltroNeuronas = "todas" | "en-linea" | "este-aparato" | "servidores" | "moviles" | "desconectadas";
export type AgruparPor = "ninguno" | "tipo" | "estado";
export type OrdenNeuronas = "nombre" | "reciente" | "tipo";
export type Vista = "rejilla" | "lista";

export const DIAS_OLVIDADA = 30;
const DIA_MS = 86_400_000;

export interface Duplicada {
  motivo: "mismo-nombre" | "mismo-aparato";
  ids: string[];
  texto: string;
}

export interface NeuronasListaProps {
  neuronas: readonly Neuron[];
  /** Epoch ms; se inyecta para poder probar. */
  ahora?: number;
  onAbrirFicha: (id: string) => void;
  /** Apaga los permisos de las neuronas elegidas (nunca los enciende). */
  onApagarPermisos: (ids: string[]) => void;
  onArchivar: (ids: string[]) => void;
  /** Propone fusionar: abre fusionar-dialog.tsx con estas neuronas. */
  onFusionar: (ids: string[]) => void;
}

/* ───────────── Lógica pura (sin red ni DOM) ───────────── */

const msDe = (n: Neuron): number => (n.last_seen_at ? Date.parse(n.last_seen_at) || 0 : 0);
const claveNombre = (n: string): string => n.trim().toLowerCase().replace(/\s+/g, " ");
const esMovil = (n: Neuron): boolean => n.kind === "mobile" || n.kind === "tablet";

export function pasaFiltro(n: Neuron, f: FiltroNeuronas): boolean {
  if (f === "en-linea") return n.online === true;
  if (f === "este-aparato") return n.isThisDevice === true;
  if (f === "servidores") return n.kind === "server";
  if (f === "moviles") return esMovil(n);
  if (f === "desconectadas") return n.online !== true;
  return true;
}

export function pasaBusqueda(n: Neuron, q: string): boolean {
  const t = claveNombre(q);
  if (!t) return true;
  const c = n.capabilities;
  return [n.name, n.kind, c.platform, c.browser, c.aparato?.equipo].some((v) => (v ?? "").toLowerCase().includes(t));
}

export function ordenar(ns: readonly Neuron[], o: OrdenNeuronas): Neuron[] {
  const por = (a: Neuron, b: Neuron) =>
    o === "reciente" ? msDe(b) - msDe(a) : o === "tipo" ? a.kind.localeCompare(b.kind) || a.name.localeCompare(b.name) : a.name.localeCompare(b.name);
  return [...ns].sort(por);
}

export function agrupar(ns: readonly Neuron[], por: AgruparPor): { titulo: string; items: Neuron[] }[] {
  if (por === "ninguno") return [{ titulo: "", items: [...ns] }];
  const mapa = new Map<string, Neuron[]>();
  for (const n of ns) {
    const k = por === "tipo" ? n.kind : n.online ? "En línea" : "Desconectadas";
    mapa.set(k, [...(mapa.get(k) ?? []), n]);
  }
  return [...mapa].map(([titulo, items]) => ({ titulo, items }));
}

/** Mismo nombre o misma huella de aparato en dos neuronas; solo propone, nunca decide. */
export function detectarDuplicadas(ns: readonly Neuron[]): Duplicada[] {
  const grupos = (clave: (n: Neuron) => string | undefined) => {
    const m = new Map<string, string[]>();
    for (const n of ns) {
      const k = clave(n);
      if (k) m.set(k, [...(m.get(k) ?? []), n.id]);
    }
    return [...m].filter(([, ids]) => ids.length > 1);
  };
  const porNombre = grupos((n) => claveNombre(n.name)).map(([k, ids]): Duplicada => ({ motivo: "mismo-nombre", ids, texto: `${ids.length} neuronas se llaman «${k}».` }));
  const porAparato = grupos((n) => n.capabilities.aparato?.huella).map(([, ids]): Duplicada => ({ motivo: "mismo-aparato", ids, texto: `${ids.length} neuronas dicen ser el mismo aparato.` }));
  return [...porNombre, ...porAparato];
}

/** Neuronas sin latido hace más de `DIAS_OLVIDADA` días (nunca la de este aparato). */
export function detectarOlvidadas(ns: readonly Neuron[], ahora: number): Neuron[] {
  return ns.filter((n) => !n.isThisDevice && ahora - Math.max(msDe(n), Date.parse(n.created_at ?? "") || 0) > DIAS_OLVIDADA * DIA_MS);
}

/* ───────────── Iconos de tipo ───────────── */

const KIND_ICONS = {
  desktop: Monitor,
  laptop: Laptop,
  mobile: Smartphone,
  tablet: Tablet,
  server: Server,
  other: Monitor,
} as const;

function KindIcon({ kind }: { kind: Neuron["kind"] }) {
  const Icon = KIND_ICONS[kind as keyof typeof KIND_ICONS] ?? Monitor;
  return <Icon className="w-5 h-5 text-emerald-300" aria-hidden />;
}

/* ───────────── Tarjeta de neurona rediseñada (CER1128A) ───────────── */

interface NeuronaTarjetaProps {
  neurona: Neuron;
  ahora: number;
  seleccionada: boolean;
  onAlternar: (id: string) => void;
  onAbrirFicha: (id: string) => void;
  onAjustes: (id: string) => void;
  onRenombrar: (id: string) => void;
  onDesvincular: (id: string, aparatoId: string) => void;
}

function NeuronaTarjeta({
  neurona: n,
  ahora,
  seleccionada,
  onAlternar,
  onAbrirFicha,
  onAjustes,
  onRenombrar,
  onDesvincular,
}: NeuronaTarjetaProps) {
  const aps = aparatosDe(n.capabilities);
  const esEste = n.isThisDevice === true;

  const syncGeneral = n.online ? "En línea" : `Último visto ${tiempoRelativo(n.last_seen_at, ahora)}`;

  return (
    <li
      className="
        flex flex-col h-full
        rounded-2xl border border-white/15 bg-white/5 p-3
        transition-all duration-200 ease-out
        hover:border-white/25 hover:bg-white/7.5
        focus-within:ring-2 focus-within:ring-emerald-400/30 focus-within:border-emerald-400/30
        data-testid='neurona-item'
      "
    >
      <div className="flex items-start gap-3 min-w-0 flex-1">
        <Checkbox
          checked={seleccionada}
          onCheckedChange={() => onAlternar(n.id)}
          aria-label={`Elegir ${n.name}`}
          className="mt-1 shrink-0"
        />
        <button
          type="button"
          className="min-w-0 flex-1 cursor-pointer text-left focus:outline-none focus:ring-0"
          onClick={() => onAbrirFicha(n.id)}
        >
          <div className="flex items-start gap-2 min-w-0">
            <span className="grid place-items-center w-9 h-9 rounded-xl bg-black/30 border border-white/10 shrink-0">
              <KindIcon kind={n.kind} />
            </span>
            <div className="min-w-0 flex-1">
              <h3 className="font-semibold text-white leading-snug line-clamp-2 text-sm min-h-[2.5rem]">
                {n.name}
              </h3>
              <p className="text-[11px] text-white/60 mt-0.5 font-mono">
                {n.capabilities.platform} · {n.kind}{n.capabilities.browser ? ` · ${n.capabilities.browser}` : ""}
              </p>
            </div>
          </div>

          {/* Estado de la neurona (en línea / desconectada / este aparato) */}
          <div className="flex items-center gap-1.5 mt-2 shrink-0">
            <span
              className={`
                size-2 rounded-full shrink-0
                ${n.online ? "bg-emerald-400 animate-pulse" : "bg-zinc-500"}
                ${esEste ? "ring-2 ring-emerald-400/50" : ""}
              `}
              aria-hidden="true"
            />
            <span className="text-[11px] font-medium text-white/80">
              {esEste ? "Este aparato" : n.online ? "En línea" : "Desconectada"}
            </span>
          </div>
        </button>

        {/* Acciones visibles por tarjeta */}
        <div className="flex flex-col gap-1 shrink-0 ml-2" role="group" aria-label={`Acciones para ${n.name}`}>
          <Button
            variant="ghost"
            size="sm"
            className="
              cursor-pointer h-8 min-h-[40px] min-w-[40px] px-2
              text-[11px] font-medium text-white/70 hover:text-white
              hover:bg-white/5 transition-colors duration-150
              focus:outline-none focus:ring-2 focus:ring-emerald-400/40 focus:ring-offset-2 focus:ring-offset-black/50
              justify-start gap-1.5
              @media (prefers-reduced-motion: reduce) { transition: none; }
            "
            onClick={(e) => { e.stopPropagation(); onAjustes(n.id); }}
            aria-label={`Ajustes de ${n.name}`}
          >
            <Settings className="w-4 h-4 shrink-0" aria-hidden />
            <span className="hidden sm:inline">Ajustes</span>
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="
              cursor-pointer h-8 min-h-[40px] min-w-[40px] px-2
              text-[11px] font-medium text-white/70 hover:text-white
              hover:bg-white/5 transition-colors duration-150
              focus:outline-none focus:ring-2 focus:ring-emerald-400/40 focus:ring-offset-2 focus:ring-offset-black/50
              justify-start gap-1.5
              @media (prefers-reduced-motion: reduce) { transition: none; }
            "
            onClick={(e) => { e.stopPropagation(); onRenombrar(n.id); }}
            aria-label={`Renombrar ${n.name}`}
          >
            <Pencil className="w-4 h-4 shrink-0" aria-hidden />
            <span className="hidden sm:inline">Renombrar</span>
          </Button>
          {aps.length > 1 && aps.map((ap) => (
            <Button
              key={ap.id}
              variant="ghost"
              size="sm"
              className="
                cursor-pointer h-8 min-h-[40px] min-w-[40px] px-2
                text-[11px] font-medium text-red-400/80 hover:text-red-300
                hover:bg-red-500/10 transition-colors duration-150
                focus:outline-none focus:ring-2 focus:ring-red-400/40 focus:ring-offset-2 focus:ring-offset-black/50
                justify-start gap-1.5
                @media (prefers-reduced-motion: reduce) { transition: none; }
              "
              onClick={(e) => { e.stopPropagation(); onDesvincular(n.id, ap.id); }}
              aria-label={`Desvincular aparato ${ap.nombre || ap.idUnico || idUnicoPorDefecto(ap)} de ${n.name}`}
            >
              <Unlink2 className="w-4 h-4 shrink-0" aria-hidden />
              <span className="hidden sm:inline">Desvincular</span>
            </Button>
          ))}
        </div>
      </div>

      {/* Aparatos: cada uno en su propia fila */}
      {aps.length > 0 && (
        <div className="mt-3 space-y-2 border-t border-white/5 pt-3" role="list" aria-label="Aparatos de esta neurona">
          {aps.map((ap) => {
            const sync = estadoSyncAparato(ap, { ahora, presente: n.online });
            const color = colorAparatoDe(ap);
            const idUnico = ap.idUnico || idUnicoPorDefecto(ap);
            return (
              <div
                key={ap.id}
                className="
                  flex items-center gap-2
                  rounded-lg bg-black/20 border border-white/5 p-2
                  transition-colors duration-150
                  hover:bg-black/30 hover:border-white/10
                  @media (prefers-reduced-motion: reduce) { transition: none; }
                "
                role="listitem"
              >
                <span
                  className="size-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: color }}
                  aria-hidden="true"
                />
                <span className="text-[11px] font-medium text-white/90 min-w-0 truncate">
                  {ap.nombre || "Aparato sin nombre"}
                </span>
                <span className="text-[11px] font-mono text-white/50 shrink-0">@{idUnico}</span>
                <span className="text-[11px] text-white/40 shrink-0 min-w-0 truncate max-w-[140px]">
                  {ap.equipo || ap.so || ap.medio || "—"}
                </span>
                <span
                  className={`
                    ml-auto text-[11px] font-medium shrink-0 whitespace-nowrap
                    ${sync.estado === "activa" ? "text-emerald-300" :
                      sync.estado === "pendiente" ? "text-amber-300" :
                      "text-zinc-400"}
                  `}
                >
                  {sync.etiqueta}
                </span>
              </div>
            );
          })}
        </div>
      )}

      {/* Badge de estado general (visible en vista lista) */}
      <div className="mt-3 pt-2 border-t border-white/5 flex items-center justify-between">
        <Badge
          variant={n.online ? "default" : "outline"}
          className={`
            text-[10px] gap-1
            ${esEste ? "bg-emerald-500/15 text-emerald-300 border-emerald-400/30" :
              n.online ? "bg-emerald-500/15 text-emerald-300 border-emerald-400/30" :
              "bg-zinc-500/10 text-zinc-400 border-zinc-500/30"}
          `}
        >
          <span
            className={`
              size-1.5 rounded-full
              ${n.online ? "bg-emerald-400 animate-pulse" : "bg-zinc-500"}
            `}
            aria-hidden="true"
          />
          {esEste ? "Este aparato" : n.online ? "En línea" : "Desconectada"}
        </Badge>
        <span className="text-[10px] text-white/40 font-mono">{n.id.slice(0, 8)}…</span>
      </div>
    </li>
  );
}

function tiempoRelativo(iso?: string, ahora = Date.now()): string {
  if (!iso) return "sin registro";
  const ms = ahora - Date.parse(iso);
  if (!Number.isFinite(ms) || ms < 45_000) return "ahora mismo";
  const min = Math.floor(ms / 60_000);
  if (min < 60) return `hace ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `hace ${h} h`;
  const d = Math.floor(h / 24);
  return `hace ${d} día${d === 1 ? "" : "s"}`;
}

/* ───────────── Interfaz principal ───────────── */

type Accion = "apagar" | "archivar" | "fusionar";
const FILTROS: [FiltroNeuronas, string][] = [
  ["todas", "Todas"],
  ["en-linea", "En línea"],
  ["este-aparato", "Este aparato"],
  ["servidores", "Servidores"],
  ["moviles", "Móviles"],
  ["desconectadas", "Desconectadas"],
];
const TEXTO_ACCION: Record<Accion, string> = {
  apagar: "Se apagarán los permisos de estas neuronas. Nada se borra.",
  archivar: "Se archivarán estas neuronas. Nada se borra y se pueden recuperar.",
  fusionar: "Se abrirá el diálogo de fusión; no se escribe nada hasta que lo confirmes allí.",
};
const selectCls = "h-9 cursor-pointer rounded-lg border border-white/15 bg-black/30 px-2 text-sm text-white";

export default function NeuronasLista({
  neuronas,
  ahora,
  onAbrirFicha,
  onApagarPermisos,
  onArchivar,
  onFusionar,
}: NeuronasListaProps) {
  const [q, setQ] = useState("");
  const [filtro, setFiltro] = useState<FiltroNeuronas>("todas");
  const [grupo, setGrupo] = useState<AgruparPor>("ninguno");
  const [orden, setOrden] = useState<OrdenNeuronas>("nombre");
  const [vista, setVista] = useState<Vista>("rejilla");
  const [sel, setSel] = useState<string[]>([]);
  const [asistente, setAsistente] = useState(false);
  const [pendiente, setPendiente] = useState<{ accion: Accion; ids: string[] } | null>(null);

  const ahoraReal = ahora ?? Date.now();

  const visibles = useMemo(
    () => ordenar(neuronas.filter((n) => pasaFiltro(n, filtro) && pasaBusqueda(n, q)), orden),
    [neuronas, filtro, q, orden],
  );
  const grupos = useMemo(() => agrupar(visibles, grupo), [visibles, grupo]);
  const duplicadas = useMemo(() => detectarDuplicadas(neuronas), [neuronas]);
  const olvidadas = useMemo(() => detectarOlvidadas(neuronas, ahoraReal), [neuronas, ahoraReal]);
  const nombreDe = (id: string) => neuronas.find((n) => n.id === id)?.name ?? id;

  const alternar = (id: string) => setSel((a) => (a.includes(id) ? a.filter((x) => x !== id) : [...a, id]));
  const pedir = (accion: Accion, ids: string[]) => ids.length > 0 && setPendiente({ accion, ids });
  function confirmar() {
    if (!pendiente) return;
    const { accion, ids } = pendiente;
    if (accion === "apagar") onApagarPermisos(ids);
    else if (accion === "archivar") onArchivar(ids);
    else onFusionar(ids);
    setPendiente(null);
    setSel((a) => a.filter((x) => !ids.includes(x)));
  }

  if (neuronas.length === 0) {
    return (
      <div className="rounded-2xl border border-white/15 bg-white/5 p-6 text-center text-sm text-white/70" data-testid="neuronas-vacio">
        Aún no hay neuronas en tu cuenta. Abre StarSeed en otro aparato con la misma sesión y aparecerá aquí.
      </div>
    );
  }

  return (
    <div className="space-y-3" data-testid="neuronas-lista">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[13rem] flex-1">
          <Search className="pointer-events-none absolute left-2 top-2.5 h-4 w-4 text-white/50" aria-hidden />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Buscar neurona, sistema o navegador"
            aria-label="Buscar neuronas"
            className="pl-8"
          />
        </div>
        <select aria-label="Agrupar" className={selectCls} value={grupo} onChange={(e) => setGrupo(e.target.value as AgruparPor)}>
          <option value="ninguno">Sin agrupar</option>
          <option value="tipo">Agrupar por tipo</option>
          <option value="estado">Agrupar por estado</option>
        </select>
        <select aria-label="Ordenar" className={selectCls} value={orden} onChange={(e) => setOrden(e.target.value as OrdenNeuronas)}>
          <option value="nombre">Orden: nombre</option>
          <option value="reciente">Orden: más reciente</option>
          <option value="tipo">Orden: tipo</option>
        </select>
        <Button variant="ghost" className="h-9 cursor-pointer" onClick={() => setVista(vista === "rejilla" ? "lista" : "rejilla")}>
          {vista === "rejilla" ? "Ver como lista" : "Ver como rejilla"}
        </Button>
      </div>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Filtros">
        {FILTROS.map(([id, t]) => (
          <Button key={id} size="sm" variant={filtro === id ? "default" : "outline"} className="h-8 cursor-pointer" aria-pressed={filtro === id} onClick={() => setFiltro(id)}>
            {t}
          </Button>
        ))}
        <Button size="sm" variant="outline" className="h-8 cursor-pointer" onClick={() => setAsistente((v) => !v)} aria-expanded={asistente}>
          Duplicadas y olvidadas ({duplicadas.length + olvidadas.length})
        </Button>
      </div>
      {asistente && (
        <section className="space-y-2 rounded-2xl border border-white/15 bg-white/5 p-3 text-sm text-white/80" data-testid="asistente-duplicadas" aria-label="Duplicadas y olvidadas">
          {duplicadas.length === 0 && olvidadas.length === 0 && <p>No hay duplicadas ni olvidadas. Todo en orden.</p>}
          {duplicadas.map((d) => (
            <div key={`${d.motivo}-${d.ids.join("|")}`} className="flex flex-wrap items-center gap-2">
              <span className="min-w-[12rem] flex-1">{d.texto} ({d.ids.map(nombreDe).join(", ")})</span>
              <Button size="sm" className="cursor-pointer" onClick={() => pedir("fusionar", d.ids)}>Proponer fusionar</Button>
              <Button size="sm" variant="outline" className="cursor-pointer" onClick={() => pedir("archivar", d.ids.slice(1))}>Archivar las demás</Button>
            </div>
          ))}
          {olvidadas.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="min-w-[12rem] flex-1">Sin latido hace más de {DIAS_OLVIDADA} días: {olvidadas.map((n) => n.name).join(", ")}.</span>
              <Button size="sm" variant="outline" className="cursor-pointer" onClick={() => pedir("archivar", olvidadas.map((n) => n.id))}>Archivar olvidadas</Button>
            </div>
          )}
        </section>
      )}
      {sel.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-white/15 bg-black/20 p-2 text-sm text-white/80" data-testid="barra-seleccion">
          <span>{sel.length} {sel.length === 1 ? "elegida" : "elegidas"}</span>
          <Button size="sm" variant="outline" className="cursor-pointer" onClick={() => pedir("apagar", sel)}>Apagar permisos</Button>
          <Button size="sm" variant="outline" className="cursor-pointer" onClick={() => pedir("archivar", sel)}>Archivar</Button>
          {sel.length === 1 && <Button size="sm" variant="outline" className="cursor-pointer" onClick={() => onAbrirFicha(sel[0])}>Abrir ficha</Button>}
          <Button size="sm" variant="ghost" className="cursor-pointer" onClick={() => setSel([])}>Quitar selección</Button>
        </div>
      )}
      {pendiente && (
        <div role="alertdialog" aria-label="Confirmar" className="space-y-2 rounded-xl border border-amber-300/30 bg-amber-300/10 p-3 text-sm text-amber-100" data-testid="confirmar-accion">
          <p>{TEXTO_ACCION[pendiente.accion]} ({pendiente.ids.map(nombreDe).join(", ")})</p>
          <div className="flex gap-2">
            <Button size="sm" className="cursor-pointer" onClick={confirmar}>Confirmar</Button>
            <Button size="sm" variant="ghost" className="cursor-pointer" onClick={() => setPendiente(null)}>Cancelar</Button>
          </div>
        </div>
      )}
      {visibles.length === 0 && <p className="rounded-xl border border-white/15 p-4 text-center text-sm text-white/60" data-testid="sin-resultados">Ninguna neurona coincide con la búsqueda y el filtro.</p>}
      {grupos.map((g) => (
        <section key={g.titulo || "todas"} aria-label={g.titulo || "Neuronas"} className="space-y-2">
          {g.titulo && <h3 className="text-xs font-semibold uppercase tracking-wide text-white/60">{g.titulo} · {g.items.length}</h3>}
          <ul className={vista === "rejilla" ? "grid gap-3 grid-cols-1 sm:grid-cols-2 xl:grid-cols-3" : "space-y-2"}>
            {g.items.map((n) => (
              <NeuronaTarjeta
                key={n.id}
                neurona={n}
                ahora={ahoraReal}
                seleccionada={sel.includes(n.id)}
                onAlternar={alternar}
                onAbrirFicha={onAbrirFicha}
                onAjustes={(id) => {
                  // Por ahora abre la ficha; el panel maneja los ajustes
                  onAbrirFicha(id);
                }}
                onRenombrar={(id) => {
                  // Por ahora abre la ficha; el panel maneja el renombrado
                  onAbrirFicha(id);
                }}
                onDesvincular={(neuronaId, aparatoId) => {
                  // La desvinculación real se hace desde el panel (neuronas-panel.tsx)
                  // Aquí solo avisamos al padre via onAbrirFicha para que abra la ficha
                  onAbrirFicha(neuronaId);
                }}
              />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}