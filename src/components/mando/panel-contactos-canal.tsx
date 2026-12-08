"use client";

import { useCallback, useEffect, useState } from "react";
import { Check, ExternalLink, Loader2, Send, ShieldCheck, X } from "lucide-react";
import type { VistaAlcance } from "@/lib/alcance/alcance-tipos";
import { NOMBRE_ENVIO } from "@/components/mando/panel-alcance";
import { puedeEnviar } from "@/components/mando/panel-alcance";

const CHIP = "rounded-full border px-2 py-0.5 text-[11px] leading-5";
const CAMPO = "rounded-lg border border-white/15 bg-black/40 px-3 py-1.5 text-xs text-white placeholder:text-white/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300/80";
const BOTON = "inline-flex min-h-11 cursor-pointer items-center justify-center gap-1.5 rounded-lg border px-3 text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300/80 disabled:cursor-not-allowed disabled:opacity-50 motion-safe:transition-colors";

type Resultado = { ok?: boolean; error?: string; motivos?: string[]; mailto?: string; abrir?: string; copiar?: string; vista?: VistaAlcance };
type RespEnvio = { status: number; datos: Resultado };

async function pedirAlcance(url: string, corpo?: Record<string, unknown>): Promise<RespEnvio> {
  try {
    const r = await fetch(url, corpo ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) } : { cache: "no-store" });
    const datos = (await r.json().catch(() => ({}))) as Resultado;
    return { status: r.status, datos: { ...datos, error: datos.error || (r.ok ? undefined : `No se pudo (HTTP ${r.status}).`) } };
  } catch {
    return { status: 0, datos: { error: "La consola local no respondió: no se cambió nada." } };
  }
}

function makeId(dom: string, suffix: string): string {
  return `${dom}-${suffix}`.replace(/[^A-Za-z0-9_-]/g, "_");
}

export function PanelContactosCanal({ id, alMensaje }: { id: string; alMensaje?: (texto: string) => void }) {
  const dom = makeId("contactos", id);
  const [vista, setVista] = useState<VistaAlcance | null>(null);
  const [asunto, setAsunto] = useState("");
  const [cuerpo, setCuerpo] = useState("");
  const [mensaje, setMensaje] = useState<string | null>(null);
  const [cargando, setCargando] = useState(true);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [modificado, setModificado] = useState(false);
  const [abierto, setAbierto] = useState<"editar" | "aprobar" | "descartar" | null>(null);
  const [confirma, setConfirma] = useState("");
  const [notas, setNotas] = useState("");
  const [motivoDescarta, setMotivoDescarta] = useState("");
  const GIRO = "h-3.5 w-3.5 motion-safe:animate-spin";

  const cargar = useCallback(async () => {
    const r = await pedirAlcance(`/api/mando/alcance?id=${id}`);
    if (!r.datos.vista) { setError(r.datos.error || "No se pudo leer el estado del contacto."); return null; }
    setVista(r.datos.vista);
    setAsunto(r.datos.vista.asunto);
    setCuerpo(r.datos.vista.cuerpo);
    setError(null);
    setModificado(false);
    return r.datos.vista;
  }, [id]);

  useEffect(() => {
    void cargar().finally(() => setCargando(false));
  }, [cargar]);

  const avisar = (texto: string, aplicada?: VistaAlcance) => {
    setMensaje(texto);
    if (aplicada) { setVista(aplicada); setAsunto(aplicada.asunto); setCuerpo(aplicada.cuerpo); }
    alMensaje?.(texto);
  };

  const accionAlcance = async (cuerpoPeticion: Record<string, unknown>, bien: string) => {
    setOcupado(String(cuerpoPeticion.accion ?? "post"));
    setError(null);
    const r = await pedirAlcance("/api/mando/alcance", { id, ...cuerpoPeticion });
    setOcupado(null);
    if (!r.datos.ok) { setError(r.datos.motivos?.length ? r.datos.motivos.join(" ") : r.datos.error ?? "No se pudo."); return r.datos; }
    const vistaNueva = await cargar();
    avisar(bien, vistaNueva ?? undefined);
    return r.datos;
  };

  const aprobar = async () => {
    if (modificado) {
      const guardado = await accionAlcance({ accion: "editar", asunto, cuerpo }, "Borrador guardado con el texto nuevo.");
      if (!guardado?.ok) return;
    }
    await accionAlcance({ accion: "aprobar-texto" }, "Texto aprobado: la ventana de envío ya puede revisar los enlaces.");
  };

  const descartar = async () => {
    await accionAlcance({ accion: "marcar", estado: "no-contactar" }, "Contacto descartado: el destinatario pasará a la lista de supresión.");
    setAbierto(null);
  };

  const reimaginar = async (e: React.FormEvent) => {
    e.preventDefault();
    setOcupado("reimaginar");
    setError(null);
    const r = await pedirAlcance("/api/mando/imaginacion", { accion: "reimaginar", id, notas: notas.trim() });
    setOcupado(null);
    if (!r.datos.ok) return setError(r.datos.error ?? "No se pudo pedir otra versión.");
    setAbierto(null);
    setNotas("");
    avisar("Pedida otra versión: el director la encarga a la flota en su próximo ciclo.");
  };

  const marcar = async (estado: string) => {
    await accionAlcance({ accion: "marcar", estado }, `Estado de seguimiento: ${NOMBRE_ENVIO[estado as keyof typeof NOMBRE_ENVIO] || estado}.`);
  };

  const onChange = () => setModificado(true);

  /* ‑ Lo que pinta ─────────────────────────────────────────────────────── */
  const enlacesAhora = vista ? vivos(vista.enlaces, new Date()) : [];

  return (
    <div data-testid={`${dom}-contactos`} className="mt-2 grid gap-2 rounded-lg border border-amber-300/20 bg-amber-400/5 p-3 text-left" aria-label={`Contactos de ${id}`}>
      <p className="text-[11px] leading-snug text-white/80">
        Mensaje de contacto · medio <b className="text-white">{vista?.medio ?? "…"}</b> · remitente <b className="text-white">{vista?.remitente ?? "…"}</b>
      </p>
      <p className="flex flex-wrap gap-1.5">
        {vista && vista.estadoPropuesta ? <span className={`${CHIP} border-white/15 text-white/80`}>{NOMBRE_ENVIO[vista.envio as keyof typeof NOMBRE_ENVIO] ?? vista.envio}</span> : null}
        {vista ? <span className={`${CHIP} ${vista.envio === "pendiente" ? "border-amber-300/40 bg-amber-400/10 text-amber-100" : "border-white/15 text-white/80"}`}>{NOMBRE_ENVIO[vista.envio as keyof typeof NOMBRE_ENVIO]}</span> : null}
      </p>
      {cargando ? (
        <p role="status" className="flex items-center gap-1.5 text-[11px] text-white/70">
          <Loader2 className={GIRO} aria-hidden /> Leyendo el estado del contacto…
        </p>
      ) : null}
      {error ? <p role="alert" className="rounded-lg border border-rose-300/30 bg-rose-400/10 px-2 py-1.5 text-[11px] text-rose-100">{error}</p> : null}
      {mensaje ? <p role="status" className="rounded-lg border border-amber-300/25 bg-amber-400/10 px-2 py-1.5 text-[11px] text-amber-100">{mensaje}</p> : null}
      {vista && !vista.destinatario ? (
        <p className="text-[11px] leading-snug text-amber-100">Sin canal publicado por la entidad: no hay destinatario honesto (R1) hasta que la ficha tenga uno.</p>
      ) : null}
      {vista ? (
        <>
          <div className="grid gap-1.5">
            <label htmlFor={`${dom}-asunto`} className="text-[11px] font-medium text-white/85">Asunto</label>
            <input
              id={`${dom}-asunto`}
              maxLength={300}
              value={asunto}
              onChange={(e) => { setAsunto(e.target.value); onChange(); }}
              className={CAMPO}
            />
            <p className="text-right text-[10px] tabular-nums text-white/60">{asunto.length} / 300</p>
            <label htmlFor={`${dom}-cuerpo`} className="text-[11px] font-medium text-white/85">Mensaje (texto plano, sin HTML crudo)</label>
            <textarea
              id={`${dom}-cuerpo`}
              rows={6}
              maxLength={8000}
              value={cuerpo}
              onChange={(e) => { setCuerpo(e.target.value); onChange(); }}
              className={`${CAMPO} min-h-[7rem]`}
            />
            <p className={`text-right text-[10px] tabular-nums ${palabrasDe(cuerpo) > 220 ? "text-rose-200" : "text-white/60"}`}>
              {palabrasDe(cuerpo)} palabras (tope 220) · {cuerpo.length} / 8000
            </p>
          </div>
          <div className="flex flex-wrap items-end gap-1.5 border-t border-amber-300/10 pt-2">
            <button
              type="button"
              onClick={() => void aprobar()}
              disabled={ocupado !== null || (!modificado && vista?.aprobada && vista.huellaAprobada !== "")}
              className={`${BOTON} border-amber-300/40 bg-amber-400/10 text-amber-100 hover:bg-amber-400/20`}
              data-testid={`${dom}-aprobar`}
            >
              {ocupado === "aprobar-texto" || ocupado === "editar" ? <Loader2 className={GIRO} aria-hidden /> : <Check className="h-3.5 w-3.5" aria-hidden />}
              Aprobar texto
            </button>
            <button type="button" onClick={() => setAbierto("editar")} disabled={ocupado !== null} className={`${BOTON} border-amber-300/40 bg-amber-400/10 text-amber-100 hover:bg-amber-400/20`}>Editar</button>
            <button type="button" onClick={() => setAbierto("descartar")} disabled={ocupado !== null} className={`${BOTON} border-rose-300/40 bg-rose-400/10 text-rose-100 hover:bg-rose-400/20`}>Descartar</button>
          </div>
          {abierto === "editar" ? (
            <form onSubmit={(e) => { e.preventDefault(); }} data-testid={`${dom}-editar`} className="grid gap-1.5 rounded-lg border border-violet-300/25 bg-violet-400/5 p-3">
              <label htmlFor={`${dom}-asunto`} className="text-[11px] font-medium text-white/85">Asunto</label>
              <input id={`${dom}-asunto`} maxLength={300} value={asunto} onChange={(e) => setAsunto(e.target.value)} className={CAMPO} />
              <label htmlFor={`${dom}-cuerpo`} className="text-[11px] font-medium text-white/85">Mensaje</label>
              <textarea id={`${dom}-cuerpo`} rows={3} maxLength={8000} value={cuerpo} onChange={(e) => setCuerpo(e.target.value)} className={`${CAMPO} min-h-[5rem]`} />
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setAbierto(null)} className={`${BOTON} border-white/15 bg-white/5 text-white/85 hover:bg-white/10`}>Cancelar</button>
                <button type="submit" disabled={ocupado !== null} className={`${BOTON} border-violet-300/40 bg-violet-400/10 text-violet-100 hover:bg-violet-400/20`}>
                  {ocupado === "editar" ? <Loader2 className={GIRO} aria-hidden /> : <Check className="h-3.5 w-3.5" aria-hidden />} Guardar
                </button>
              </div>
            </form>
          ) : null}
          {abierto === "descartar" ? (
            <form onSubmit={descartar} data-testid={`${dom}-descartar`} className="grid gap-1.5 rounded-lg border border-rose-300/25 bg-rose-400/5 p-3">
              <label htmlFor={`${dom}-motivo`} className="text-[11px] font-medium text-white/85">Motivo (opcional)</label>
              <input id={`${dom}-motivo`} maxLength={300} value={motivoDescarta} onChange={(e) => setMotivoDescarta(e.target.value)} className={CAMPO} />
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setAbierto(null)} className={`${BOTON} border-white/15 bg-white/5 text-white/85 hover:bg-white/10`}>Cancelar</button>
                <button type="submit" disabled={ocupado !== null} className={`${BOTON} border-rose-300/40 bg-rose-400/10 text-rose-100 hover:bg-rose-400/20`}>
                  {ocupado === "descartar" ? <Loader2 className={GIRO} aria-hidden /> : <X className="h-3.5 w-3.5" aria-hidden />} Confirmar descarte
                </button>
              </div>
            </form>
          ) : null}
          {vista ? (
            <div className="flex flex-wrap gap-1.5" aria-label="Marcar el seguimiento">
              <span className="self-center text-[11px] text-white/75">Seguimiento:</span>
              {(["respondida", "sin-respuesta", "rebotada", "no-contactar"] as string[]).map((e) => (
                <button key={e} type="button" onClick={() => void marcar(e)} disabled={ocupado !== null} className={`${BOTON} border-white/15 bg-white/5 text-white/85 hover:bg-white/10`}>
                  {NOMBRE_ENVIO[e as keyof typeof NOMBRE_ENVIO]}
                </button>
              ))}
            </div>
          ) : null}
        </>
      ) : null}
    </div>
  );
}

function palabrasDe(t: string): number {
  return t.split(/\w+/).filter(Boolean).length;
}

function vivos(e: any[], ahora: Date): { url: string; ok: boolean }[] {
  return e.map((x: any) => ({
    url: x.url,
    ok: x.codigo >= 200 && x.codigo < 300 && ahora.getTime() - new Date(x.verificadoEn).getTime() < 15 * 60_000,
  }));
}