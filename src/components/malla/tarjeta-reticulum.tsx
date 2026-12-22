"use client";

/**
 * TarjetaRedReticulum — Tarjeta «Red Reticulum» en Conexiones (DSM1222E).
 * Interruptor, campo para añadir nodo, tu dirección con QR, lista de nodos con estado.
 * Carga el servicio con import() dinámico; nada en el layout raíz.
 */

import { useEffect, useRef, useState } from "react";
import { Loader2, Network, Plus, QrCode, RefreshCw, Trash2, Wifi, WifiOff, Check, Copy, Share2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { Switch } from "@/components/ui/switch";
import { safeGet, safeSet } from "@/lib/safe-storage";
import {
  formatearEstadoNodo,
  validarUrlNodo,
  generarTextoQr,
  formatearTiempoEspera,
  MAX_NODOS,
  type EstadoMedioReticulum,
} from "./tarjeta-reticulum-helpers";
import type { ConectorReticulum } from "@/lib/malla/conectores/conector-reticulum";

const CLAVE_AJUSTES = "starseed.malla.reticulum.ajustes.v1";

const boton = "inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] transition-colors duration-200 disabled:cursor-not-allowed disabled:opacity-50";
const botonSuave = cn(boton, "border-foreground/15 bg-foreground/[0.03] text-foreground/75 hover:border-sky-400/40 hover:text-sky-200");
const botonFuerte = cn(boton, "border-sky-400/40 bg-sky-500/15 text-sky-100 hover:bg-sky-500/25");
const botonPeligro = cn(boton, "border-rose-400/40 bg-rose-500/15 text-rose-100 hover:bg-rose-500/25");

function CodigoQr({ codigo }: { codigo: string }) {
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    let vivo = true;
    setUrl(null);
    setError(false);
    import("qrcode")
      .then((m) => {
        const lib = ((m as unknown as { default?: typeof m }).default ?? m) as typeof m;
        return lib.toDataURL(codigo, { errorCorrectionLevel: "L", margin: 2, width: 320, color: { dark: "#0b1020", light: "#ffffff" } });
      })
      .then((u) => { if (vivo) setUrl(u); })
      .catch(() => { if (vivo) setError(true); });
    return () => { vivo = false; };
  }, [codigo]);
  if (error) return <p className="text-[11px] text-amber-200/80">No se pudo dibujar el QR: usa el texto de abajo.</p>;
  if (!url) {
    return (
      <div className="flex h-[240px] w-[240px] items-center justify-center rounded-xl bg-white/90">
        <Loader2 className="h-5 w-5 animate-spin text-slate-600" />
      </div>
    );
  }
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={url} alt="Código QR de tu dirección Reticulum" className="h-auto w-full max-w-[280px] rounded-xl bg-white" />;
}

function CompartirCodigo({ codigo, titulo }: { codigo: string; titulo: string }) {
  const [copiado, setCopiado] = useState(false);
  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(codigo);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 1800);
    } catch {
      /* el navegador no dejó copiar */
    }
  };
  const puedeCompartir = typeof navigator !== "undefined" && typeof navigator.share === "function";
  const compartir = async () => {
    try { await navigator.share({ title: titulo, text: codigo }); } catch { /* cancelado */ }
  };
  return (
    <div className="w-full space-y-1.5">
      <textarea
        readOnly
        value={codigo}
        onFocus={(e) => e.currentTarget.select()}
        className="h-16 w-full resize-none rounded-lg border border-foreground/10 bg-foreground/[0.03] p-2 font-mono text-[9px] leading-tight text-foreground/70"
        aria-label="Código en texto"
      />
      <div className="flex flex-wrap gap-1.5">
        <button type="button" onClick={() => void copiar()} className={botonSuave}>
          {copiado ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />} {copiado ? "Copiado" : "Copiar texto"}
        </button>
        {puedeCompartir ? (
          <button type="button" onClick={() => void compartir()} className={botonSuave}>
            <Share2 className="h-3 w-3" /> Compartir
          </button>
        ) : null}
      </div>
    </div>
  );
}

function leerAjustesGuardados(): { encendida: boolean; nodos: string[] } {
  try {
    const raw = safeGet(CLAVE_AJUSTES);
    if (!raw) return { encendida: false, nodos: [] };
    const parsed = JSON.parse(raw);
    if (typeof parsed.encendida !== "boolean" || !Array.isArray(parsed.nodos)) return { encendida: false, nodos: [] };
    return { encendida: parsed.encendida, nodos: parsed.nodos.filter((n: unknown): n is string => typeof n === "string") };
  } catch {
    return { encendida: false, nodos: [] };
  }
}

function guardarAjustes(encendida: boolean, nodos: string[]): void {
  safeSet(CLAVE_AJUSTES, JSON.stringify({ encendida, nodos }));
}

interface ServicioReticulumRef {
  aplicar: () => void;
  apagar: () => Promise<void>;
  conector: () => ConectorReticulum | null;
  fallo: () => string | null;
}

export function TarjetaRedReticulum() {
  const [encendida, setEncendida] = useState(false);
  const [nodos, setNodos] = useState<string[]>([]);
  const [nuevoNodo, setNuevoNodo] = useState("");
  const [direccion, setDireccion] = useState<string | null>(null);
  const [medios, setMedios] = useState<EstadoMedioReticulum[]>([]);
  const [falloServicio, setFalloServicio] = useState<string | null>(null);
  const [cargandoServicio, setCargandoServicio] = useState(false);
  const servicioRef = useRef<ServicioReticulumRef | null>(null);

  useEffect(() => {
    const inicial = leerAjustesGuardados();
    setEncendida(inicial.encendida);
    setNodos(inicial.nodos);
  }, []);

  useEffect(() => {
    let montado = true;
    setCargandoServicio(true);
    import("@/lib/malla/reticulum/servicio")
      .then(({ iniciarServicioReticulum }) => {
        if (!montado) return;
        const servicio = iniciarServicioReticulum({
          leerAjustes: leerAjustesGuardados,
        });
        servicioRef.current = servicio;
        const actualizar = () => {
          if (!montado) return;
          const conector = servicio.conector();
          if (conector) {
            setDireccion(conector.direccion());
            setMedios(conector.medios());
            setFalloServicio(servicio.fallo());
          } else {
            setDireccion(null);
            setMedios([]);
            setFalloServicio(servicio.fallo());
          }
        };
        servicio.aplicar();
        actualizar();
        const intervalo = setInterval(actualizar, 2000);
        return () => clearInterval(intervalo);
      })
      .catch(() => {
        if (montado) setFalloServicio("No se pudo cargar el servicio Reticulum");
      })
      .finally(() => { if (montado) setCargandoServicio(false); });
    return () => { montado = false; };
  }, []);

  const toggleEncendido = async (nuevo: boolean) => {
    setEncendida(nuevo);
    guardarAjustes(nuevo, nodos);
    servicioRef.current?.aplicar();
  };

  const agregarNodo = () => {
    const url = nuevoNodo.trim();
    if (!url || !validarUrlNodo(url)) return;
    if (nodos.length >= MAX_NODOS) return;
    const nuevos = [...nodos, url];
    setNodos(nuevos);
    setNuevoNodo("");
    guardarAjustes(encendida, nuevos);
    servicioRef.current?.aplicar();
  };

  const quitarNodo = (url: string) => {
    const nuevos = nodos.filter((n) => n !== url);
    setNodos(nuevos);
    guardarAjustes(encendida, nuevos);
    servicioRef.current?.aplicar();
  };

  const reintentarNodo = async (url: string) => {
    const conector = servicioRef.current?.conector();
    if (!conector) return;
    await conector.enlazar(url);
    servicioRef.current?.aplicar();
  };

  const textoQr = direccion ? generarTextoQr(direccion) : null;

  return (
    <section className="rounded-xl border border-foreground/10 bg-foreground/[0.02] p-3.5" aria-label="Red Reticulum">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Network className="h-4 w-4 text-emerald-300" />
          <div>
            <h3 className="text-[13px] font-semibold">Red Reticulum</h3>
            <p className="text-[11px] text-foreground/55">Una malla cifrada que une radios, Wi‑Fi e internet en una sola red sin servidores centrales.</p>
          </div>
        </div>
        <label className="flex cursor-pointer items-center gap-2">
          <Switch checked={encendida} onCheckedChange={toggleEncendido} disabled={cargandoServicio} />
          <span className="text-[11px] text-foreground/75">{encendida ? "Encendida" : "Apagada"}</span>
        </label>
      </div>

      {falloServicio && (
        <div className="mt-2 rounded-lg border border-amber-400/30 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-200">
          {falloServicio}
        </div>
      )}

      {encendida && (
        <>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={nuevoNodo}
              onChange={(e) => setNuevoNodo(e.target.value)}
              placeholder="Añadir nodo (wss://... o ws://IP-privada)"
              className={cn(
                "min-w-[200px] flex-1 rounded-md border bg-foreground/[0.03] px-2.5 py-1.5 text-[11px] text-foreground outline-none",
                validarUrlNodo(nuevoNodo) || !nuevoNodo ? "border-foreground/10 focus:border-sky-400/50" : "border-rose-400/50 focus:border-rose-400/50",
              )}
              disabled={nodos.length >= MAX_NODOS}
              aria-label="URL del nodo Reticulum"
            />
            <button
              type="button"
              onClick={agregarNodo}
              disabled={!validarUrlNodo(nuevoNodo) || nodos.length >= MAX_NODOS}
              className={cn(botonFuerte, "whitespace-nowrap")}
            >
              <Plus className="h-3.5 w-3.5" /> Añadir
            </button>
            {nodos.length >= MAX_NODOS && <span className="text-[10px] text-foreground/45">Máximo {MAX_NODOS} nodos</span>}
          </div>

          {direccion && (
            <div className="mt-3 rounded-lg border border-sky-400/20 bg-sky-500/5 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                <div className="flex items-center gap-1.5">
                  <QrCode className="h-4 w-4 text-sky-300" />
                  <span className="text-[11px] font-medium text-foreground">Tu dirección Reticulum</span>
                </div>
                <button
                  type="button"
                  onClick={() => navigator.clipboard.writeText(direccion)}
                  className={botonSuave}
                  title="Copiar dirección"
                >
                  <Copy className="h-3.5 w-3.5" />
                </button>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="flex flex-col items-center gap-2">
                  <CodigoQr codigo={textoQr!} />
                  <CompartirCodigo codigo={textoQr!} titulo="Dirección Reticulum (StarSeed)" />
                </div>
                <div className="space-y-2">
                  <p className="text-[11px] leading-snug text-foreground/60">
                    Enséñale este código a otro aparato StarSeed para vincularos por Reticulum.
                    La dirección no lleva nombre ni cuenta: solo 32 caracteres hexadecimales.
                  </p>
                  <textarea
                    readOnly
                    value={direccion}
                    onFocus={(e) => e.currentTarget.select()}
                    className="h-14 w-full resize-none rounded-lg border border-foreground/10 bg-foreground/[0.03] p-2 font-mono text-[9px] leading-tight text-foreground/70"
                    aria-label="Dirección en hexadecimal"
                  />
                </div>
              </div>
            </div>
          )}

          <div className="mt-3">
            <p className="text-[11px] font-medium text-foreground/80">Nodos configurados ({nodos.length}/{MAX_NODOS})</p>
            {nodos.length === 0 ? (
              <p className="mt-2 text-[11px] text-foreground/45">Sin nodos. Añade uno arriba para conectar a la red Reticulum.</p>
            ) : (
              <ul className="mt-2 space-y-2" role="list">
                {nodos.map((url) => {
                  const medio = medios.find((m) => m.url === url);
                  const estado = medio ? formatearEstadoNodo(medio) : "Desconectado";
                  const esConectado = medio?.conectado ?? false;
                  const esApagado = medio?.apagadoPor !== undefined;
                  const fallos = medio?.fallos ?? 0;
                  return (
                    <li key={url} className="rounded-lg border border-foreground/10 bg-foreground/[0.03] p-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2">
                          <Wifi className={cn("h-3.5 w-3.5 shrink-0", esConectado ? "text-emerald-300" : esApagado ? "text-rose-300" : "text-foreground/30")} />
                          <div className="min-w-0">
                            <p className="truncate font-mono text-[11px] text-foreground">{url}</p>
                            <p className={cn("truncate text-[10px]", esConectado ? "text-emerald-300" : esApagado ? "text-rose-300" : "text-amber-300")}>
                              {estado}
                              {fallos > 0 && !esConectado && !esApagado && ` (intento ${fallos}/3)`}
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5">
                          {(!esConectado || esApagado) && (
                            <button
                              type="button"
                              onClick={() => void reintentarNodo(url)}
                              className={botonSuave}
                              title="Volver a probar"
                              disabled={cargandoServicio}
                            >
                              <RefreshCw className="h-3.5 w-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => quitarNodo(url)}
                            className={botonPeligro}
                            title="Quitar nodo"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </>
      )}

      {!encendida && (
        <p className="mt-3 text-[11px] text-foreground/50">
          Activa el interruptor para conectar a la red Reticulum. Los nodos que añadas se guardan y se reconectan automáticamente.
        </p>
      )}
    </section>
  );
}

export default TarjetaRedReticulum;