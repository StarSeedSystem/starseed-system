"use client";

/**
 * VPN1223F · «Salir por un nodo StarSeed»: quien lleva el nodo añade sus aparatos, invita, aprueba y quita; quien recibe una
 * invitación la pega aquí y espera el sí. Si no hay nodo que lo ofrezca, no aparece nada.
 */

import { useCallback, useEffect, useState } from "react";
import { Check, Copy, Loader2, Plus, Trash2, UserPlus } from "lucide-react";
import { cn } from "@/lib/utils";
import { activarAqui, salidaVpn, type AccesoVpn, type ClienteSalida, type SalidaVpn } from "@/lib/network/salida-vpn";

const CAMPO = "min-w-0 rounded-lg border border-slate-400/30 !bg-black/30 px-2 py-1.5 text-xs text-inherit placeholder:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-sky-400";
const BOTON = "inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-slate-400/30 bg-slate-400/10 px-2.5 py-1.5 text-xs font-medium transition-colors duration-200 hover:bg-slate-400/20 disabled:cursor-not-allowed disabled:opacity-45";
const FUERTE = "border-sky-400/50 bg-sky-500/20 hover:bg-sky-500/30";
const DURA: Array<[number, string]> = [[0, "Hasta que la quite"], [1, "1 día"], [7, "7 días"], [30, "30 días"], [90, "90 días"]];

const fecha = (t: number) => new Date(t).toLocaleDateString([], { day: "numeric", month: "short" });
const megas = (b: number) => (b < 1e9 ? `${Math.round(b / 1e6)} MB` : `${(b / 1e9).toFixed(1)} GB`);

function aparatoDe(): string {
  const u = navigator.userAgent;
  return /Android/.test(u) ? "Android" : /iPhone|iPad/.test(u) ? "iPhone o iPad" : /Mac/.test(u) ? "Mac" : /Windows/.test(u) ? "Windows" : "Linux";
}

export interface PropsInvitaciones {
  /** Claves públicas de los servidores ya añadidos en este aparato. */
  mias: string[];
  importar: (texto: string, nombre: string) => Promise<unknown>;
  cliente?: ClienteSalida;
}

export function VpnInvitaciones({ mias, importar, cliente = salidaVpn }: PropsInvitaciones) {
  const [s, setS] = useState<SalidaVpn | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [codigo, setCodigo] = useState("");
  const [nombre, setNombre] = useState("");
  const [dias, setDias] = useState(0);
  const [nueva, setNueva] = useState<{ codigo: string; para: string } | null>(null);
  const [quitar, setQuitar] = useState<string | null>(null);

  const mirar = useCallback(async () => { const x = await cliente.ver(); if (x) setS(x); }, [cliente]);
  useEffect(() => {
    void mirar();
    const t = setInterval(() => { if (!document.hidden) void mirar(); }, 60_000);
    return () => clearInterval(t);
  }, [mirar]);
  if (!s) return null;

  const hacer = async (f: () => Promise<string | null | void>) => {
    setOcupado(true);
    setError(null);
    setAviso(null);
    try { setAviso((await f()) || null); } catch (e) { setError(e instanceof Error ? e.message : "No se pudo hacer."); } finally { await mirar(); setOcupado(false); }
  };
  const activar = async (id: string) => ((await activarAqui(cliente, id, importar)) ? `Añadido como «${s.nodo}». Está apagado: enciéndelo arriba cuando quieras.` : null);
  const anadirEste = () => hacer(async () => {
    const libre = s.accesos.find((a) => a.estado === "aprobado");
    return activar(libre ? libre.id : (await cliente.orden<{ id: string }>("pedir", { aparato: aparatoDe() })).id);
  });
  const usar = () => hacer(async () => {
    await cliente.orden("pedir", { codigo: codigo.trim(), aparato: aparatoDe() });
    setCodigo("");
    return "Pedido. Cuando te den el sí, aparecerá aquí el botón para añadirlo.";
  });
  const invitar = () => hacer(async () => {
    const para = nombre.trim();
    setNueva({ codigo: (await cliente.orden<{ codigo: string }>("invitar", { nombre: para, dias })).codigo, para });
    setNombre("");
  });
  const fuera = (id: string) => (quitar === id ? void hacer(() => cliente.orden("quitar", { id }).then(() => setQuitar(null))) : setQuitar(id));
  const botonQuitar = (id: string, quien: string, rotulo = "Quitar") => (
    <button type="button" className={cn(BOTON, quitar === id && "border-rose-400/60 bg-rose-500/20")} disabled={ocupado} aria-label={`${quitar === id ? "Sí, quitar" : rotulo} ${quien}`} onBlur={() => setQuitar(null)} onClick={() => fuera(id)}>
      <Trash2 className="h-3.5 w-3.5" aria-hidden /> {quitar === id ? "Sí, quitar" : rotulo}
    </button>
  );
  const aqui = (a: AccesoVpn) => Boolean(a.publica && mias.includes(a.publica));
  const estaAqui = s.accesos.some(aqui);

  return (
    <section aria-label="Salir por un nodo StarSeed" className="space-y-3 rounded-xl border border-slate-400/25 bg-slate-400/[0.06] px-3 py-3 text-xs">
      <div>
        <p className="text-sm font-medium">{s.nodo}</p>
        <p className="opacity-70">{s.dueno ? "Tu nodo puede ser tu VPN y la de quien tú invites. Todo lo que se haga por ella sale con la dirección de tu nodo." : "Un nodo StarSeed que ofrece VPN a quien tiene invitación."}</p>
      </div>
      {error && <p role="alert" className="text-rose-300">{error}</p>}
      {aviso && <p role="status" className="opacity-90">{aviso}</p>}

      {s.dueno && !estaAqui && (
        <button type="button" className={cn(BOTON, FUERTE)} disabled={ocupado} onClick={() => void anadirEste()}>
          {ocupado ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <Plus className="h-3.5 w-3.5" aria-hidden />} Añadir a este aparato
        </button>
      )}

      {s.accesos.length > 0 && (
        <ul className="space-y-1.5" aria-label="Mis accesos">
          {s.accesos.map((a) => (
            <li key={a.id} className="flex flex-wrap items-center gap-2">
              <span className="min-w-0 flex-1">
                {a.aparato}{aqui(a) && " · este aparato"}
                <span className="block opacity-60">{a.estado === "pendiente" ? "Esperando el sí de quien lleva el nodo" : a.estado === "aprobado" ? "Aprobado" : "Añadido"}{a.hasta ? ` · hasta el ${fecha(a.hasta)}` : ""}</span>
              </span>
              {!s.dueno && a.estado !== "pendiente" && !aqui(a) && (
                <button type="button" className={cn(BOTON, FUERTE)} disabled={ocupado} onClick={() => void hacer(() => activar(a.id))}>{a.estado === "activo" ? "Pasarlo a este aparato" : "Añadir a este aparato"}</button>
              )}
              {botonQuitar(a.id, a.aparato)}
            </li>
          ))}
        </ul>
      )}

      {!s.dueno && (
        <form className="space-y-1.5" onSubmit={(e) => { e.preventDefault(); void usar(); }}>
          <p className="font-medium">Tengo una invitación</p>
          <div className="flex flex-wrap gap-2">
            <input aria-label="Código de invitación" className={cn(CAMPO, "flex-1 font-mono")} autoComplete="off" spellCheck={false} placeholder="Pega el código" value={codigo} onChange={(e) => setCodigo(e.target.value)} />
            <button type="submit" className={BOTON} disabled={ocupado || !codigo.trim()}>Pedir acceso</button>
          </div>
          <p className="opacity-60">Quien lleva el nodo verá tu correo de StarSeed, tu tipo de aparato, cuándo te conectas y cuántos datos usas; no los sitios que visitas. Lo que hagas saldrá con la dirección de su nodo: úsalo con respeto.</p>
        </form>
      )}

      {s.dueno && (
        <div className="space-y-2 border-t border-slate-400/20 pt-3">
          <p className="font-medium">Personas invitadas</p>
          {!s.personas?.length && !s.invitaciones?.length && <p className="opacity-60">Nadie todavía. Solo entra quien apruebes aquí.</p>}
          <ul className="space-y-2" aria-label="Personas invitadas">
            {s.personas?.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-2">
                <span className="min-w-0 flex-1">
                  {p.nombre} <span className="break-all opacity-60">· {p.correo || "sin correo"} · {p.aparato}</span>
                  <span className="block opacity-60">
                    {p.estado === "pendiente" ? "Pide entrar" : p.estado === "aprobado" ? "Aprobada, aún sin añadir" : p.uso?.visto ? `Última vez el ${fecha(p.uso.visto)} · ${megas(p.uso.bytes)}` : "Añadida, sin usar"}
                    {p.hasta ? ` · hasta el ${fecha(p.hasta)}` : ""}
                  </span>
                </span>
                {p.estado === "pendiente" && <button type="button" className={cn(BOTON, FUERTE)} disabled={ocupado} aria-label={`Aprobar a ${p.nombre}`} onClick={() => void hacer(() => cliente.orden("aprobar", { id: p.id }).then(() => undefined))}><Check className="h-3.5 w-3.5" aria-hidden /> Aprobar</button>}
                {botonQuitar(p.id, `a ${p.nombre}`, p.estado === "pendiente" ? "Rechazar" : "Quitar")}
              </li>
            ))}
            {s.invitaciones?.map((i) => (
              <li key={i.id} className="flex flex-wrap items-center gap-2">
                <span className="min-w-0 flex-1">{i.nombre}<span className="block opacity-60">Invitación sin usar · caduca el {fecha(i.caduca)}</span></span>
                {botonQuitar(i.id, `la invitación de ${i.nombre}`)}
              </li>
            ))}
          </ul>
          {nueva && (
            <div className="space-y-1.5 rounded-lg border border-sky-400/40 bg-sky-500/10 px-2.5 py-2">
              <p>Manda este código a {nueva.para}. Lo pega en Señales › VPN de su StarSeed OS. Sirve una vez y no se vuelve a mostrar.</p>
              <div className="flex flex-wrap gap-2">
                <input aria-label="Código para mandar" readOnly className={cn(CAMPO, "flex-1 font-mono")} value={nueva.codigo} onFocus={(e) => e.target.select()} />
                <button type="button" className={BOTON} onClick={() => void navigator.clipboard?.writeText(nueva.codigo).catch(() => undefined)}><Copy className="h-3.5 w-3.5" aria-hidden /> Copiar</button>
                <button type="button" className={BOTON} onClick={() => setNueva(null)}>Listo</button>
              </div>
            </div>
          )}
          <form className="flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); void invitar(); }}>
            <input aria-label="Nombre de la persona" className={cn(CAMPO, "basis-full")} placeholder="Nombre de la persona" maxLength={40} value={nombre} onChange={(e) => setNombre(e.target.value)} />
            <select aria-label="Cuánto dura" className={cn(CAMPO, "cursor-pointer")} value={dias} onChange={(e) => setDias(Number(e.target.value))}>
              {DURA.map(([d, t]) => <option key={d} value={d}>{t}</option>)}
            </select>
            <button type="submit" className={BOTON} disabled={ocupado || !nombre.trim()}><UserPlus className="h-3.5 w-3.5" aria-hidden /> Crear invitación</button>
          </form>
          <p className="opacity-60">Una invitación vale para un aparato. La persona pide entrar y no pasa nada hasta que la apruebes.</p>
        </div>
      )}
    </section>
  );
}
