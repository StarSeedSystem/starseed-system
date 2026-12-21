"use client";

/**
 * Lista del mapa, POR APARATO (RAD1129). La MISMA selección que el lienzo, en texto: es también la vía
 * accesible (teclado y lectores de pantalla) a todo lo que el mapa pinta.
 *
 * Una fila por aparato —no una por señal—: nombre de la neurona, modelo/sistema, de qué cuenta es, el
 * perfil activo, su estado y su mejor calidad. Dentro, desplegable, «Antenas (n)»: cada medio por el que
 * se le oye (Wi-Fi/LAN, Bluetooth LE, relé, LoRa, USB, registro de la cuenta) con su calidad, su
 * distancia y de dónde sale su posición. «Tú» va arriba con tus otros medios abiertos como subfilas.
 * La agrupación es pura y está probada: `src/lib/network/agrupar-por-aparato.ts`.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import {
  AppWindow, Bluetooth, ChevronDown, CircleHelp, Laptop, Link2, Radio, RadioTower, Router, Server, Smartphone, Tablet, UserRound, Usb, Wifi,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { COLOR_ESTADO, TEXTO_ESTADO } from "@/lib/senales/aparatos";
import { enlaceDeSenal, ESTILO_ENLACE, valorEnlace } from "@/lib/senales/enlaces";
import { colorCalidad, textoCalidad, textoDistancia } from "@/lib/senales/mapa-3d";
import type { CentroNeurona } from "@/lib/senales/centro";
import type { MedioMapa, VivoMapa } from "@/lib/senales/tipos-vivo";
import {
  ETIQUETA_POSICION, ID_GRUPO_YO, type AntenaDeAparato, type GrupoAparato, type MedioAntena,
} from "@/lib/network/agrupar-por-aparato";
import { FotoPerfil } from "./foto-perfil";

const FILAS_INICIALES = 8;

const ICONO_MEDIO: Record<MedioAntena, typeof Wifi> = {
  lan: Wifi, router: Router, ble: Bluetooth, rele: RadioTower, lora: Radio, usb: Usb, cuenta: UserRound, enlace: Link2,
};

const TEXTO_CUENTA: Record<GrupoAparato["cuenta"], string> = {
  propia: "Tu cuenta",
  otra: "Otra cuenta",
  ninguna: "Sin cuenta StarSeed",
};
const CLASE_CUENTA: Record<GrupoAparato["cuenta"], string> = {
  propia: "border-violet-400/40 bg-violet-500/15 text-violet-100",
  otra: "border-amber-400/40 bg-amber-500/15 text-amber-100",
  ninguna: "border-white/15 bg-white/[0.05] text-white/70",
};
const CLASE_POSICION: Record<AntenaDeAparato["posicion"], string> = {
  gps: "border-emerald-400/40 bg-emerald-500/10 text-emerald-100",
  rf: "border-sky-400/40 bg-sky-500/10 text-sky-100",
  "sin-posicion": "border-white/15 bg-white/[0.04] text-white/70",
};

function iconoAparato(g: GrupoAparato) {
  const t = `${g.aparato ?? ""}`.toLowerCase();
  if (g.sinIdentificar) return CircleHelp;
  if (/móvil|ios|android/.test(t) && !/tableta/.test(t)) return Smartphone;
  if (/tableta|ipados/.test(t)) return Tablet;
  if (/servidor|linux/.test(t)) return Server;
  if (/portátil|sobremesa|macos|windows/.test(t)) return Laptop;
  const m = g.antenas[0]?.medio;
  return m ? ICONO_MEDIO[m] : CircleHelp;
}

/** «hace 3 min» desde un epoch; null si no hay dato. */
export function haceCuanto(t: number | null, ahora: number): string | null {
  if (t == null || !Number.isFinite(t)) return null;
  const s = Math.max(0, Math.round((ahora - t) / 1000));
  if (s < 60) return s < 5 ? "ahora" : `hace ${s} s`;
  const m = Math.round(s / 60);
  if (m < 60) return `hace ${m} min`;
  const h = Math.round(m / 60);
  return h < 48 ? `hace ${h} h` : `hace ${Math.round(h / 24)} d`;
}

function Calidad({ q, grande = false }: { q: number | null; grande?: boolean }) {
  return (
    <span className="flex shrink-0 flex-col items-end gap-1" title={`Calidad ${textoCalidad(q)}`}>
      <span className={cn("font-bold tabular-nums text-white/90", grande ? "text-[13px]" : "text-[11px]")}>
        {q == null ? "—" : Math.round(q * 100)}
      </span>
      <span className={cn("overflow-hidden rounded-full bg-white/[0.1]", grande ? "h-1.5 w-11" : "h-1 w-8")} aria-hidden>
        <span className="block h-full rounded-full" style={{ width: `${Math.round((q ?? 0) * 100)}%`, background: colorCalidad(q) }} />
      </span>
    </span>
  );
}

const SUBFILA = "flex min-h-[44px] w-full min-w-0 cursor-pointer items-center gap-2 rounded-lg border px-2 py-1.5 text-left transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300";

/**
 * (SEN1220R) Lo que esta antena permite, en tres líneas cortas y SOLO con datos que ya existen:
 *   · Vínculo: el enlace medido hacia ti (`enlaceDeSenal`), o «sin enlace medido»;
 *   · Ofrece: lo que la neurona declara ofrecer («ofrece: …» en su ficha pública), o «no declarado». NO son
 *     permisos: el permiso real de control remoto vive en el aparato y solo se sabe preguntándole por el canal
 *     sellado (1221), así que aquí no se afirma.
 *   · Opciones: las acciones disponibles de la señal (se ejecutan desde su ficha, que abre esta fila).
 */
export function detallesAntena(a: AntenaDeAparato, vivo: VivoMapa | null): { vinculo: string; ofrece: string; opciones: string } {
  const s = a.senal;
  const enlace = enlaceDeSenal(s, vivo);
  const vinculo = enlace ? `${enlace.etiqueta} · ${valorEnlace(enlace)}` : "sin enlace medido";
  const ofrece = s.starseed?.capabilities.find((c) => c.startsWith("ofrece: "));
  const declarado = ofrece ? ofrece.slice("ofrece: ".length) : "no declarado";
  const acciones = s.actions.filter((x) => x.enabled && x.id !== "none").map((x) => x.label);
  return { vinculo, ofrece: declarado, opciones: acciones.length ? acciones.join(", ") : "ninguna ahora" };
}

function FilaAntena({ a, vivo, seleccionId, onSeleccionar, onApuntar }: {
  a: AntenaDeAparato; vivo: VivoMapa | null; seleccionId: string | null; onSeleccionar: (id: string) => void; onApuntar: (id: string | null) => void;
}) {
  const Icono = ICONO_MEDIO[a.medio];
  const det = detallesAntena(a, vivo);
  const sel = a.senal.id === seleccionId;
  const dist = a.distanciaM == null ? "sin distancia" : `${a.posicion === "rf" ? "≈" : ""}${textoDistancia(a.distanciaM)}`;
  return (
    <li>
      <button
        type="button"
        aria-pressed={sel}
        onClick={() => onSeleccionar(a.senal.id)}
        onMouseEnter={() => onApuntar(a.senal.id)}
        onMouseLeave={() => onApuntar(null)}
        onFocus={() => onApuntar(a.senal.id)}
        onBlur={() => onApuntar(null)}
        className={cn(SUBFILA, sel ? "border-sky-400/50 bg-sky-500/[0.14]" : "border-white/[0.07] bg-white/[0.025] hover:border-white/25")}
        aria-label={`${a.etiqueta}: calidad ${a.calidad == null ? "no medible" : `${Math.round(a.calidad * 100)} de 100`}, ${dist}, posición ${ETIQUETA_POSICION[a.posicion]}. Abrir su ficha`}
      >
        <Icono className="h-4 w-4 shrink-0 text-sky-200/90" aria-hidden />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[11px] font-medium text-white/90">{a.etiqueta}</span>
          <span className="mt-0.5 flex flex-wrap items-center gap-1 text-[10px] text-white/65">
            <span className="tabular-nums">{dist}</span>
            <span className={cn("rounded-full border px-1.5 py-px text-[9px] font-semibold", CLASE_POSICION[a.posicion])}>{ETIQUETA_POSICION[a.posicion]}</span>
            {a.senal.simulated && <span className="rounded-full border border-amber-400/40 bg-amber-500/15 px-1.5 py-px text-[9px] font-semibold text-amber-100">simulador</span>}
          </span>
          <span className="mt-1 block space-y-px text-[10px] leading-snug text-white/60">
            <span className="block truncate">Vínculo: {det.vinculo}</span>
            <span className="block truncate">Ofrece: {det.ofrece}</span>
            <span className="block truncate">Opciones: {det.opciones}</span>
          </span>
        </span>
        <Calidad q={a.calidad} />
      </button>
    </li>
  );
}

function FilaMedio({ m, seleccionId, onSeleccionar, onApuntar }: {
  m: MedioMapa; seleccionId: string | null; onSeleccionar: (id: string) => void; onApuntar: (id: string | null) => void;
}) {
  const sel = m.id === seleccionId;
  return (
    <li>
      <button
        type="button"
        aria-pressed={sel}
        onClick={() => onSeleccionar(m.id)}
        onMouseEnter={() => onApuntar(m.id)}
        onMouseLeave={() => onApuntar(null)}
        onFocus={() => onApuntar(m.id)}
        onBlur={() => onApuntar(null)}
        className={cn(SUBFILA, sel ? "border-sky-400/50 bg-sky-500/[0.14]" : "border-white/[0.07] bg-white/[0.025] hover:border-white/25")}
      >
        <AppWindow className="h-4 w-4 shrink-0 text-fuchsia-200/90" aria-hidden />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[11px] font-medium text-white/90">{m.etiqueta}</span>
          <span className="mt-0.5 flex items-center gap-1.5 text-[10px] text-white/65">
            <span className="size-1.5 shrink-0 rounded-full" style={{ background: m.visible ? COLOR_ESTADO.activa : COLOR_ESTADO["segundo-plano"] }} aria-hidden />
            medio abierto · {m.visible ? "a la vista" : "en segundo plano"}
          </span>
        </span>
      </button>
    </li>
  );
}

export interface ListaSenalesProps {
  /** Aparatos ya agrupados (`agruparPorAparato`): «Tú» primero. */
  grupos: readonly GrupoAparato[];
  vivo?: VivoMapa | null;
  /** Etiqueta del medio actual de «Tú» (p. ej. «Chrome 156 · localhost:9002»). */
  etiquetaYo?: string | null;
  /** ESTA neurona (nombre y foto): la fila de «Tú» la enseña. */
  centro?: CentroNeurona | null;
  /** Reloj para «última vez» (epoch ms). */
  ahora?: number;
  /** Lo elegido: `grupo:<clave>` (un aparato), un id de señal (una antena), `medio:<id>` o `yo`. */
  seleccionId: string | null;
  apuntadaId: string | null;
  onSeleccionar: (id: string | null) => void;
  onApuntar: (id: string | null) => void;
  className?: string;
  /** Hay filtros activos (si no, una lista vacía significa que no se oye nada). */
  hayFiltros?: boolean;
}

export function ListaSenales({
  grupos, vivo = null, etiquetaYo = null, centro = null, ahora = Date.now(), seleccionId, apuntadaId, onSeleccionar, onApuntar, className, hayFiltros = true,
}: ListaSenalesProps) {
  const [abiertos, setAbiertos] = useState<ReadonlySet<string>>(() => new Set());
  const [todas, setTodas] = useState(false);
  const filas = useRef(new Map<string, HTMLLIElement>());

  const yo = grupos.find((g) => g.esYo) ?? null;
  const otros = useMemo(() => grupos.filter((g) => !g.esYo), [grupos]);
  const mediosYo = vivo?.medios.filter((m) => m.padreId === "yo") ?? [];
  // El grupo al que pertenece lo elegido (un aparato, una de sus antenas o uno de sus medios).
  const grupoElegido = useMemo(() => {
    if (!seleccionId) return null;
    if (seleccionId === "yo") return ID_GRUPO_YO;
    for (const g of grupos) {
      if (g.id === seleccionId || g.antenas.some((a) => a.senal.id === seleccionId)) return g.id;
      if (vivo?.medios.some((m) => m.id === seleccionId && (m.padreId === "yo" ? g.esYo : g.antenas.some((a) => a.senal.id === m.padreId)))) return g.id;
    }
    return null;
  }, [seleccionId, grupos, vivo]);

  const idxSel = otros.findIndex((g) => g.id === grupoElegido);
  const mostrarTodas = todas || idxSel >= FILAS_INICIALES;
  const visibles = mostrarTodas ? otros : otros.slice(0, FILAS_INICIALES);

  // Lo elegido en el mapa abre su fila y la trae a la vista.
  useEffect(() => {
    if (!grupoElegido) return;
    setAbiertos((s) => (s.has(grupoElegido) ? s : new Set(s).add(grupoElegido)));
    // Tras abrirse (un cuadro después), para que se vean también sus antenas.
    const raf = typeof requestAnimationFrame === "function" ? requestAnimationFrame : (f: FrameRequestCallback) => setTimeout(() => f(0), 0) as unknown as number;
    const cancelar = typeof cancelAnimationFrame === "function" ? cancelAnimationFrame : (id: number) => clearTimeout(id);
    const id = raf(() => filas.current.get(grupoElegido)?.scrollIntoView?.({ block: "nearest" }));
    return () => cancelar(id);
  }, [grupoElegido]);

  const alternar = (g: GrupoAparato) => {
    const abierto = abiertos.has(g.id);
    setAbiertos((s) => {
      const n = new Set(s);
      if (abierto) n.delete(g.id);
      else n.add(g.id);
      return n;
    });
    if (abierto) { if (grupoElegido === g.id) onSeleccionar(null); }
    else onSeleccionar(g.esYo ? ID_GRUPO_YO : g.id);
  };

  const fila = (g: GrupoAparato) => {
    const abierto = abiertos.has(g.id);
    const elegido = grupoElegido === g.id;
    const apuntado = apuntadaId === g.id || g.antenas.some((a) => a.senal.id === apuntadaId);
    const enlace = g.representante ? vivo?.enlaces.get(g.representante.id) ?? null : null;
    const medios = g.esYo ? mediosYo : (vivo?.medios.filter((m) => g.antenas.some((a) => a.senal.id === m.padreId)) ?? []);
    const Icono = iconoAparato(g);
    const foto = g.perfil?.foto ?? (g.esYo && centro?.avatar.modo === "foto" ? centro.avatar.url : null);
    const usuario = g.perfil?.usuario ? `@${g.perfil.usuario.replace(/^@/, "")}` : null;
    const ultima = g.esYo ? null : haceCuanto(g.ultimaVez, ahora);
    const nSub = g.antenas.length + medios.length + (g.esYo ? 1 : 0);
    const panel = `antenas-${g.id.replace(/[^a-zA-Z0-9_-]/g, "_")}`;
    return (
      <li key={g.id} ref={(el) => { if (el) filas.current.set(g.id, el); else filas.current.delete(g.id); }} className="min-w-0 max-w-full" data-grupo={g.id}>
        <button
          type="button"
          aria-expanded={abierto}
          aria-controls={panel}
          onClick={() => alternar(g)}
          onMouseEnter={() => onApuntar(g.id)}
          onMouseLeave={() => onApuntar(null)}
          onFocus={() => onApuntar(g.id)}
          onBlur={() => onApuntar(null)}
          className={cn(
            "flex min-h-[44px] w-full min-w-0 cursor-pointer items-start gap-2.5 rounded-xl border px-2.5 py-2 text-left transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300",
            elegido ? "border-sky-400/55 bg-sky-500/[0.13]" : apuntado ? "border-white/30 bg-white/[0.06]" : g.esYo ? "border-sky-400/25 bg-sky-500/[0.05] hover:border-sky-400/45" : "border-white/[0.08] bg-white/[0.025] hover:border-white/25",
            g.estado === "desconectada" && !elegido && "opacity-75",
          )}
        >
          {/* El aparato (su tipo) con su estado; la cara del perfil va en su línea, pequeña */}
          <span className="relative mt-0.5 inline-flex shrink-0">
            <span
              className={cn(
                "inline-flex size-9 items-center justify-center rounded-full border-2",
                g.esYo ? "border-sky-300/70 bg-sky-500/15" : g.cuenta === "propia" ? "border-violet-300/50 bg-violet-500/10" : g.cuenta === "otra" ? "border-amber-300/50 bg-amber-500/10" : "border-white/20 bg-white/[0.05]",
              )}
            >
              <Icono className={cn("h-[18px] w-[18px]", g.esYo ? "text-sky-100" : "text-white/85")} aria-hidden />
            </span>
            {g.estado && (
              <span className="absolute -bottom-0.5 -right-0.5 size-3 rounded-full border-2 border-[#0b0f17]" style={{ background: COLOR_ESTADO[g.estado] }} aria-hidden />
            )}
          </span>

          <span className="min-w-0 flex-1">
            <span className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1">
              <span className="min-w-0 max-w-full truncate text-[12.5px] font-semibold text-white">{g.nombre}</span>
              {g.esYo && <span className="shrink-0 rounded-full border border-sky-300/50 bg-sky-400/20 px-1.5 py-px text-[9px] font-bold uppercase tracking-wider text-sky-50">tú</span>}
              <span className={cn("shrink-0 rounded-full border px-1.5 py-px text-[9px] font-bold uppercase tracking-wider", CLASE_CUENTA[g.cuenta])}>{TEXTO_CUENTA[g.cuenta]}</span>
              {g.simulado && <span className="shrink-0 rounded-full border border-amber-400/40 bg-amber-500/15 px-1.5 py-px text-[9px] font-bold uppercase tracking-wider text-amber-100">simulador</span>}
            </span>
            <span className="mt-0.5 block truncate text-[10.5px] text-white/70">
              {g.sinIdentificar
                ? `${g.antenas.length} ${g.antenas.length === 1 ? "faro" : "faros"} sin neurona ni nombre · se confirma al sincronizar`
                : [
                    g.aparato ?? (g.cuenta === "ninguna" ? g.representante?.signalType ?? null : "modelo no declarado"),
                    g.hermano ? "comparte tu neurona" : null,
                    g.esYo ? (etiquetaYo ?? "este aparato") : null,
                  ].filter(Boolean).join(" · ")}
            </span>
            {g.perfil && (
              <span className="mt-1 flex min-w-0 items-center gap-1.5 text-[10.5px]" title={g.perfil.fuente === "tu-cuenta" ? "Perfil activo de tu cuenta" : "Lo que esa cuenta decidió mostrar en el radar público"}>
                <FotoPerfil url={foto} iniciales={g.perfil.nombre.slice(0, 1).toUpperCase()} size={16} color="#a78bfa" />
                <span className="min-w-0 truncate text-white/85" title={g.perfil.nombre}>{g.perfil.nombre}</span>
                {usuario && <span className="shrink-0 text-violet-200">{usuario}</span>}
              </span>
            )}
            {/* Estado, última vez y enlace; el desplegable se queda a la derecha y baja de línea solo si no cabe */}
            <span className="mt-1 flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1 text-[10.5px] text-white/70">
              {g.estado && (
                <span className="inline-flex items-center gap-1 whitespace-nowrap">
                  <span className="size-1.5 shrink-0 rounded-full" style={{ background: COLOR_ESTADO[g.estado] }} aria-hidden />
                  {TEXTO_ESTADO[g.estado]}
                </span>
              )}
              {ultima && g.estado !== "activa" && <span className="whitespace-nowrap">{g.estado ? "· " : ""}{g.estado === "desconectada" ? "última vez " : "oído "}{ultima}</span>}
              {enlace && !(g.estado === "desconectada" && enlace.clase === "sin-enlace") && (
                <span className="inline-flex min-w-0 max-w-full items-center gap-1">
                  ·
                  <span aria-hidden className="inline-block h-0 w-3 shrink-0 border-t-2" style={{ borderColor: ESTILO_ENLACE[enlace.clase].color, borderStyle: ESTILO_ENLACE[enlace.clase].discontinua ? "dotted" : "solid" }} />
                  <span className="truncate tabular-nums">{valorEnlace(enlace, g.estado)}</span>
                </span>
              )}
              <span className="ml-auto inline-flex shrink-0 flex-nowrap items-center gap-0.5 whitespace-nowrap rounded-md border border-white/15 bg-white/[0.06] px-1.5 py-0.5 text-[10.5px] font-medium text-white/90">
                {g.esYo ? "Medios" : "Antenas"} ({nSub})
                <ChevronDown className={cn("h-3 w-3 transition-transform duration-200", abierto && "rotate-180")} aria-hidden />
              </span>
            </span>
          </span>

          <span className="flex w-11 shrink-0 flex-col items-end pt-0.5">
            {!g.esYo ? <Calidad q={g.mejorCalidad} grande /> : <span className="text-right text-[10px] font-semibold leading-tight text-sky-100">en el centro</span>}
          </span>
        </button>

        {abierto && (
          <ul id={panel} className="mt-1 space-y-1 border-l border-white/10 pl-2.5 ml-[21px]" aria-label={`${g.esYo ? "Medios y antenas" : "Antenas"} de ${g.nombre}`}>
            {g.esYo && (
              <li>
                <button
                  type="button"
                  aria-pressed={seleccionId === "yo"}
                  onClick={() => onSeleccionar("yo")}
                  className={cn(SUBFILA, seleccionId === "yo" ? "border-sky-400/50 bg-sky-500/[0.14]" : "border-white/[0.07] bg-white/[0.025] hover:border-white/25")}
                >
                  <AppWindow className="h-4 w-4 shrink-0 text-sky-200/90" aria-hidden />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[11px] font-medium text-white/90">{etiquetaYo ?? "Este medio"}</span>
                    <span className="mt-0.5 flex items-center gap-1.5 text-[10px] text-white/65">
                      <span className="size-1.5 shrink-0 rounded-full" style={{ background: COLOR_ESTADO.activa }} aria-hidden />
                      desde aquí miras el mapa · ver la ficha de «Tú»
                    </span>
                  </span>
                </button>
              </li>
            )}
            {medios.map((m) => <FilaMedio key={m.id} m={m} seleccionId={seleccionId} onSeleccionar={onSeleccionar} onApuntar={onApuntar} />)}
            {g.antenas.map((a) => <FilaAntena key={a.senal.id} a={a} vivo={vivo} seleccionId={seleccionId} onSeleccionar={onSeleccionar} onApuntar={onApuntar} />)}
          </ul>
        )}
      </li>
    );
  };

  return (
    <div className={cn("w-full min-w-0 max-w-full overflow-x-clip", className)}>
      <ul className="space-y-1.5" aria-label="Aparatos detectados">
        {yo && fila(yo)}
        {visibles.map(fila)}
      </ul>
      {otros.length === 0 && (
        <p className="mt-1.5 rounded-xl border border-dashed border-white/15 px-3 py-4 text-center text-[11px] leading-snug text-white/65">
          {hayFiltros
            ? "Ningún aparato con estos filtros. Quita algún filtro o pulsa «Sondear» para volver a escuchar todas las fuentes."
            : "Todavía no se oye ningún aparato. Pulsa «Sondear» para escuchar todas las fuentes o «Escanear BLE» para buscar dispositivos cercanos."}
        </p>
      )}
      {otros.length > FILAS_INICIALES && !mostrarTodas && (
        <button
          type="button"
          onClick={() => setTodas(true)}
          className="mt-1.5 inline-flex min-h-[44px] w-full cursor-pointer items-center justify-center gap-1 rounded-lg border border-white/10 bg-white/[0.03] text-[11px] font-medium text-white/75 transition-colors duration-200 hover:border-white/25 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300"
        >
          <ChevronDown className="h-3.5 w-3.5" /> Ver los {otros.length - FILAS_INICIALES} aparatos restantes
        </button>
      )}
    </div>
  );
}

export default ListaSenales;
