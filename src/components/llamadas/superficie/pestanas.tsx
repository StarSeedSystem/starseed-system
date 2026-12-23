"use client";

/** Pestañas del panel de la llamada (LLA1108C): puertos (antes «Calidad»), medio, invitar, grabar, Astraura, gente. */
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { hayGrabacion, textoIndicador, GRABACION_INICIAL } from "@/lib/llamadas/superficie/grabacion";
import { textoTranscripcion } from "@/lib/llamadas/superficie/astraura-llamada";
import { planInvitar, TEXTO_LIMITES } from "@/lib/llamadas/superficie/grupo-invitar";
import type { AccionesLlamada, VistaLlamada } from "@/lib/llamadas/superficie/vista";
import { useInfoNativaLlamada } from "./contexto-nativo";
import { Barras, useSalidasAudio } from "./piezas";
import { getDeviceId } from "@/lib/network/device-registry";
import { OpcionesDeCamara, SelectorCamara } from "../selector-camara";
import type { Carril } from "@/lib/llamadas/carriles";
import type { CarrilesParVista } from "@/lib/llamadas/tipos";
import { eleccionesCarril, parPrincipal, webrtcConectadoCon, type FuenteCarriles } from "./carriles-eleccion";
import type { MotorLlamada } from "@/lib/llamadas/motor";
import { obtenerIceServidores } from "@/lib/llamadas/ice";
import { leerLlamadas } from "@/lib/llamadas/store";
import { listarNodos } from "@/lib/nodos-encuentro/nodos";
import { caminoDePar, caminoDeServidor, lineasPorParticipante, textoServidor, type Camino, type CanalVivo, type ServidorConocido } from "@/lib/nodos-encuentro/texto-servidor";

const caja = "rounded-xl border border-white/10 bg-white/[0.04] p-2.5 text-[12px] text-white/80";
const btnTxt = "cursor-pointer rounded-lg border border-violet-300/30 bg-violet-400/15 px-2.5 py-1 text-[11.5px] text-violet-50 transition-colors duration-200 hover:bg-violet-400/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-300/80 disabled:cursor-not-allowed disabled:opacity-40";
const NIVEL = { ok: "text-emerald-300", aviso: "text-amber-300", mal: "text-rose-300", neutro: "text-white/70" } as const;

export function PestanaCalidad({ v, a, salidas, espejo, onEspejo }: { v: VistaLlamada; a?: AccionesLlamada; salidas: ReturnType<typeof useSalidasAudio>; espejo?: boolean; onEspejo?: (e: boolean) => void }) {
  const nat = useInfoNativaLlamada();
  const neurona = (() => {
    try {
      return getDeviceId() || "local";
    } catch {
      return "local";
    }
  })();
  const c = v.calidad;
  // LLA1113B: al abrir «Puertos» se vuelve a listar (cámaras y micros): lo que se ve es lo que hay ahora, no lo de al
  // empezar la llamada (en Android, antes del permiso de cámara, la lista salía vacía y no se rehacía).
  const refrescar = useRef(a?.actualizarDispositivos);
  useEffect(() => {
    refrescar.current?.();
  }, []);
  return (
    <div className="space-y-2">
      {c ? (
        <dl className={cn(caja, "grid grid-cols-[auto_1fr] gap-x-3 gap-y-1")}>
          <dt className="flex items-center gap-1.5 text-white/55"><Barras n={c.barras} texto={c.texto} /> Calidad</dt>
          <dd>{c.texto}</dd>
          {c.filas.map((f) => (
            <div key={f.clave} className="contents">
              <dt className="text-white/55">{f.etiqueta}</dt>
              <dd className={NIVEL[f.nivel]}>{f.valor}</dd>
            </div>
          ))}
        </dl>
      ) : (
        <p className={caja}>Aún no hay medidas: se muestran en cuanto la conexión se establece.</p>
      )}
      <div className={caja}>
        <label className="mb-1 block text-white/55" htmlFor="salida-audio">Salida de audio</label>
        {nat.rutasAudio.length > 0 ? (
          <select id="salida-audio" value={nat.rutaActiva ?? ""} onChange={(e) => nat.elegirRuta?.(e.target.value)} className="w-full rounded-lg border border-white/15 bg-slate-900 px-2 py-1">
            {nat.rutasAudio.map((r) => <option key={r.id} value={r.id}>{r.etiqueta}</option>)}
          </select>
        ) : salidas.soportado && salidas.lista.length > 0 ? (
          <select id="salida-audio" value={salidas.elegida} onChange={(e) => { salidas.elegir(e.target.value); a?.elegirSalidaAudio?.(e.target.value); }} className="w-full rounded-lg border border-white/15 bg-slate-900 px-2 py-1">
            <option value="default">Predeterminada</option>
            {salidas.lista.map((s) => <option key={s.id} value={s.id}>{s.etiqueta}</option>)}
          </select>
        ) : (
          <p id="salida-audio" className="text-white/60">Este navegador no deja elegir la salida de audio; se usa la del sistema.</p>
        )}
      </div>
      {v.dispositivos && (
        <div className={caja}>
          <label className="mb-1 block text-white/55" htmlFor="micro-llamada">Micrófono</label>
          {v.dispositivos.microfonos.length > 0 ? (
            <select id="micro-llamada" value={v.seleccion?.microId ?? v.dispositivos.microfonos[0].id} disabled={!a?.elegirMicro} onChange={(e) => a?.elegirMicro?.(e.target.value)} className="w-full rounded-lg border border-white/15 bg-slate-900 px-2 py-1 disabled:opacity-50">
              {v.dispositivos.microfonos.map((m) => <option key={m.id} value={m.id}>{m.nombre}</option>)}
            </select>
          ) : (
            <p id="micro-llamada" className="text-white/60">No vemos ningún micrófono (o aún no hay permiso para listarlos).</p>
          )}
        </div>
      )}
      {v.dispositivos && <SelectorCamara camaras={v.dispositivos.camaras} ocultas={v.dispositivos.ocultas?.camaras ?? 0} elegidaId={v.seleccion?.camaraId ?? null} neurona={neurona} onElegir={a?.elegirCamara} />}
      {v.dispositivos && <OpcionesDeCamara pista={v.pistaCamara} neurona={neurona} espejo={espejo} onEspejo={onEspejo} />}
      {v.dispositivos && a?.actualizarDispositivos && <button type="button" className={btnTxt} onClick={a.actualizarDispositivos}>Volver a buscar dispositivos</button>}
    </div>
  );
}

/** El motivo con que `opcionesMedio` marca un medio sin enlace ahora (esos van juntos en una línea). */
const SIN_ENLACE_MEDIO = /^No hay enlace por este medio/;

export function PestanaMedio({ v, a, carriles }: { v: VistaLlamada; a: AccionesLlamada; /** LLA1111A: el motor, para elegir el carril de cada flujo. */ carriles?: FuenteCarriles | null }) {
  const opciones = v.opcionesMedio ?? [];
  // LLA1111A: solo los medios que hay ahora como filas; los que no, en una línea (antes: una fila muerta por medio).
  const vivos = opciones.filter((o) => o.disponible || (v.medioElegido ?? "automatico") === o.medio || !SIN_ENLACE_MEDIO.test(o.motivo));
  const muertos = opciones.filter((o) => !vivos.includes(o));
  return (
    <div className="space-y-2">
      {/* LLA1111A: la línea de estado («Voz por… · Voz: … · Vídeo: …») ya está debajo de la imagen: no se repite aquí. */}
      {!v.textoMedio && <p className={caja}>El planificador elige el mejor medio disponible y lo cambia solo si se cae.</p>}
      <div role="radiogroup" aria-label="Medio de transmisión" className="space-y-1">
        {vivos.map((o) => {
          const sel = (v.medioElegido ?? "automatico") === o.medio;
          return (
            <button
              key={o.medio}
              type="button"
              role="radio"
              aria-checked={sel}
              disabled={!o.disponible || !a.elegirMedio}
              onClick={() => void a.elegirMedio?.(o.medio)}
              className={cn("block w-full cursor-pointer rounded-xl border px-2.5 py-1.5 text-left transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-300/80 disabled:cursor-not-allowed disabled:opacity-50", sel ? "border-violet-300/60 bg-violet-400/20" : "border-white/10 bg-white/[0.03] hover:bg-white/[0.07]")}
            >
              <span className="block text-[12.5px] text-white">{o.etiqueta}</span>
              <span className="block text-[11px] text-white/60">{o.motivo}</span>
            </button>
          );
        })}
        {muertos.length > 0 && <p className="px-1 text-[11px] text-white/50" data-sin-enlace="">Sin enlace ahora: {muertos.map((o) => o.etiqueta).join(", ")}.</p>}
        {opciones.length === 0 && <p className={caja}>Sin opciones de medio todavía.</p>}
      </div>
      {carriles && <ServidorMedido fuente={carriles} />}
      {carriles && <CarrilesPorFlujo fuente={carriles} />}
    </div>
  );
}

/**
 * NEN1222L · Mide ahora por qué servidor van las señales y los medios con cada persona. Los canales y las conexiones del motor
 * son privados y aún no hay un método que los cuente: se leen con `motor["…"]`, que TypeScript comprueba si cambian de nombre.
 */
async function medirServidores(fuente: FuenteCarriles): Promise<string[]> {
  const motor = fuente as MotorLlamada;
  const canales = motor["canales"];
  const pares = motor["pares"];
  if (!canales || !pares) return []; // otra fuente (una prueba, un motor distinto): nada que medir
  const urlsIce = (lista: readonly RTCIceServer[]) => lista.flatMap((s) => s.urls);
  const conocidos: ServidorConocido[] = [
    ...listarNodos().map((n) => ({ nodo: { nombre: n.nombre, tuyo: true }, urls: [n.url] })),
    { urls: urlsIce((await obtenerIceServidores()).iceServers).filter((u) => /^turns?:/i.test(u)) },
  ];
  // Qué nodo es: el de la invitación que mandé o aquel cuyo relé lleva esta llamada. Nunca el del ajuste.
  const activa = leerLlamadas().activa;
  const urlNodo = (activa?.motor === motor ? activa.adjunto?.nodo?.u : null) ?? urlsIce(motor["iceServers"]).find((u) => caminoDeServidor(u, conocidos).por === "nodo");
  const canalVivo = (c: (typeof canales)[number]): CanalVivo => ({
    tipo: c.tema.startsWith("nodo:") ? "nodo" : c.tema.startsWith("llamada:") ? "internet" : "local",
    abierto: c.conn.suscrito(),
    url: urlNodo,
  });
  const { participantes } = motor.estado();
  const conVideo = (p?: { camara: boolean; pantalla: boolean }) => !!p && (p.camara || p.pantalla);
  const lista = await Promise.all(fuente.carriles().map(async (c) => {
    const persona = participantes.find((p) => p.id === c.parId);
    const ruta = motor["rutaPar"].get(c.parId);
    const pc = pares.get(c.parId)?.pc;
    // Un par ICE que funcionó sigue en las estadísticas tras caerse: solo vale con la conexión arriba.
    const ice = pc?.connectionState === "connected" ? await pc.getStats().then((s) => caminoDePar(s, conocidos), () => null) : null;
    const camino = (carril: Carril | null): Camino | null => (!carril || carril === "webrtc" ? ice : c.datos ? { por: "directo" } : null);
    const video = conVideo(persona) || conVideo(participantes.find((p) => p.yo)) ? { video: camino(c.video) } : {};
    return { nombre: persona?.nombre ?? "Otra persona", texto: textoServidor({ canales: ruta ? [canalVivo(ruta)] : [], audio: camino(c.voz), ...video }, conocidos) };
  }));
  return lista.length ? lineasPorParticipante(lista) : [textoServidor({ canales: canales.map(canalVivo), audio: null }, conocidos)];
}

function ServidorMedido({ fuente }: { fuente: FuenteCarriles }) {
  const [lineas, setLineas] = useState<string[]>([]);
  useEffect(() => {
    let vivo = true;
    let espera: ReturnType<typeof setTimeout> | undefined;
    const medir = async () => {
      const l = await medirServidores(fuente).catch(() => []);
      if (!vivo) return;
      setLineas(l);
      espera = setTimeout(() => void medir(), 3000); // al acabar la anterior: las medidas no se apilan
    };
    void medir();
    return () => {
      vivo = false;
      clearTimeout(espera);
    };
  }, [fuente]);
  if (!lineas.length) return null;
  return (
    <div className={cn(caja, "space-y-1")} data-servidor-medido="">
      {lineas.map((l, i) => <p key={i} className="break-words">{l}</p>)}
    </div>
  );
}

interface OpcionGrupo {
  valor: string;
  etiqueta: string;
  deshabilitada: boolean;
}

/**
 * LLA1112B · un grupo de botones de radio (ratón, toque y teclado): flechas mueven la elección, Inicio/Fin saltan al primero/último
 * habilitado, Tab entra en el grupo en la opción marcada. Cada botón mide 36 px de alto como mínimo y las filas se parten en
 * líneas (nada se corta a 360 px).
 */
export function GrupoCarril({ etiqueta, valor, opciones, alElegir }: { etiqueta: string; valor: string; opciones: OpcionGrupo[]; alElegir: (v: string) => void }) {
  const refs = useRef<Array<HTMLButtonElement | null>>([]);
  const habilitadas = opciones.map((o, i) => (o.deshabilitada ? -1 : i)).filter((i) => i >= 0);
  const marcada = opciones.findIndex((o) => o.valor === valor);
  const alTeclear = (ev: React.KeyboardEvent, i: number) => {
    let destino: number | null = null;
    const pos = habilitadas.indexOf(i);
    if (ev.key === "ArrowRight" || ev.key === "ArrowDown") destino = habilitadas[(pos + 1) % habilitadas.length];
    else if (ev.key === "ArrowLeft" || ev.key === "ArrowUp") destino = habilitadas[(pos - 1 + habilitadas.length) % habilitadas.length];
    else if (ev.key === "Home") destino = habilitadas[0];
    else if (ev.key === "End") destino = habilitadas[habilitadas.length - 1];
    if (destino === null || destino === undefined) return;
    ev.preventDefault();
    refs.current[destino]?.focus();
    alElegir(opciones[destino].valor);
  };
  return (
    <div role="radiogroup" aria-label={etiqueta} className="flex flex-wrap gap-1.5">
      {opciones.map((o, i) => {
        const sel = i === marcada;
        return (
          <button
            key={o.valor}
            ref={(el) => { refs.current[i] = el; }}
            type="button"
            role="radio"
            aria-checked={sel}
            disabled={o.deshabilitada}
            tabIndex={sel || (marcada < 0 && i === habilitadas[0]) ? 0 : -1}
            onClick={() => alElegir(o.valor)}
            onKeyDown={(ev) => alTeclear(ev, i)}
            className={cn("min-h-9 max-w-full cursor-pointer break-words rounded-full border px-3 py-1 text-left text-[12px] leading-tight transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-300/80 disabled:cursor-not-allowed disabled:opacity-50", sel ? "border-violet-300/60 bg-violet-400/25 text-white" : "border-white/15 bg-white/[0.04] text-white/80 hover:bg-white/10")}
          >
            {o.etiqueta}
          </button>
        );
      })}
    </div>
  );
}

/** LLA1111A · el carril de la voz, el vídeo y la pantalla: el que va ahora y elegir «Automático» o uno de los que hay. */
function CarrilesPorFlujo({ fuente }: { fuente: FuenteCarriles }) {
  // El motor avisa al cambiar, pero un forzado puede no cambiar nada visible en la vista: se relee cada segundo y medio.
  const [, setTic] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setTic((n) => n + 1), 1500);
    return () => clearInterval(id);
  }, []);
  let par: CarrilesParVista | null = null;
  try {
    par = parPrincipal(fuente.carriles());
  } catch {
    par = null;
  }
  if (!par) return <p className={caja}>Los carriles aparecen en cuanto la llamada conecta con alguien.</p>;
  const elecciones = eleccionesCarril(par, webrtcConectadoCon(fuente, par));
  return (
    <div className={cn(caja, "space-y-1.5")} data-carriles-flujo="">
      <p className="text-white/55">Carril de cada flujo</p>
      {elecciones.map((e) => (
        <div key={e.flujo} className="space-y-1" data-flujo-carril={e.flujo}>
          <div className="flex flex-wrap items-baseline gap-x-2">
            <span id={`carril-${e.flujo}`} className="min-w-[4.5rem] text-white/90">{e.nombre}</span>
            <span className="min-w-0 flex-1 text-[11px] text-white/60" data-carril-actual={e.flujo}>ahora: {e.textoActual}{e.forzado ? " · elegido a mano" : ""}</span>
          </div>
          {/* LLA1112B: opciones a la vista (antes un menú nativo que no se veía por control remoto y en el móvil abría el selector del sistema encima de la llamada). */}
          <GrupoCarril
            etiqueta={`Carril de ${e.nombre.toLowerCase()}`}
            valor={e.valor}
            opciones={[{ valor: "auto", etiqueta: "Automático", deshabilitada: false }, ...e.opciones.map((o) => ({ valor: o.carril as string, etiqueta: o.etiqueta, deshabilitada: !o.arriba }))]}
            alElegir={(v) => {
              fuente.forzarCarril(e.flujo, v === "auto" ? null : (v as Carril));
              setTic((n) => n + 1);
            }}
          />
        </div>
      ))}
      {elecciones[0] && elecciones[0].sinEnlace.length > 0 && (
        <p className="text-[11px] text-white/45" data-sin-enlace-carril="">Sin enlace ahora: {Array.from(new Set(elecciones.flatMap((e) => e.sinEnlace))).join(", ")}.</p>
      )}
    </div>
  );
}

export function PestanaInvitar({ v, a }: { v: VistaLlamada; a: AccionesLlamada }) {
  const [sel, setSel] = useState<string[]>([]);
  const lista = v.invitables ?? [];
  const elegidos = lista.filter((i) => sel.includes(i.id));
  const plan = planInvitar({ actuales: Math.max(2, (v.participantes?.length ?? 2)), conVideo: v.tipo === "video" || v.tipo === "grupo", invitar: elegidos, tope: v.topeInvitar });
  const motivo = v.motivos?.invitar;
  return (
    <div className="space-y-2">
      <p className={caja}>{v.topeInvitar ? `Una llamada admite hasta ${v.topeInvitar} personas a la vez. La llamada de dos pasa a grupo sin cortarse.` : TEXTO_LIMITES}</p>
      {motivo && <p role="status" className="rounded-xl border border-amber-300/30 bg-amber-400/10 p-2.5 text-[12px] text-amber-100">{motivo}</p>}
      {lista.length === 0 ? (
        <p className={caja}>No hay contactos, neuronas ni grupos a mano para invitar ahora.</p>
      ) : (
        <ul className="max-h-48 space-y-1 overflow-auto" aria-label="Quién invitar">
          {lista.map((i) => (
            <li key={i.id}>
              <label className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1 hover:bg-white/[0.06]">
                <input type="checkbox" checked={sel.includes(i.id)} onChange={(e) => setSel((p) => (e.target.checked ? [...p, i.id] : p.filter((x) => x !== i.id)))} className="accent-violet-400" />
                <span className="flex-1 truncate text-white/90">{i.nombre}</span>
                <span className="text-[10.5px] text-white/50">{i.clase}</span>
              </label>
            </li>
          ))}
        </ul>
      )}
      {elegidos.length > 0 && <p role="status" className={caja}>{plan.texto}</p>}
      <button type="button" className={btnTxt} disabled={!a.invitar || !!motivo || plan.entran.length === 0} onClick={() => { void a.invitar?.(plan.entran); setSel([]); }}>
        Invitar{plan.entran.length ? ` (${plan.entran.length})` : ""}
      </button>
      {a.invitarConEnlace && <button type="button" className={btnTxt} onClick={() => a.invitarConEnlace?.()}>Invitar con enlace</button>}
      {!a.invitar && <p className="text-[11px] text-white/50">Esta llamada directa aún no admite más personas; empieza una de grupo desde el chat.</p>}
    </div>
  );
}

export function PestanaGrabar({ v, a }: { v: VistaLlamada; a: AccionesLlamada }) {
  const g = v.grabacion ?? GRABACION_INICIAL;
  return (
    <div className="space-y-2">
      <p className={caja}>La grabación está apagada por defecto. Al empezar se avisa a todas las personas de la llamada y en cada aparato se ve un indicador rojo «Grabando». Se guarda solo en este aparato.</p>
      {g.error && <p role="alert" className="rounded-xl border border-rose-400/40 bg-rose-500/10 p-2.5 text-[12px] text-rose-100">{g.error}</p>}
      {hayGrabacion(g) && <p role="status" className="text-rose-200">{textoIndicador(g, v.yo)}</p>}
      {g.fase === "apagada" && <button type="button" className={btnTxt} onClick={() => void a.iniciarGrabacion?.()} disabled={!a.iniciarGrabacion}>Empezar a grabar</button>}
      {g.fase === "avisando" && <p role="status" className={caja}>Avisando a los participantes…</p>}
      {g.fase === "grabando" && <button type="button" className={cn(btnTxt, "border-rose-400/50 bg-rose-500/20")} onClick={() => void a.pararGrabacion?.()} disabled={!a.pararGrabacion}>Parar grabación</button>}
      {g.fase === "decidiendo" && (
        <div className={caja} role="group" aria-label="Qué hacer con la grabación">
          <p className="mb-1.5">¿Qué hago con la grabación?</p>
          <div className="flex flex-wrap gap-1.5">
            <button type="button" className={btnTxt} onClick={() => void a.destinoGrabacion?.("archivos")}>Guardar en Archivos</button>
            <button type="button" className={btnTxt} onClick={() => void a.destinoGrabacion?.("biblioteca")}>Guardar en la Biblioteca</button>
            <button type="button" className={cn(btnTxt, "border-white/20 bg-white/5")} onClick={() => void a.destinoGrabacion?.("descartar")}>Descartar</button>
          </div>
        </div>
      )}
    </div>
  );
}

export function PestanaAstraura({ v, a }: { v: VistaLlamada; a: AccionesLlamada }) {
  const [q, setQ] = useState("");
  const as = v.astraura;
  const activa = !!as?.activa;
  return (
    <div className="space-y-2">
      <label className={cn(caja, "flex cursor-pointer items-start gap-2")}>
        <input type="checkbox" checked={activa} onChange={() => a.alternarAstraura?.()} disabled={!a.alternarAstraura} className="mt-0.5 accent-violet-400" />
        <span>Activar Astraura en esta llamada. Es opcional y solo para ti: sin activarla no se comparte nada. Con modelos locales primero cuando no hay internet.</span>
      </label>
      {activa && (
        <>
          <p className={caja}>{textoTranscripcion({ reconocedor: v.reconocedor ?? "ninguno", activa: !!v.transcripcionActiva })}</p>
          <div className="flex flex-wrap gap-1.5">
            <button type="button" className={btnTxt} aria-pressed={!!v.transcripcionActiva} onClick={() => a.alternarTranscripcion?.()} disabled={!a.alternarTranscripcion || (v.reconocedor ?? "ninguno") === "ninguno"}>
              {v.transcripcionActiva ? "Parar transcripción" : "Transcribir"}
            </button>
            <button type="button" className={btnTxt} aria-pressed={as?.hablar} onClick={() => a.alternarHablarAstraura?.()} disabled={!a.alternarHablarAstraura}>
              {as?.hablar ? "Leer en voz alta: sí" : "Leer en voz alta: no"}
            </button>
          </div>
          <div className={caja}>
            <p className="text-white/55">Contexto</p>
            <p>Tipo: {v.tipo}. Participantes: {(v.participantes ?? []).map((p) => p.nombre).join(", ") || v.nombre}. {v.archivos?.length ? `Archivos: ${v.archivos.join(", ")}.` : "Sin archivos compartidos."}</p>
          </div>
          <ol className="max-h-40 space-y-1.5 overflow-auto" aria-label="Respuestas de Astraura" aria-live="polite">
            {(as?.respuestas ?? []).map((r) => (
              <li key={r.id} className="rounded-xl border border-violet-300/25 bg-violet-400/10 p-2 text-[12px] text-white/90">
                <span className="block text-[10.5px] text-violet-200/80">{r.preguntaDe}: {r.pregunta}</span>
                {r.texto}
              </li>
            ))}
          </ol>
          <form className="flex gap-1.5" onSubmit={(e) => { e.preventDefault(); if (q.trim()) { void a.preguntarAstraura?.(q.trim()); setQ(""); } }}>
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Pregunta a Astraura…" aria-label="Pregunta a Astraura" className="min-w-0 flex-1 rounded-lg border border-white/15 bg-slate-900 px-2 py-1 text-[12px] text-white placeholder:text-white/40" />
            <button type="submit" className={btnTxt} disabled={!a.preguntarAstraura || !q.trim()}>Preguntar</button>
          </form>
          <p className="text-[11px] text-white/50">La respuesta la genera una sola neurona y se envía a todas las que activaron Astraura: todas ven la misma.</p>
        </>
      )}
    </div>
  );
}

export function PestanaChat({ v, a }: { v: VistaLlamada; a: AccionesLlamada }) {
  const [t, setT] = useState("");
  const lista = v.chat ?? [];
  return (
    <div className="space-y-2">
      <ol className="max-h-48 space-y-1.5 overflow-auto" aria-label="Chat de la llamada" aria-live="polite">
        {lista.length === 0 && <li className={caja}>Escribe aquí sin salir de la llamada. Lo ven todas las personas que están en ella.</li>}
        {lista.map((m) => (
          <li key={m.id} className={cn("rounded-xl border p-2 text-[12px]", m.mio ? "ml-6 border-violet-300/30 bg-violet-400/15" : "mr-6 border-white/10 bg-white/[0.05]")}>
            <span className="block text-[10.5px] text-white/55">{m.mio ? "Tú" : m.nombre}</span>
            {m.texto}
          </li>
        ))}
      </ol>
      <form className="flex gap-1.5" onSubmit={(e) => { e.preventDefault(); if (t.trim()) { a.enviarChat?.(t.trim()); setT(""); } }}>
        <input value={t} onChange={(e) => setT(e.target.value)} maxLength={500} placeholder="Mensaje…" aria-label="Mensaje para la llamada" className="min-w-0 flex-1 rounded-lg border border-white/15 bg-slate-900 px-2 py-1 text-[12px] text-white placeholder:text-white/40" />
        <button type="submit" className={btnTxt} disabled={!a.enviarChat || !t.trim()}>Enviar</button>
      </form>
    </div>
  );
}

export function PestanaGente({ v, a }: { v: VistaLlamada; a: AccionesLlamada }) {
  const gente = v.participantes ?? [];
  return (
    <ul className="space-y-1.5" aria-label="Participantes">
      {gente.length === 0 && <li className={caja}>Solo {v.nombre} y tú.</li>}
      {gente.map((p) => (
        <li key={p.id} className={cn(caja, "flex items-center gap-2")}>
          <span className="flex-1 truncate text-white">{p.nombre}{p.yo ? " (tú)" : ""}</span>
          {!p.yo && (
            <>
              <input type="range" min={0} max={1} step={0.05} value={p.volumen} aria-label={`Volumen de ${p.nombre}`} disabled={!a.volumenParticipante} onChange={(e) => a.volumenParticipante?.(p.id, Number(e.target.value))} className="w-20 accent-violet-400" />
              <button type="button" className={btnTxt} aria-pressed={!p.micro} disabled={!a.silenciarParticipante} onClick={() => a.silenciarParticipante?.(p.id)}>{p.micro ? "Silenciar" : "Silenciado"}</button>
            </>
          )}
        </li>
      ))}
      {v.tipo === "vivo" && <li className={caja}>Espectadores: {v.espectadores ?? "sin medir"} · Relevo: {v.relevo ?? "directo"}</li>}
    </ul>
  );
}
