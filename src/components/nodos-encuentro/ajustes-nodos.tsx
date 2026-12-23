"use client";

/**
 * AjustesNodos · «Servidor de tus llamadas y estaciones» (NEN1222J · 2026-12-22).
 * Contrato: `architecture/nodo-encuentro-1222.md` §1 y §3. Lo directo entre aparatos va
 * siempre primero; el nodo añade caminos y no quita los directos. Nada se enseña como
 * conectado sin medirlo AHORA, y el token de un nodo privado se queda en este aparato.
 */
import { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, Loader2, Lock, Plus, Server, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  borrarNodo,
  guardarNodo,
  guardarServidorSesion,
  leerServidorSesion,
  listarNodos,
  probarNodo,
  urlNodoValida,
  type AjusteSesion,
  type ModoNodo,
  type NodoEncuentro,
  type OpcionesNodo,
  type ServidorSesion,
  type TipoSesion,
} from "@/lib/nodos-encuentro/nodos";

export const SIN_NODOS = "Añade antes un nodo en la lista de abajo.";

/** Cada sesión (llamada, estación) elige su servidor; palabras de persona, no siglas. */
export const OPCIONES_SERVIDOR: ReadonlyArray<{ id: ServidorSesion; label: string }> = [
  { id: "auto", label: "Automático" },
  { id: "global", label: "Servidor global de StarSeed" },
  { id: "nodo", label: "Mi nodo, con el global de respaldo" },
  { id: "solo-nodo", label: "Solo mi nodo" },
];

const TIPOS: ReadonlyArray<{ id: TipoSesion; titulo: string }> = [
  { id: "llamada", titulo: "Llamadas de grupo" },
  { id: "estacion", titulo: "Estaciones en vivo" },
];

export interface PropsAjustesNodos {
  compact?: boolean;
  /** Red y protocolo inyectables: las pruebas no hacen red de verdad. */
  opciones?: OpcionesNodo;
}

export type PruebaNodo = { estado: "midiendo" } | { estado: "hecha"; ok: boolean; texto: string };

const esDeNodo = (s: ServidorSesion) => s === "nodo" || s === "solo-nodo";

/** Por qué la dirección escrita no vale para un nodo (`null` = vale). */
export function motivoDireccion(url: string): string | null {
  if (urlNodoValida(url)) return null;
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return "Escribe la dirección completa del nodo, empezando por https://.";
  }
  if (u.protocol !== "http:" && u.protocol !== "https:") return "La dirección tiene que empezar por https://.";
  if (u.username || u.password || u.pathname !== "/" || u.search || u.hash)
    return "La dirección es solo el servidor: sin usuarios, rutas ni parámetros.";
  if (u.protocol === "http:")
    return "Esa dirección es pública y va sin https: en la web solo vale https; http queda para los nodos de tu propia red.";
  return "Esa dirección es demasiado larga o tiene caracteres que no valen.";
}

export function AjustesNodos({ compact = false, opciones }: PropsAjustesNodos) {
  const [nodos, setNodos] = useState<NodoEncuentro[]>([]);
  const [ajustes, setAjustes] = useState<Record<TipoSesion, AjusteSesion>>({
    llamada: { servidor: "auto" },
    estacion: { servidor: "auto" },
  });
  const [forma, setForma] = useState({ nombre: "", url: "", modo: "privado" as ModoNodo, token: "" });
  const [error, setError] = useState<string | null>(null);
  const [pruebas, setPruebas] = useState<Record<string, PruebaNodo>>({});
  const [porQuitar, setPorQuitar] = useState<string | null>(null);

  // El estado vive en `starseed.nodos-encuentro.v1`: sobrevive a cerrar y a remontar.
  const refrescar = () => {
    setNodos(listarNodos());
    setAjustes({ llamada: leerServidorSesion("llamada"), estacion: leerServidorSesion("estacion") });
  };
  useEffect(refrescar, []);

  const elegir = (tipo: TipoSesion, servidor: ServidorSesion) => {
    if (esDeNodo(servidor) && nodos.length === 0) return;
    const ajuste: AjusteSesion = { servidor, ...(esDeNodo(servidor) ? { nodoId: ajustes[tipo].nodoId ?? nodos[0].id } : {}) };
    if (guardarServidorSesion(tipo, ajuste)) setAjustes({ ...ajustes, [tipo]: ajuste });
  };

  const usarNodo = (tipo: TipoSesion, nodoId: string) => {
    const servidor = ajustes[tipo].servidor;
    if (guardarServidorSesion(tipo, { servidor, nodoId })) setAjustes({ ...ajustes, [tipo]: { servidor, nodoId } });
  };

  /** Mide AHORA si el nodo responde: enseña lo que contestó `/salud` (tiempo, TURN) o el motivo del fallo. */
  async function probar(n: NodoEncuentro) {
    setPruebas((a) => ({ ...a, [n.id]: { estado: "midiendo" } }));
    const t0 = performance.now();
    const r = await probarNodo(n.url, opciones ?? {});
    const ms = Math.max(0, Math.round(performance.now() - t0));
    setPruebas((a) => ({
      ...a,
      [n.id]: r.ok
        ? { estado: "hecha", ok: true, texto: `Responde en ${ms} ms · ${r.turn ? "con retransmisión TURN" : "sin retransmisión TURN"}` }
        : { estado: "hecha", ok: false, texto: r.motivo },
    }));
  }

  const quitar = (id: string) => {
    borrarNodo(id);
    setPorQuitar(null);
    setPruebas((a) => Object.fromEntries(Object.entries(a).filter(([k]) => k !== id)));
    refrescar();
  };

  const anadir = () => {
    const nombre = forma.nombre.trim();
    const url = forma.url.trim();
    if (!nombre) {
      setError("Ponle un nombre para reconocerlo.");
      return;
    }
    const motivo =
      motivoDireccion(url) ?? (forma.modo === "privado" && !forma.token.trim() ? "Falta el token de acceso del nodo privado." : null);
    if (motivo) {
      setError(motivo);
      return;
    }
    const n = guardarNodo({ nombre, url, modo: forma.modo, ...(forma.modo === "privado" ? { token: forma.token.trim() } : {}) });
    if (!n) {
      setError("No se pudo guardar el nodo en este aparato.");
      return;
    }
    setError(null);
    setForma({ nombre: "", url: "", modo: "privado", token: "" });
    refrescar();
  };

  const claseCampo =
    "w-full rounded-lg border border-white/12 bg-white/[0.04] px-2.5 py-2.5 text-[11px] text-white/85 outline-none transition-colors duration-200 placeholder:text-white/30 focus:border-emerald-400/40";

  return (
    <section data-testid="ajustes-nodos" className="rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5">
      <p className="flex items-center gap-2 text-[12px] font-semibold text-white/90">
        <Server className="h-4 w-4 shrink-0 text-emerald-300" /> Servidor de tus llamadas y estaciones
      </p>
      {!compact && (
        <p className="mt-0.5 text-[10px] leading-snug text-white/45">
          Lo directo entre aparatos va siempre primero; el nodo añade caminos. Solo «Solo mi nodo» prescinde del servidor global.
        </p>
      )}

      {TIPOS.map(({ id: tipo, titulo }) => {
        const ajuste = ajustes[tipo];
        return (
          <div key={tipo} className="mt-2.5" data-testid={`ajustes-nodos-tipo-${tipo}`}>
            <p className="text-[11px] font-medium text-white/70">{titulo}</p>
            <div className="mt-1 flex flex-wrap gap-1.5">
              {OPCIONES_SERVIDOR.map(({ id, label }) => {
                const apagado = esDeNodo(id) && nodos.length === 0;
                return (
                  <button
                    key={id} type="button" disabled={apagado} aria-pressed={ajuste.servidor === id}
                    title={apagado ? SIN_NODOS : undefined} data-testid={`ajustes-nodos-${tipo}-${id}`} onClick={() => elegir(tipo, id)}
                    className={cn(
                      "inline-flex min-h-11 items-center rounded-full border px-3 text-[10px] transition-colors duration-200",
                      apagado
                        ? "cursor-not-allowed border-white/8 bg-transparent text-white/25"
                        : ajuste.servidor === id
                          ? "cursor-pointer border-emerald-400/50 bg-emerald-500/15 text-emerald-100"
                          : "cursor-pointer border-white/12 bg-white/[0.04] text-white/60 hover:border-emerald-400/30",
                    )}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
            {nodos.length === 0 ? (
              <p data-testid={`ajustes-nodos-motivo-${tipo}`} className="mt-1 text-[10px] text-white/35">{SIN_NODOS}</p>
            ) : esDeNodo(ajuste.servidor) ? (
              <label className="mt-1 flex items-center gap-1.5 text-[10px] text-white/50">
                Con el nodo
                <select
                  data-testid={`ajustes-nodos-nodo-${tipo}`} value={ajuste.nodoId ?? nodos[0].id}
                  onChange={(e) => usarNodo(tipo, e.target.value)}
                  className="min-h-11 max-w-[60%] cursor-pointer rounded-lg border border-white/12 bg-white/[0.04] px-2 text-[10px] text-white/85 outline-none"
                >
                  {nodos.map((n) => <option key={n.id} value={n.id}>{n.nombre}</option>)}
                </select>
              </label>
            ) : null}
          </div>
        );
      })}
      {nodos.map((n) => {
        const p = pruebas[n.id];
        return (
          <div key={n.id} data-testid={`ajustes-nodos-item-${n.id}`} className="mt-1.5 rounded-lg border border-white/10 bg-white/[0.02] px-2.5 py-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="min-w-0">
                <span className="block truncate text-[11px] font-medium text-white/85">
                  {n.nombre} ·{" "}
                  {n.modo === "privado" ? (
                    <span className="inline-flex items-center gap-0.5 text-amber-200/80"><Lock className="h-2.5 w-2.5" /> Privado</span>
                  ) : (
                    <span className="text-sky-200/80">Público</span>
                  )}
                </span>
                <span className="block truncate text-[10px] text-white/45">{n.url}</span>
              </span>
              <span className="flex shrink-0 items-center gap-1">
                <button
                  type="button" data-testid={`ajustes-nodos-probar-${n.id}`} onClick={() => void probar(n)}
                  className="inline-flex min-h-11 cursor-pointer items-center rounded-lg border border-white/15 px-3 text-[10px] text-white/75 transition-colors duration-200 hover:border-emerald-400/40"
                >
                  {p?.estado === "midiendo" ? <Loader2 className="h-3 w-3 animate-spin" /> : "Probar"}
                </button>
                {porQuitar === n.id ? (
                  <>
                    <button
                      type="button" data-testid={`ajustes-nodos-confirmar-${n.id}`} onClick={() => quitar(n.id)}
                      className="inline-flex min-h-11 cursor-pointer items-center rounded-lg border border-rose-400/40 px-2.5 text-[10px] text-rose-200 transition-colors duration-200 hover:bg-rose-500/15"
                    >
                      Sí, quitar
                    </button>
                    <button
                      type="button" data-testid={`ajustes-nodos-noquitar-${n.id}`} onClick={() => setPorQuitar(null)}
                      className="inline-flex min-h-11 cursor-pointer items-center rounded-lg border border-white/15 px-2.5 text-[10px] text-white/70 transition-colors duration-200 hover:border-white/30"
                    >
                      No
                    </button>
                  </>
                ) : (
                  <button
                    type="button" data-testid={`ajustes-nodos-quitar-${n.id}`} title="Quitar este nodo" aria-label={`Quitar ${n.nombre}`}
                    onClick={() => setPorQuitar(n.id)}
                    className="inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-lg text-white/40 transition-colors duration-200 hover:text-rose-300"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </span>
            </div>
            {p && (
              <p
                data-testid={`ajustes-nodos-prueba-${n.id}`}
                className={cn("mt-1 flex items-center gap-1 text-[10px]", p.estado === "hecha" ? (p.ok ? "text-emerald-300" : "text-amber-300") : "text-white/45")}
              >
                {p.estado === "midiendo" ? (
                  <><Loader2 className="h-3 w-3 shrink-0 animate-spin" /> Midiendo ahora…</>
                ) : (
                  <>{p.ok ? <CheckCircle2 className="h-3 w-3 shrink-0" /> : <AlertTriangle className="h-3 w-3 shrink-0" />} {p.texto}</>
                )}
              </p>
            )}
          </div>
        );
      })}

      <div className="mt-3 space-y-1.5 rounded-lg border border-white/10 bg-white/[0.02] p-2.5" data-testid="ajustes-nodos-form">
        <p className="text-[11px] font-medium text-white/70">Añadir un nodo</p>
        <input
          data-testid="ajustes-nodos-nombre" placeholder="Nombre (p. ej. Maggabox)" value={forma.nombre}
          onChange={(e) => setForma({ ...forma, nombre: e.target.value })} className={claseCampo}
        />
        <input
          data-testid="ajustes-nodos-url" placeholder="Dirección del nodo (https://…)" value={forma.url}
          onChange={(e) => setForma({ ...forma, url: e.target.value })} className={claseCampo}
        />
        <div className="flex gap-1.5">
          {(["privado", "publico"] as const).map((m) => (
            <button
              key={m} type="button" aria-pressed={forma.modo === m} data-testid={`ajustes-nodos-modo-${m}`}
              onClick={() => setForma({ ...forma, modo: m })}
              className={cn(
                "inline-flex min-h-11 flex-1 cursor-pointer items-center justify-center gap-1 rounded-lg border px-2 text-[10px] transition-colors duration-200",
                forma.modo === m
                  ? "border-emerald-400/50 bg-emerald-500/15 text-emerald-100"
                  : "border-white/12 bg-white/[0.04] text-white/55 hover:border-emerald-400/30",
              )}
            >
              {m === "privado" ? (<><Lock className="h-3 w-3" /> Privado</>) : "Público"}
            </button>
          ))}
        </div>
        {forma.modo === "privado" && (
          <>
            <input
              type="password" autoComplete="off" data-testid="ajustes-nodos-token" placeholder="Token de acceso del nodo"
              value={forma.token} onChange={(e) => setForma({ ...forma, token: e.target.value })} className={claseCampo}
            />
            <p className="flex items-center gap-1 text-[10px] text-white/40">
              <Lock className="h-3 w-3 shrink-0" /> El token se queda en este aparato: nunca viaja ni se sincroniza.
            </p>
          </>
        )}
        {error && <p data-testid="ajustes-nodos-error" className="text-[10px] text-rose-300">{error}</p>}
        <button
          type="button" data-testid="ajustes-nodos-anadir" onClick={anadir}
          className="inline-flex min-h-11 w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-emerald-400/30 bg-emerald-500/10 px-3 text-[11px] font-medium text-emerald-200 transition-colors duration-200 hover:bg-emerald-500/20"
        >
          <Plus className="h-3.5 w-3.5" /> Añadir nodo
        </button>
      </div>
    </section>
  );
}

