"use client";

/** INT1222 · «Internet gratuito»: aceptar ser router de la malla pública, ver el límite de cada antena y ponerlo a mano.
 * Contrato: `architecture/internet-gratuito-malla-1222.md`. */
import { useState, useSyncExternalStore } from "react";
import { gratuitoActivo, GRATUITO_APAGADO, TERMINOS } from "@/lib/malla/internet-gratuito/ajustes";
import type { ConPantallaApagada } from "@/lib/malla/internet-gratuito/despierto";
import type { Antena, LimiteAntena, OfertaInternet } from "@/lib/malla/internet-gratuito/limites-antena";
import { AvisoCompania } from "./aviso-compania";
import { PanelWifiGratis } from "@/components/neurona/panel-wifi-gratis";
import { activarInternetGratuito, cambiarGratuito, estadoPuerta, suscribirPuerta } from "@/lib/malla/puerta/servicio";

const NOMBRE: Record<Antena, string> = {
  cable: "Cable", wifi: "Wi‑Fi", halow: "Wi‑Fi HaLow", bluetooth: "Bluetooth", movil: "4G / 5G", lora: "LoRa", nfc: "NFC",
};
const MOTIVO_LIMITE: Record<LimiteAntena["motivo"], string> = {
  ok: "automático", manual: "puesto a mano", bateria: "no ofreces por batería baja", "bateria-justa": "a la mitad por batería justa",
  "sin-capacidad": "sin capacidad libre", "solo-senal": "solo señales y texto, no internet",
};
const OFERTA: Record<OfertaInternet["motivo"], string> = {
  libre: "Compartes tu conexión con la malla.",
  "limitada-con-permiso": "Compartes tus datos limitados hasta el tope que escribiste.",
  apagado: "Apagado.",
  "sin-internet": "Este aparato no tiene internet ahora: ayuda como relevo y usa el de la malla.",
  bateria: "Batería baja: no se comparte hasta que cargue. Este aparato puede seguir usando el internet de la malla.",
  limitada: "Tu conexión es limitada: no se comparte. Este aparato sigue ayudando como relevo.",
  desconocida: "No se sabe si tu conexión tiene límite de datos, así que no se comparte. Dilo abajo, con los botones de tipo de conexión.",
  "tope-dia": "Ya se compartió el tope de datos de hoy. Mañana sigue solo.",
};
// INT1222-R · Solo Android: los demás sistemas no contestan aquí.
const PANTALLA: Record<NonNullable<ConPantallaApagada>, string> = {
  sigue: "Con la pantalla apagada sigue compartiendo si está cargando o si alguien lo está usando.",
  "puede-parar": "Con la pantalla apagada puede dejar de compartir. Se arregla con la próxima versión de la app.",
};
const velocidad = (kbps: number): string => (kbps >= 1000 ? `${(kbps / 1000).toLocaleString("es", { maximumFractionDigits: 1 })} Mb/s` : `${Math.round(kbps)} kb/s`);
const numero = (v: string): number => {
  const n = Number.parseInt(v, 10);
  return Number.isFinite(n) && n > 0 ? n : 0;
};

const CAMPO = "w-24 rounded-lg border border-white/15 bg-black/20 px-2 py-1 text-right text-[11px] text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-300";
const BOTON = "rounded-xl border px-3 py-2 text-[11px] font-medium text-white transition-colors duration-200 cursor-pointer disabled:cursor-not-allowed disabled:opacity-50";

export function TarjetaInternetGratuito() {
  const s = useSyncExternalStore(suscribirPuerta, estadoPuerta, estadoPuerta);
  const g = s.gratuito ?? GRATUITO_APAGADO;
  const encendido = gratuitoActivo(g);
  const [leyendo, setLeyendo] = useState(false);
  const [acepto, setAcepto] = useState(false);
  const [fallo, setFallo] = useState<string | null>(null);
  // Permiso de datos limitados: se escriben los dos números y se guarda a propósito.
  const [kbps, setKbps] = useState<string | null>(null);
  const [mbDia, setMbDia] = useState<string | null>(null);
  const vKbps = kbps ?? String(g.limitada?.kbps ?? "");
  const vMb = mbDia ?? String(g.limitada?.mbDia ?? "");

  const cambiarEstado = (on: boolean) => {
    const ok = activarInternetGratuito(on);
    setFallo(ok ? null : "No se pudo guardar en este aparato, así que no se encendió.");
    if (ok) {
      setLeyendo(false);
      setAcepto(false);
    }
  };
  const ponerManual = (antena: Antena, n: number) =>
    cambiarGratuito((x) => {
      const manualKbps = { ...x.manualKbps };
      if (n > 0) manualKbps[antena] = n;
      else delete manualKbps[antena];
      return { ...x, manualKbps };
    });
  const guardarLimitada = (permiso: { kbps: number; mbDia: number } | null) => {
    cambiarGratuito((x) => ({ ...x, limitada: permiso }));
    setKbps(null);
    setMbDia(null);
  };
  const limites = (s.gratuitoVivo?.limites ?? []).filter((l) => l.motivo !== "solo-senal");

  return (
    <section aria-label="Internet gratuito" className="space-y-2.5 rounded-xl border border-emerald-400/25 bg-emerald-500/[0.06] p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-[13px] font-semibold text-white">Internet gratuito</h3>
        {encendido ? (
          <button type="button" onClick={() => cambiarEstado(false)} className={`${BOTON} border-white/15 bg-white/[0.04] hover:bg-white/10`}>Apagar</button>
        ) : (
          !leyendo && <button type="button" onClick={() => setLeyendo(true)} className={`${BOTON} border-emerald-400/40 bg-emerald-500/20 hover:bg-emerald-500/30`}>Ver términos y encender</button>
        )}
      </div>
      {!encendido && <p className="text-[11px] text-white/75">Usa el internet de la malla pública y, a cambio, ofrece el tuyo con el mismo límite.</p>}
      {!s.nativo && <p className="text-[11px] text-amber-200/90">El navegador no puede hacer de router. Este ajuste actúa en la app instalada de StarSeed OS.</p>}
      {fallo && <p role="alert" className="text-[11px] text-rose-200">{fallo}</p>}

      {(encendido || leyendo) && <AvisoCompania />}
      {!encendido && leyendo && (
        <div className="space-y-2">
          <ul className="list-disc space-y-1 pl-4 text-[11px] text-white/80">
            {TERMINOS.map((t) => <li key={t}>{t}</li>)}
          </ul>
          <label className="flex cursor-pointer items-start gap-2 text-[11px] text-white">
            <input type="checkbox" checked={acepto} onChange={(e) => setAcepto(e.target.checked)} className="mt-0.5 h-4 w-4 cursor-pointer accent-emerald-400" />
            Acepto que este aparato sea router de la malla
          </label>
          <div className="flex gap-2">
            <button type="button" disabled={!acepto} onClick={() => cambiarEstado(true)} className={`${BOTON} border-emerald-400/40 bg-emerald-500/20 enabled:hover:bg-emerald-500/30`}>Encender</button>
            <button type="button" onClick={() => setLeyendo(false)} className={`${BOTON} border-white/15 bg-white/[0.04] hover:bg-white/10`}>Ahora no</button>
          </div>
        </div>
      )}

      {encendido && (
        <>
          <p role="status" className="text-[11px] text-white/85">{s.gratuitoVivo ? OFERTA[s.gratuitoVivo.oferta.motivo] : "Midiendo las antenas…"}</p>
          {s.gratuitoVivo?.oferta.aporta && s.pantallaApagada && <p className="text-[11px] text-white/70">{PANTALLA[s.pantallaApagada]}</p>}
          {(s.wifiGratuito === "dentro" || s.wifiGratuito === "no") && (
            <p role="status" className="text-[11px] text-white/75">
              {s.wifiGratuito === "dentro"
                ? "Este aparato está en el Wi-Fi gratuito de StarSeed. Entró solo, sin abrir la ventana."
                : "Este aparato está en el Wi-Fi gratuito de StarSeed, pero su nodo no deja pasar ahora. Se vuelve a probar solo."}
            </p>
          )}
          {s.nativo && s.gratuitoVivo && (
            <p className="text-[11px] text-white/70">
              {s.gratuitoVivo.vecinos === 0
                ? "Ninguna neurona de otra cuenta cerca. Al encontrar una, se unen solas."
                : `${s.gratuitoVivo.vecinos === 1 ? "Unida a 1 neurona" : `Unida a ${s.gratuitoVivo.vecinos} neuronas`} de otras cuentas, solo para internet y con cifrado.`}
            </p>
          )}
          {limites.length > 0 && (
            <ul className="space-y-1.5" aria-label="Límite de cada antena">
              {limites.map((l) => (
                <li key={l.antena} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-black/15 px-2.5 py-1.5">
                  <span className="text-[11px] text-white">
                    <span className="font-medium">{NOMBRE[l.antena]}</span>
                    <span className="block text-white/65">{velocidad(l.propioKbps)} para ti y {velocidad(l.mallaKbps)} para la malla · {MOTIVO_LIMITE[l.motivo]}</span>
                  </span>
                  <label className="flex items-center gap-1.5 text-[11px] text-white/70">
                    Tope a mano
                    <input
                      key={g.manualKbps[l.antena] ?? 0}
                      type="number" min={0} step={100} inputMode="numeric" placeholder="auto"
                      aria-label={`Tope a mano de ${NOMBRE[l.antena]}, en kb/s`}
                      defaultValue={g.manualKbps[l.antena] ?? ""}
                      onBlur={(e) => ponerManual(l.antena, numero(e.target.value))}
                      className={CAMPO}
                    />
                    kb/s
                  </label>
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      {encendido && s.nativo && <PanelWifiGratis />}
      {encendido && (
        <details className="text-[11px] text-white/80">
          <summary className="cursor-pointer text-white/90">Compartir también datos limitados{g.limitada ? ` · hasta ${g.limitada.mbDia} MB al día` : " · no"}</summary>
          <p className="mt-1.5">Solo si lo escribes tú. Al llegar al tope del día se detiene.</p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-1.5">Velocidad<input type="number" min={1} inputMode="numeric" value={vKbps} onChange={(e) => setKbps(e.target.value)} className={CAMPO} />kb/s</label>
            <label className="flex items-center gap-1.5">Al día<input type="number" min={1} inputMode="numeric" value={vMb} onChange={(e) => setMbDia(e.target.value)} className={CAMPO} />MB</label>
            <button type="button" disabled={!numero(vKbps) || !numero(vMb)} onClick={() => guardarLimitada({ kbps: numero(vKbps), mbDia: numero(vMb) })} className={`${BOTON} border-emerald-400/40 bg-emerald-500/20 enabled:hover:bg-emerald-500/30`}>Permitir</button>
            {g.limitada && <button type="button" onClick={() => guardarLimitada(null)} className={`${BOTON} border-white/15 bg-white/[0.04] hover:bg-white/10`}>No compartirlos</button>}
          </div>
        </details>
      )}
    </section>
  );
}
