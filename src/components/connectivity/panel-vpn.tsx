"use client";

/**
 * VPN1223B · La VPN propia de StarSeed OS: perfiles de WireGuard o un nodo propio, qué va por ella, qué pasa si cae y
 * cuándo se enciende sola. El mismo panel sirve en Señales y en el Centro de Control. El motor vive en la app instalada;
 * en la web se dice y ya. Nunca muestra una clave privada, salvo el guion del nodo, que se enseña una sola vez.
 * Contrato: `architecture/vpn-y-malla-1223.md`.
 */

import { useId, useState, useSyncExternalStore, type ReactNode } from "react";
import { ArrowDown, ArrowUp, ChevronDown, Copy, FileUp, Gauge, Loader2, Pause, Play, Plus, Server, Shield, ShieldAlert, ShieldCheck, Trash2, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { estadoProxyNativo, suscribirProxyNativo } from "@/lib/malla/puerta/proxy-nativo";
import { useVpnPropia, vpnPropia, type AjustesVpn, type CambioAjustes, type EstadoVpnPropia, type PerfilVpn, type RespuestaVpn, type Via, type VpnPropia } from "@/lib/network/vpn-propia";
import { VpnInvitaciones } from "./vpn-invitaciones"; // VPN1223F
import { SugerenciaServidor } from "@/components/servidores-starseed/sugerencia-servidor";
import { VpnSistema } from "./vpn-sistema"; // VPN1224A

const CAJA = "rounded-xl border border-slate-400/25 bg-slate-400/[0.06]";
const CAMPO = "min-w-0 rounded-lg border border-slate-400/30 !bg-black/30 px-2 py-1.5 text-xs text-inherit placeholder:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-sky-400";
const BOTON = "inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-slate-400/30 bg-slate-400/10 px-2.5 py-1.5 text-xs font-medium transition-colors duration-200 hover:bg-slate-400/20 disabled:cursor-not-allowed disabled:opacity-45";
const FUERTE = "border-sky-400/50 bg-sky-500/20 hover:bg-sky-500/30";

const NOMBRE_VIA: Record<Via, string> = { vpn: "Por la VPN", directo: "Directo", malla: "Por la malla", bloquear: "Bloqueado" };
const DIAS = ["D", "L", "M", "X", "J", "V", "S"];
const NOMBRE_DIA = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];

/** Ajustes preparados: cada uno solo cambia lo suyo; reglas, redes y perfiles se quedan como estaban. */
export const PREPARADOS: Array<{ id: string; nombre: string; detalle: string; ajustes: CambioAjustes }> = [
  { id: "todo", nombre: "Todo por la VPN", detalle: "Lo que visitas va por ella y se corta si cae.", ajustes: { modo: "manual", navegador: "todo", corte: true } },
  { id: "fuera", nombre: "Solo fuera de casa", detalle: "Se enciende sola en redes que no sean de confianza.", ajustes: { modo: "auto", navegador: "todo", corte: true, auto: { redesNuevas: true } } },
  { id: "sitios", nombre: "Solo algunos sitios", detalle: "Únicamente los que añadas abajo.", ajustes: { modo: "manual", navegador: "lista" } },
  { id: "prestar", nombre: "Prestar sin mostrar mi IP", detalle: "Lo que prestas a otras neuronas sale por ella; lo tuyo, directo.", ajustes: { modo: "manual", navegador: "nada", prestado: "vpn", corte: true } },
];

export const tamano = (b: number): string => (b < 1024 * 1024 ? `${Math.round(b / 1024)} KB` : b < 1024 ** 3 ? `${(b / 1024 ** 2).toFixed(1)} MB` : `${(b / 1024 ** 3).toFixed(2)} GB`);
const hora = (t: number) => new Date(t).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

type Mandar = (orden: string, datos?: Record<string, unknown>) => Promise<RespuestaVpn | null>;

function Plegable({ titulo, resumen, abierto = false, children }: { titulo: string; resumen?: string; abierto?: boolean; children: ReactNode }) {
  return (
    <details open={abierto} className={cn(CAJA, "group")}>
      <summary className="flex cursor-pointer list-none items-center gap-2 px-3 py-2.5 text-sm font-medium [&::-webkit-details-marker]:hidden">
        <span className="min-w-0 flex-1">
          {titulo}
          {resumen && <span className="block truncate text-xs font-normal opacity-60">{resumen}</span>}
        </span>
        <ChevronDown className="h-4 w-4 shrink-0 opacity-60 transition-transform duration-200 group-open:rotate-180" aria-hidden />
      </summary>
      <div className="space-y-3 border-t border-slate-400/20 px-3 py-3">{children}</div>
    </details>
  );
}

function Opciones<T extends string>({ titulo, valor, opciones, cambiar }: { titulo: string; valor: T; opciones: Array<[T, string, string?]>; cambiar: (v: T) => void }) {
  const nombre = useId();
  const detalle = opciones.find(([v]) => v === valor)?.[2];
  return (
    <fieldset className="min-w-0">
      <legend className="mb-1.5 text-xs font-medium">{titulo}</legend>
      <div className="flex flex-wrap gap-1.5">
        {opciones.map(([v, rotulo]) => (
          <label key={v} className={cn(BOTON, "has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-sky-400", v === valor && FUERTE)}>
            <input type="radio" name={nombre} className="sr-only" checked={v === valor} onChange={() => cambiar(v)} />
            {rotulo}
          </label>
        ))}
      </div>
      {detalle && <p className="mt-1 text-xs opacity-60">{detalle}</p>}
    </fieldset>
  );
}

function Casilla({ rotulo, detalle, puesta, cambiar }: { rotulo: string; detalle?: string; puesta: boolean; cambiar: (v: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-start gap-2 text-xs">
      <input type="checkbox" className="mt-0.5 h-4 w-4 cursor-pointer accent-sky-500" checked={puesta} onChange={(e) => cambiar(e.target.checked)} />
      <span>
        <span className="font-medium">{rotulo}</span>
        {detalle && <span className="block opacity-60">{detalle}</span>}
      </span>
    </label>
  );
}

/* ── Añadir un servidor ── */

function Anadir({ mandar, abierto }: { mandar: Mandar; abierto: boolean }) {
  const [texto, setTexto] = useState("");
  const [nombre, setNombre] = useState("");
  const [punto, setPunto] = useState("");
  const [guion, setGuion] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const importar = async () => {
    const r = await mandar("importar", { texto, nombre });
    if (!r) return;
    setTexto("");
    setNombre("");
    setAviso(r.ignorados?.length ? `Añadido. Tu archivo traía cosas que aquí no se usan: ${r.ignorados.join(", ")}.` : "Añadido.");
  };
  return (
    <Plegable titulo="Añadir un servidor" resumen="Archivo de WireGuard o tu propio nodo" abierto={abierto}>
      <div className="space-y-2">
        <p className="text-xs opacity-70">
          Pega aquí el archivo de WireGuard (<code>.conf</code>) que te da tu proveedor o ábrelo. Se queda solo en este aparato: ni se sincroniza ni sale de él.
        </p>
        <textarea aria-label="Archivo de WireGuard" className={cn(CAMPO, "h-24 w-full font-mono")} spellCheck={false} autoComplete="off" placeholder="[Interface] …" value={texto} onChange={(e) => setTexto(e.target.value)} />
        <div className="flex flex-wrap gap-2">
          <label className={BOTON}>
            <FileUp className="h-3.5 w-3.5" aria-hidden /> Abrir archivo
            <input
              type="file" accept=".conf,text/plain" className="sr-only"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (f && f.size < 64 * 1024) void f.text().then((t) => { setTexto(t); setNombre((n) => n || f.name.replace(/\.conf$/i, "")); });
              }}
            />
          </label>
          <input aria-label="Nombre del servidor" className={cn(CAMPO, "flex-1")} placeholder="Nombre (opcional)" value={nombre} onChange={(e) => setNombre(e.target.value)} />
          <button type="button" className={cn(BOTON, FUERTE)} disabled={!texto.trim()} onClick={() => void importar()}><Plus className="h-3.5 w-3.5" aria-hidden /> Añadir</button>
        </div>
        {aviso && <p role="status" className="text-xs opacity-80">{aviso}</p>}
      </div>
      <div className="space-y-2 border-t border-slate-400/20 pt-3">
        <p className="flex items-center gap-1.5 text-xs font-medium"><Server className="h-3.5 w-3.5" aria-hidden /> Usar un nodo tuyo como VPN</p>
        <p className="text-xs opacity-70">
          Sirve un Linux siempre encendido. Escribe la dirección pública con la que se llega a él: aquí se crean las claves y un guion que lo deja listo.
          Si está detrás de un router, hay que abrir en el router el puerto UDP hacia él. Cada aparato necesita su propio nodo o su propio archivo.
        </p>
        <div className="flex flex-wrap gap-2">
          <input aria-label="Dirección del nodo" className={cn(CAMPO, "flex-1")} placeholder="casa.ejemplo.org:51820" value={punto} onChange={(e) => setPunto(e.target.value)} />
          <button type="button" className={BOTON} disabled={!punto.trim()} onClick={() => void mandar("nodo", { punto }).then((r) => { if (r?.guion) { setGuion(r.guion); setPunto(""); } })}>Preparar el nodo</button>
        </div>
        {guion && (
          <div className="space-y-2">
            <p role="status" className="text-xs text-amber-300">
              Guárdalo ahora como <code>nodo-vpn.sh</code> y ejecútalo en el nodo con <code>sudo bash nodo-vpn.sh</code>. Lleva la clave del nodo: no lo compartas. No se vuelve a mostrar.
            </p>
            <textarea aria-label="Guion para el nodo" readOnly className={cn(CAMPO, "h-32 w-full font-mono")} value={guion} />
            <div className="flex gap-2">
              <button type="button" className={BOTON} onClick={() => void navigator.clipboard?.writeText(guion).catch(() => undefined)}><Copy className="h-3.5 w-3.5" aria-hidden /> Copiar</button>
              <button type="button" className={BOTON} onClick={() => setGuion(null)}>Ya lo guardé</button>
            </div>
          </div>
        )}
      </div>
    </Plegable>
  );
}

/* ── Cada servidor ── */

const PUNTO: Record<PerfilVpn["estado"], [string, string]> = {
  conectado: ["bg-emerald-400", "Conectado"], conectando: ["bg-amber-400 motion-safe:animate-pulse", "Conectando"], "sin-respuesta": ["bg-rose-400", "No contesta"], apagado: ["bg-slate-400", "En espera"],
};

function Perfil({ p, i, e, mandar }: { p: PerfilVpn; i: number; e: EstadoVpnPropia; mandar: Mandar }) {
  const [prueba, setPrueba] = useState<RespuestaVpn["prueba"] | "en-marcha" | null>(null);
  const [borrar, setBorrar] = useState(false);
  const ids = e.perfiles.map((x) => x.id);
  const mover = (d: -1 | 1) => { const l = [...ids]; [l[i], l[i + d]] = [l[i + d], l[i]]; void mandar("ordenar", { ids: l }); };
  const [color, texto] = PUNTO[p.estado];
  const donde = (v: { ip: string; pais: string | null } | null | undefined) => (v ? `${v.ip}${v.pais ? ` (${v.pais})` : ""}` : "no se pudo ver");
  return (
    <li className={cn(CAJA, "space-y-2 px-3 py-2.5", !p.activo && "opacity-60")} data-perfil={p.nombre}>
      <div className="flex items-center gap-2">
        <span className={cn("h-2 w-2 shrink-0 rounded-full", color)} aria-hidden />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium">{p.nombre}{e.activo === p.id && <span className="ml-1.5 text-xs font-normal text-emerald-300">en uso</span>}</span>
          <span className="block truncate text-xs opacity-60">{texto}{p.latenciaMs ? ` · ${p.latenciaMs} ms` : ""} · {p.servidor}{p.todoInternet ? "" : " · solo su red privada"}</span>
        </span>
        <button type="button" className={BOTON} aria-label={`Subir ${p.nombre}`} disabled={i === 0} onClick={() => mover(-1)}><ArrowUp className="h-3.5 w-3.5" aria-hidden /></button>
        <button type="button" className={BOTON} aria-label={`Bajar ${p.nombre}`} disabled={i === ids.length - 1} onClick={() => mover(1)}><ArrowDown className="h-3.5 w-3.5" aria-hidden /></button>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className={BOTON} disabled={prueba === "en-marcha"} onClick={() => { setPrueba("en-marcha"); void mandar("probar", { id: p.id }).then((r) => setPrueba(r?.prueba ?? null)); }}>
          {prueba === "en-marcha" ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <Gauge className="h-3.5 w-3.5" aria-hidden />} Probar
        </button>
        <button type="button" className={BOTON} aria-pressed={p.activo} onClick={() => void mandar("perfil", { id: p.id, activo: !p.activo })}>{p.activo ? "No usar" : "Usar"}</button>
        {e.perfiles.length > 1 && (
          <select aria-label={`Doble salto de ${p.nombre}`} className={cn(CAMPO, "cursor-pointer")} value={p.saltoPor ?? ""} onChange={(x) => void mandar("perfil", { id: p.id, saltoPor: x.target.value || null })}>
            <option value="">Sin doble salto</option>
            {e.perfiles.filter((x) => x.id !== p.id).map((x) => <option key={x.id} value={x.id}>Pasando antes por {x.nombre}</option>)}
          </select>
        )}
        <button type="button" className={cn(BOTON, "ml-auto", borrar && "border-rose-400/60 bg-rose-500/20")} onBlur={() => setBorrar(false)} onClick={() => (borrar ? void mandar("borrar", { id: p.id }) : setBorrar(true))}>
          <Trash2 className="h-3.5 w-3.5" aria-hidden /> {borrar ? "Sí, borrar" : "Borrar"}
        </button>
      </div>
      {p.estado === "conectado" && <p className="text-xs opacity-60">Enviado {tamano(p.subidos)} · recibido {tamano(p.bajados)}</p>}
      {prueba && prueba !== "en-marcha" && (
        <p role="status" className="text-xs">
          {!prueba.ok ? "No contesta. Revisa la dirección, el puerto y que las claves sean las de este aparato."
            : prueba.distinta === false ? `Contesta, pero los sitios ven la misma IP con ella y sin ella: ${donde(prueba.vpn)}.`
            : `Funciona (${prueba.latenciaMs} ms). Por la VPN te ven como ${donde(prueba.vpn)}; sin ella, como ${donde(prueba.directa)}.`}
        </p>
      )}
    </li>
  );
}

/* ── Reglas por sitio ── */

function Reglas({ e, ajustar }: { e: EstadoVpnPropia; ajustar: (a: CambioAjustes) => Promise<RespuestaVpn | null> }) {
  const { reglas } = e.ajustes;
  const [patron, setPatron] = useState("");
  const [via, setVia] = useState<Via>("vpn");
  const poner = async (sitio: string, v: Via) => {
    const r = await ajustar({ reglas: [...reglas.filter((x) => x.patron !== sitio), { patron: sitio, via: v, perfil: null }] });
    return Boolean(r?.ajustes.reglas.some((x) => x.patron === sitio));
  };
  const [malo, setMalo] = useState(false);
  const conRegla = new Set(reglas.map((r) => r.patron));
  const sueltos = [...new Set(e.recientes.filter((r) => r.motivo === "general").map((r) => r.host))].filter((h) => !conRegla.has(h)).slice(0, 6);
  return (
    <div className="space-y-2">
      <p className="text-xs font-medium">Reglas por sitio</p>
      {reglas.map((r, i) => (
        <div key={r.patron} className="flex flex-wrap items-center gap-2 text-xs">
          <span className="min-w-0 flex-1 truncate font-mono">{r.patron}</span>
          <select aria-label={`Camino de ${r.patron}`} className={cn(CAMPO, "cursor-pointer")} value={r.via} onChange={(x) => void ajustar({ reglas: reglas.map((y, k) => (k === i ? { ...y, via: x.target.value as Via } : y)) })}>
            {(Object.keys(NOMBRE_VIA) as Via[]).map((v) => <option key={v} value={v}>{NOMBRE_VIA[v]}</option>)}
          </select>
          {r.via === "vpn" && e.perfiles.length > 1 && (
            <select aria-label={`Servidor para ${r.patron}`} className={cn(CAMPO, "cursor-pointer")} value={r.perfil ?? ""} onChange={(x) => void ajustar({ reglas: reglas.map((y, k) => (k === i ? { ...y, perfil: x.target.value || null } : y)) })}>
              <option value="">El que esté en uso</option>
              {e.perfiles.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
            </select>
          )}
          <button type="button" className={BOTON} aria-label={`Quitar la regla de ${r.patron}`} onClick={() => void ajustar({ reglas: reglas.filter((_, k) => k !== i) })}><Trash2 className="h-3.5 w-3.5" aria-hidden /></button>
        </div>
      ))}
      <form className="flex flex-wrap gap-2" onSubmit={(x) => { x.preventDefault(); const s = patron.trim(); if (s) void poner(s, via).then((bien) => { setMalo(!bien); if (bien) setPatron(""); }); }}>
        <input aria-label="Sitio de la regla nueva" className={cn(CAMPO, "flex-1")} placeholder="ejemplo.org, 203.0.113.0/24, sitio.net:993" value={patron} onChange={(x) => { setPatron(x.target.value); setMalo(false); }} />
        <select aria-label="Camino de la regla nueva" className={cn(CAMPO, "cursor-pointer")} value={via} onChange={(x) => setVia(x.target.value as Via)}>
          {(Object.keys(NOMBRE_VIA) as Via[]).map((v) => <option key={v} value={v}>{NOMBRE_VIA[v]}</option>)}
        </select>
        <button type="submit" className={BOTON} disabled={!patron.trim()}><Plus className="h-3.5 w-3.5" aria-hidden /> Añadir</button>
      </form>
      {malo && <p role="alert" className="text-xs text-rose-300">Eso no parece un sitio ni una dirección.</p>}
      <p className="text-xs opacity-60">Vale para el sitio y todo lo que cuelga de él. Si dos reglas coinciden, gana la más concreta.</p>
      {sueltos.length > 0 && (
        <div className="space-y-1">
          <p className="text-xs opacity-60">Visitados hace poco. Un toque y se quedan con su regla:</p>
          {sueltos.map((h) => (
            <div key={h} className="flex items-center gap-2 text-xs">
              <span className="min-w-0 flex-1 truncate font-mono opacity-80">{h}</span>
              <button type="button" className={BOTON} aria-label={`${h} siempre por la VPN`} onClick={() => void poner(h, "vpn")}>VPN</button>
              <button type="button" className={BOTON} aria-label={`${h} siempre directo`} onClick={() => void poner(h, "directo")}>Directo</button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* ── Automático ── */

function Automatico({ e, ajustar }: { e: EstadoVpnPropia; ajustar: (a: CambioAjustes) => void }) {
  const a = e.ajustes.auto;
  const h = a.horario;
  const auto = (x: Partial<AjustesVpn["auto"]>) => ajustar({ auto: x });
  const conocida = a.conocidas.find((c) => c.huella === e.red.huella);
  const [nombre, setNombre] = useState("");
  return (
    <>
      <Opciones titulo="Quién decide" valor={e.ajustes.modo} cambiar={(modo) => ajustar({ modo })} opciones={[["manual", "Yo", "Se queda como la dejes."], ["auto", "Ella sola", "Mira la red, la hora y tus datos, y se enciende o se apaga según lo de abajo."]]} />
      {e.ajustes.modo === "auto" && (
        <>
          <Casilla rotulo="Encenderse en redes que no sean de confianza" detalle="Wi-Fi de cafés, hoteles, aeropuertos…" puesta={a.redesNuevas} cambiar={(redesNuevas) => auto({ redesNuevas })} />
          <div className="space-y-1.5">
            <p className="text-xs font-medium">Redes de confianza</p>
            {a.conocidas.map((c) => (
              <div key={c.huella} className="flex items-center gap-2 text-xs">
                <span className="flex-1 truncate">{c.nombre}{c === conocida && <span className="opacity-60"> · es esta</span>}</span>
                <button type="button" className={BOTON} aria-label={`Quitar ${c.nombre}`} onClick={() => auto({ conocidas: a.conocidas.filter((x) => x !== c) })}><Trash2 className="h-3.5 w-3.5" aria-hidden /></button>
              </div>
            ))}
            {!e.red.huella ? <p className="text-xs opacity-60">Este aparato no deja saber en qué red está: se trata como una red cualquiera.</p>
              : !conocida && (
                <div className="flex gap-2">
                  <input aria-label="Nombre de esta red" className={cn(CAMPO, "flex-1")} placeholder="Casa" value={nombre} onChange={(x) => setNombre(x.target.value)} />
                  <button type="button" className={BOTON} onClick={() => { auto({ conocidas: [...a.conocidas, { huella: e.red.huella!, nombre: nombre.trim() || "Casa" }] }); setNombre(""); }}>Confiar en esta red</button>
                </div>
              )}
          </div>
          <Opciones titulo="Con datos limitados" valor={a.limitada} cambiar={(limitada) => auto({ limitada })} opciones={[["igual", "Da igual"], ["encender", "Encenderse"], ["apagar", "Apagarse"]]} />
          <div className="space-y-1.5">
            <Casilla rotulo="Encenderse en un horario" detalle="También en redes de confianza." puesta={Boolean(h)} cambiar={(si) => auto({ horario: si ? { desde: "22:00", hasta: "07:00", dias: [0, 1, 2, 3, 4, 5, 6] } : null })} />
            {h && (
              <div className="flex flex-wrap items-center gap-2 pl-6 text-xs">
                <input type="time" aria-label="Desde" className={CAMPO} value={h.desde} onChange={(x) => x.target.value && auto({ horario: { ...h, desde: x.target.value } })} />
                <span>a</span>
                <input type="time" aria-label="Hasta" className={CAMPO} value={h.hasta} onChange={(x) => x.target.value && auto({ horario: { ...h, hasta: x.target.value } })} />
                {[1, 2, 3, 4, 5, 6, 0].map((d) => (
                  <button key={d} type="button" aria-label={NOMBRE_DIA[d]} aria-pressed={h.dias.includes(d)} className={cn(BOTON, "w-7 px-0", h.dias.includes(d) && FUERTE)} onClick={() => auto({ horario: { ...h, dias: h.dias.includes(d) ? h.dias.filter((x) => x !== d) : [...h.dias, d] } })}>{DIAS[d]}</button>
                ))}
              </div>
            )}
          </div>
          <Casilla rotulo="Apagarse si ya hay otra VPN en el aparato" puesta={a.otraVpn === "apagar"} cambiar={(si) => auto({ otraVpn: si ? "apagar" : "igual" })} />
        </>
      )}
    </>
  );
}

/* ── El panel ── */

export function PanelVpn({ vpn = vpnPropia, className }: { vpn?: VpnPropia; className?: string }) {
  const e = useVpnPropia(vpn);
  const nativo = useSyncExternalStore(suscribirProxyNativo, estadoProxyNativo, () => null);
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  if (e === undefined) return <p className={cn("p-3 text-xs opacity-60", className)} role="status">Mirando la VPN de este aparato…</p>;
  if (e === null) {
    return (
      <div className={cn("space-y-3", className)}>
        <div className={cn(CAJA, "flex items-start gap-2 px-3 py-3 text-xs leading-relaxed")} role="status" data-vpn-propia="no">
          <Shield className="mt-0.5 h-4 w-4 shrink-0 opacity-60" aria-hidden />
          <span>
            <span className="block text-sm font-medium">La VPN de dentro funciona en la app instalada</span>
            Necesita la app de StarSeed OS en su última versión. Desde aquí puedes preparar la de todo el aparato.
          </span>
        </div>
        <VpnSistema />
        <SugerenciaServidor caso="vpn" />
      </div>
    );
  }

  const mandar: Mandar = async (orden, datos) => {
    setError(null);
    setOcupado(true);
    try { return await vpn.orden(orden, datos); } catch (x) { setError(x instanceof Error ? x.message : "No se pudo hacer."); return null; } finally { setOcupado(false); }
  };
  const ajustar = (ajustes: CambioAjustes) => mandar("ajustes", { ajustes });
  const a = e.ajustes;
  const hay = e.perfiles.some((p) => p.activo);
  const enUso = e.perfiles.find((p) => p.id === e.activo);
  const caida = e.encendida && !enUso && e.perfiles.some((p) => p.estado === "sin-respuesta");
  const [Icono, titulo]: [LucideIcon, string] = caida ? [ShieldAlert, "La VPN no contesta"] : e.encendida ? [ShieldCheck, enUso ? `Por «${enUso.nombre}»` : "Encendida"] : [Shield, "VPN apagada"];
  const alternar = async () => {
    // En automático, tocar el botón es tomar el mando: pasa a manual con lo que se acaba de pedir.
    if (a.modo === "auto") await ajustar({ modo: "manual" });
    await mandar(e.encendida ? "apagar" : "encender");
  };

  return (
    <section aria-label="VPN" data-vpn-propia={caida ? "caida" : e.encendida ? "encendida" : "apagada"} className={cn("space-y-3", className)}>
      <div className={cn("space-y-3 rounded-2xl border px-4 py-3.5", caida ? "border-rose-400/40 bg-rose-500/10" : e.encendida ? "border-emerald-400/40 bg-emerald-500/10" : "border-slate-400/25 bg-slate-400/[0.06]")}>
        <div className="flex items-center gap-3">
          <Icono className={cn("h-7 w-7 shrink-0", caida ? "text-rose-300" : e.encendida ? "text-emerald-300" : "opacity-60")} aria-hidden />
          <div className="min-w-0 flex-1" role="status">
            <p className="text-xs opacity-60">Solo dentro de StarSeed OS</p>
            <p className="truncate text-sm font-semibold">{titulo}</p>
            <p className="text-xs opacity-70">
              {caida ? (a.corte ? "Lo que iba por ella está cortado. La malla y StarSeed siguen." : "Mientras tanto sales directo, con tu IP a la vista.") : `${e.pausaHasta ? `En pausa hasta las ${hora(e.pausaHasta)}` : e.motivo}${enUso?.latenciaMs ? ` · ${enUso.latenciaMs} ms` : ""}`}
            </p>
          </div>
          <button type="button" role="switch" aria-checked={e.encendida} aria-label="VPN" disabled={!hay || ocupado} onClick={() => void alternar()} className={cn("relative h-7 w-12 shrink-0 cursor-pointer rounded-full border transition-colors duration-200 disabled:cursor-not-allowed disabled:opacity-45", e.encendida ? "border-emerald-300/60 bg-emerald-500/60" : "border-slate-400/40 bg-slate-500/30")}>
            <span className={cn("absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white transition-transform duration-200", e.encendida && "translate-x-5")} />
          </button>
        </div>
        {(e.encendida || e.pausaHasta) && (
          <div className="flex flex-wrap items-center gap-2">
            {e.pausaHasta ? <button type="button" className={BOTON} onClick={() => void mandar("seguir")}><Play className="h-3.5 w-3.5" aria-hidden /> Seguir ya</button>
              : [5, 30, 120].map((m) => <button key={m} type="button" className={BOTON} onClick={() => void mandar("pausar", { minutos: m })}><Pause className="h-3.5 w-3.5" aria-hidden /> {m < 60 ? `${m} min` : `${m / 60} h`}</button>)}
          </div>
        )}
      </div>

      {error && <p role="alert" className="rounded-xl border border-rose-400/40 bg-rose-500/10 px-3 py-2 text-xs">{error}</p>}
      {e.averia && <p role="alert" className="rounded-xl border border-amber-400/40 bg-amber-500/10 px-3 py-2 text-xs">{e.averia}</p>}
      {e.encendida && nativo && !nativo.soportado && (
        <p role="alert" className="rounded-xl border border-amber-400/40 bg-amber-500/10 px-3 py-2 text-xs">
          En este sistema la app no puede llevar su navegador por la VPN: lo que visitas sale directo. Lo que prestas a otras neuronas sí puede ir por ella.
        </p>
      )}

      {/* VPN0101A · Las dos VPN, juntas: abajo del todo, la de dentro encendida se tomaba por la de todo el aparato. */}
      <VpnSistema />

      {hay && (
        <div className="grid gap-2 [grid-template-columns:repeat(auto-fit,minmax(9.5rem,1fr))]">
          {PREPARADOS.map((p) => {
            const puesto = Object.entries(p.ajustes).every(([k, v]) => k === "auto" || a[k as keyof AjustesVpn] === v);
            return (
              <button key={p.id} type="button" aria-pressed={puesto} className={cn(BOTON, "flex-col items-start justify-start gap-0.5 px-3 py-2 text-left", puesto && FUERTE)} onClick={() => void ajustar(p.ajustes)}>
                {p.nombre}
                <span className="font-normal opacity-60">{p.detalle}</span>
              </button>
            );
          })}
        </div>
      )}

      {e.perfiles.length > 0 && <ul className="space-y-2" aria-label="Servidores">{e.perfiles.map((p, i) => <Perfil key={p.id} p={p} i={i} e={e} mandar={mandar} />)}</ul>}
      <VpnInvitaciones mias={e.perfiles.map((p) => p.publica)} importar={(texto, nombre) => mandar("importar", { texto, nombre })} />
      <Anadir mandar={mandar} abierto={!e.perfiles.length} />
      {!e.perfiles.length && <SugerenciaServidor caso="vpn" />}

      {e.perfiles.length > 0 && (
        <>
          <Plegable titulo="Qué va por la VPN" resumen={`Navegador: ${{ todo: "todo", lista: "solo tus sitios", nada: "nada" }[a.navegador]} · Prestado: ${a.prestado === "vpn" ? "sí" : "no"}`}>
            <Opciones titulo="Lo que visitas dentro de StarSeed OS" valor={a.navegador} cambiar={(navegador) => void ajustar({ navegador })} opciones={[["todo", "Todo", "Todo menos lo que digan tus reglas y tu red de casa."], ["lista", "Solo mis sitios", "Únicamente los sitios con una regla «Por la VPN»."], ["nada", "Nada", "Tu navegador sale directo."]]} />
            <Opciones titulo="El internet que prestas a otras neuronas" valor={a.prestado} cambiar={(prestado) => void ajustar({ prestado })} opciones={[["directo", "Directo", "Sale con tu IP de siempre."], ["vpn", "Por la VPN", "Quien use tu internet sale con la IP de la VPN, no con la tuya."]]} />
            <Opciones titulo="Los servicios de StarSeed" valor={a.starseed} cambiar={(starseed) => void ajustar({ starseed })} opciones={[["directo", "Directo", "Lo más rápido para mensajes y sincronización."], ["vpn", "Por la VPN", "Si la VPN cae, siguen directos: tus mensajes no se paran nunca."]]} />
            <Reglas e={e} ajustar={ajustar} />
          </Plegable>

          <Plegable titulo="Si algo falla" resumen={a.corte ? "Se corta solo lo que iba por la VPN" : "Sigue directo"}>
            <Casilla rotulo="Cortar si la VPN cae" detalle="Solo lo que iba por ella. La malla, las llamadas, el Bluetooth y la sincronización siguen." puesta={a.corte} cambiar={(corte) => void ajustar({ corte })} />
            <Opciones titulo="Si te quedas sin internet propio" valor={a.sinInternet} cambiar={(sinInternet) => void ajustar({ sinInternet })} opciones={[["malla", "Seguir por la malla", "Sales por una neurona vecina, sin tu VPN: el sitio ve la IP de esa neurona."], ["cortar", "Esperar", "Lo que iba por la VPN espera a que vuelva tu internet."]]} />
          </Plegable>

          <Plegable titulo="Automático" resumen={a.modo === "auto" ? e.motivo : "Apagado: decides tú"}><Automatico e={e} ajustar={(x) => void ajustar(x)} /></Plegable>

          <Plegable titulo="Ajustes finos" resumen="Qué servidor, descanso y DNS">
            <Opciones titulo="Qué servidor usar" valor={a.eleccion} cambiar={(eleccion) => void ajustar({ eleccion, ...(eleccion === "fija" && !a.perfilFijo ? { perfilFijo: e.perfiles[0].id } : {}) })} opciones={[["orden", "El primero que conteste", "En el orden de la lista; si uno cae, entra el siguiente."], ["rapida", "El más rápido", "Los mide cada media hora y cambia si otro es claramente mejor."], ["rotar", "Ir rotando", "Cambia de servidor cada cierto tiempo."], ["fija", "Siempre el mismo", "Si cae, no entra otro."]]} />
            {a.eleccion === "fija" && (
              <select aria-label="Servidor fijo" className={cn(CAMPO, "w-full cursor-pointer")} value={a.perfilFijo ?? ""} onChange={(x) => void ajustar({ perfilFijo: x.target.value })}>
                {e.perfiles.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
              </select>
            )}
            {a.eleccion === "rotar" && (
              <label className="flex items-center gap-2 text-xs">Cada
                <select className={cn(CAMPO, "cursor-pointer")} value={a.rotarHoras} onChange={(x) => void ajustar({ rotarHoras: Number(x.target.value) })}>
                  {[...new Set([1, 3, 6, 12, 24, 72, 168, a.rotarHoras])].sort((x, y) => x - y).map((n) => <option key={n} value={n}>{n < 48 ? `${n} h` : `${n / 24} días`}</option>)}
                </select>
              </label>
            )}
            <label className="flex items-center gap-2 text-xs">Descansar sin uso
              <select className={cn(CAMPO, "cursor-pointer")} value={a.reposoMin} onChange={(x) => void ajustar({ reposoMin: Number(x.target.value) })}>
                {[...new Set([0, 5, 15, 60, a.reposoMin])].sort((x, y) => x - y).map((n) => <option key={n} value={n}>{n ? `a los ${n} min` : "nunca"}</option>)}
              </select>
              <span className="opacity-60">Ahorra batería; vuelve sola al usarla.</span>
            </label>
            <label className="block space-y-1 text-xs">
              <span className="font-medium">DNS (quién traduce los nombres de los sitios)</span>
              <input key={a.dns.join()} className={cn(CAMPO, "w-full")} defaultValue={a.dns.join(", ")} placeholder="Los del servidor" onBlur={(x) => { const dns = x.target.value.split(/[\s,]+/).filter(Boolean); if (dns.join() !== a.dns.join()) void ajustar({ dns }); }} />
              <span className="block opacity-60">Se les pregunta por dentro de la VPN. Vacío: los que traiga cada servidor.</span>
            </label>
          </Plegable>

          <Plegable titulo="Qué ha pasado" resumen={e.sucesos[0] ? `${hora(e.sucesos[0].en)} · ${e.sucesos[0].texto}` : "Nada todavía"}>
            <ul className="space-y-1 text-xs">{e.sucesos.slice(0, 12).map((s, i) => <li key={`${s.en}-${i}`}><span className="opacity-60">{hora(s.en)}</span> {s.texto}</li>)}</ul>
            {e.recientes.length > 0 && (
              <>
                <p className="text-xs font-medium">Últimas conexiones</p>
                <ul className="space-y-1 text-xs">{e.recientes.slice(0, 12).map((r, i) => <li key={`${r.en}-${i}`} className="flex gap-2"><span className="min-w-0 flex-1 truncate font-mono">{r.host}</span><span className="opacity-60">{NOMBRE_VIA[r.via]}</span></li>)}</ul>
              </>
            )}
            <p className="text-xs opacity-60">Se guarda solo en la memoria de este aparato y se borra al cerrar la app.</p>
          </Plegable>
        </>
      )}

      <p className="text-xs leading-relaxed opacity-60">
        La VPN lleva lo que visitas dentro de StarSeed OS y, si quieres, el internet que prestas; no los demás programas del aparato. La malla, el Bluetooth, las llamadas y la
        sincronización van siempre por sus caminos de siempre: en una llamada directa, la otra persona puede ver tu IP. Al abrir la app, los primeros segundos aún salen directos.
      </p>
    </section>
  );
}
