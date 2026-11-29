"use client";

/**
 * Lista de neuronas de Cerebros › Neuronas (NEU1126D, parte 1): buscar, filtrar, agrupar, ordenar,
 * rejilla o lista, selección múltiple y asistente «Duplicadas y olvidadas». Nunca borra: solo
 * apaga permisos, abre fichas, propone fusionar (la fusión real vive en fusionar-dialog.tsx) o archiva,
 * y todo con confirmación. Los efectos los hace quien monta la lista (props `on…`).
 */

import { useMemo, useState } from "react";
import { CheckCircle2, Clock, Link2Off, Pencil, Search, Settings2, Unlink } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import {
  aparatosDe,
  colorAparatoDe,
  estadoSyncAparato,
  idUnicoPorDefecto,
  type EstadoSyncAparato,
} from "@/lib/neurons/aparatos-de-neurona";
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
  /** (CER1128A) Guarda el nombre nuevo de una neurona (el panel usa `setNeuronName`). */
  onRenombrar?: (id: string, nombre: string) => void;
  /** (CER1128A) Desvincula el aparato de su neurona; el panel reutiliza su manejador existente. */
  onDesvincularAparato?: (id: string) => void;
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

/* ───────────── Interfaz ───────────── */

type Accion = "apagar" | "archivar" | "fusionar";
const FILTROS: [FiltroNeuronas, string][] = [["todas", "Todas"], ["en-linea", "En línea"], ["este-aparato", "Este aparato"], ["servidores", "Servidores"], ["moviles", "Móviles"], ["desconectadas", "Desconectadas"]];
const TEXTO_ACCION: Record<Accion, string> = {
  apagar: "Se apagarán los permisos de estas neuronas. Nada se borra.",
  archivar: "Se archivarán estas neuronas. Nada se borra y se pueden recuperar.",
  fusionar: "Se abrirá el diálogo de fusión; no se escribe nada hasta que lo confirmes allí.",
};
const selectCls = "h-9 cursor-pointer rounded-lg border border-white/15 bg-black/30 px-2 text-sm text-white";

/** (CER1128A) Texto corto y legible del estado de sincronización de un aparato. Pura. */
export function textoEstadoAparato(estado: EstadoSyncAparato, pendientes: number): string {
  if (estado === "activa") return "Sincronización activa";
  if (estado === "pendiente") return pendientes > 0 ? `Pendiente (${pendientes})` : "Pendiente";
  return "Sin enlace";
}

const TONO_SYNC: Record<EstadoSyncAparato, string> = {
  activa: "text-emerald-300",
  pendiente: "text-amber-200",
  "sin-enlace": "text-white/55",
};

const ICONO_SYNC: Record<EstadoSyncAparato, typeof Clock> = {
  activa: CheckCircle2,
  pendiente: Clock,
  "sin-enlace": Link2Off,
};

export default function NeuronasLista({
  neuronas,
  ahora,
  onAbrirFicha,
  onApagarPermisos,
  onArchivar,
  onFusionar,
  onRenombrar,
  onDesvincularAparato,
}: NeuronasListaProps) {
  const [q, setQ] = useState("");
  const [filtro, setFiltro] = useState<FiltroNeuronas>("todas");
  const [grupo, setGrupo] = useState<AgruparPor>("ninguno");
  const [orden, setOrden] = useState<OrdenNeuronas>("nombre");
  const [vista, setVista] = useState<Vista>("rejilla");
  const [sel, setSel] = useState<string[]>([]);
  const [asistente, setAsistente] = useState(false);
  const [pendiente, setPendiente] = useState<{ accion: Accion; ids: string[] } | null>(null);
  const [renombrando, setRenombrando] = useState<string | null>(null);
  const [borradorNombre, setBorradorNombre] = useState("");

  const visibles = useMemo(
    () => ordenar(neuronas.filter((n) => pasaFiltro(n, filtro) && pasaBusqueda(n, q)), orden),
    [neuronas, filtro, q, orden],
  );
  const grupos = useMemo(() => agrupar(visibles, grupo), [visibles, grupo]);
  const duplicadas = useMemo(() => detectarDuplicadas(neuronas), [neuronas]);
  const olvidadas = useMemo(() => detectarOlvidadas(neuronas, ahora ?? Date.now()), [neuronas, ahora]);
  const nombreDe = (id: string) => neuronas.find((n) => n.id === id)?.name ?? id;

  const alternar = (id: string) => setSel((a) => (a.includes(id) ? a.filter((x) => x !== id) : [...a, id]));
  const empezarRenombrar = (n: Neuron) => {
    setRenombrando(n.id);
    setBorradorNombre(n.name);
  };
  function guardarNombre(id: string) {
    const nombre = borradorNombre.trim();
    if (nombre) onRenombrar?.(id, nombre);
    setRenombrando(null);
  }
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
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar neurona, sistema o navegador" aria-label="Buscar neuronas" className="pl-8" />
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
          <ul
            className={vista === "rejilla" ? "grid grid-cols-1 items-stretch gap-3 sm:grid-cols-2 min-[1100px]:grid-cols-3" : "space-y-2"}
            data-testid={vista === "rejilla" ? "neuronas-rejilla" : "neuronas-lista-items"}
          >
            {g.items.map((n) => {
              const aps = aparatosDe(n.capabilities);
              return (
                <li
                  key={n.id}
                  className={cn(
                    "flex h-full min-w-0 flex-col gap-3 rounded-2xl border bg-white/5 p-3 backdrop-blur-sm transition-colors duration-200 motion-reduce:transition-none",
                    n.isThisDevice ? "border-emerald-400/35 ring-1 ring-emerald-400/15" : "border-white/10",
                  )}
                  data-testid="neurona-item"
                >
                  <div className="flex min-w-0 items-start gap-2">
                    <Checkbox
                      checked={sel.includes(n.id)}
                      onCheckedChange={() => alternar(n.id)}
                      aria-label={`Elegir ${n.name}`}
                      className="mt-1 shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      {renombrando === n.id ? (
                        <form
                          className="flex flex-wrap items-center gap-2"
                          onSubmit={(e) => {
                            e.preventDefault();
                            guardarNombre(n.id);
                          }}
                        >
                          <Input
                            value={borradorNombre}
                            onChange={(e) => setBorradorNombre(e.target.value)}
                            onKeyDown={(e) => { if (e.key === "Escape") setRenombrando(null); }}
                            aria-label={`Nuevo nombre para ${n.name}`}
                            className="h-10 min-w-0 flex-1 basis-40 bg-black/30 text-sm"
                            maxLength={60}
                            autoFocus
                          />
                          <Button type="submit" size="sm" className="h-10 cursor-pointer">Guardar</Button>
                          <Button type="button" size="sm" variant="ghost" className="h-10 cursor-pointer" onClick={() => setRenombrando(null)}>
                            Cancelar
                          </Button>
                        </form>
                      ) : (
                        <button
                          type="button"
                          className="block w-full cursor-pointer rounded-lg text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/60"
                          onClick={() => onAbrirFicha(n.id)}
                        >
                          <span className="block break-words text-sm font-semibold leading-snug text-white">{n.name}</span>
                        </button>
                      )}
                      <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-white/60">
                        <span className="inline-flex items-center gap-1.5">
                          <span className={cn("size-2 rounded-full", n.online ? "bg-emerald-400" : "bg-zinc-500")} aria-hidden />
                          {n.online ? "En línea" : "Desconectada"}
                        </span>
                        {n.isThisDevice && (
                          <span className="rounded-full border border-emerald-400/30 bg-emerald-500/10 px-1.5 py-px font-medium text-emerald-200">
                            Este aparato
                          </span>
                        )}
                        <span className="break-words">
                          {n.capabilities.platform} · {n.kind}
                          {n.capabilities.browser ? ` · ${n.capabilities.browser}` : ""}
                        </span>
                      </div>
                    </div>
                  </div>

                  {aps.length > 0 && (
                    <ul className="space-y-1.5" aria-label={`Aparatos de ${n.name}`}>
                      {aps.map((ap) => {
                        const sync = estadoSyncAparato(ap, { ahora: ahora ?? Date.now() });
                        const IconoSync = ICONO_SYNC[sync.estado];
                        const detalle = [ap.equipo, ap.so].filter(Boolean).join(" · ");
                        const color = colorAparatoDe(ap);
                        return (
                          <li
                            key={ap.id}
                            className="min-w-0 rounded-xl border border-l-2 border-white/10 bg-black/25 p-2"
                            style={{ borderLeftColor: color }}
                          >
                            <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                              <span
                                className="size-2.5 shrink-0 rounded-full ring-1 ring-white/30"
                                style={{ backgroundColor: color }}
                                aria-hidden
                              />
                              <span className="min-w-0 break-words text-xs font-medium text-white/90">{ap.nombre}</span>
                              <span className="rounded border border-white/15 bg-black/30 px-1.5 py-px font-mono text-[11px] text-white/80">
                                @{ap.idUnico || idUnicoPorDefecto(ap)}
                              </span>
                            </div>
                            <div className="mt-1 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-white/55">
                              {detalle && <span className="break-words">{detalle}</span>}
                              <span className={cn("inline-flex items-center gap-1 font-medium", TONO_SYNC[sync.estado])}>
                                <IconoSync className="size-3.5 shrink-0" aria-hidden />
                                {textoEstadoAparato(sync.estado, sync.pendientes)}
                              </span>
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  )}

                  <div className="mt-auto flex flex-wrap gap-2 pt-1">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-auto min-h-10 cursor-pointer gap-1.5 whitespace-normal py-2"
                      onClick={() => onAbrirFicha(n.id)}
                    >
                      <Settings2 className="size-4" aria-hidden /> Ajustes
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-auto min-h-10 cursor-pointer gap-1.5 whitespace-normal py-2"
                      onClick={() => empezarRenombrar(n)}
                    >
                      <Pencil className="size-4" aria-hidden /> Renombrar
                    </Button>
                    {aps.length > 1 && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-auto min-h-10 cursor-pointer gap-1.5 whitespace-normal border-amber-400/30 py-2 text-amber-100 hover:bg-amber-500/10"
                        onClick={() => onDesvincularAparato?.(n.id)}
                      >
                        <Unlink className="size-4" aria-hidden /> Desvincular aparato
                      </Button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
