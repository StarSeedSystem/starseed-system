"use client";
/** Lo que se ve en el salvapantallas según su tipo (SAL1224). La misma pieza pinta la pantalla entera y la vista previa. */
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { DesktopWidgetHost, widgetLabel } from "@/components/desktop/desktop-widget-host";
import { getApp } from "@/components/dashboard/apps/app-catalog";
import { TELON } from "@/components/perf/perf-gate";
import { idYouTube, MARCO_SALVA, type DisenoSalva, type MedioSalva } from "@/lib/salvapantallas/config";
import { leerArchivo, useDireccion } from "@/lib/salvapantallas/archivos";
import { desvio } from "@/lib/salvapantallas/hora";
import { cn } from "@/lib/utils";
import { LienzoEscena } from "./lienzo-escena";
import { RelojSalvapantallas, useHora } from "./reloj-salva";

function Aviso({ children }: { children: string }) {
    return <p className="absolute inset-0 grid place-items-center p-[8cqmin] text-center text-white/70" style={{ background: TELON, fontSize: "max(11px, 3cqmin)" }}>{children}</p>;
}
const FALTA = "Este archivo está guardado en otro de tus aparatos. Elígelo también aquí, en Ajustes › Personalización.";

function Video({ video }: { video: DisenoSalva["video"] }) {
    const ref = useRef<HTMLVideoElement>(null);
    const url = useDireccion(video.medio);
    const yt = video.medio?.clase === "enlace" ? idYouTube(video.medio.valor) : null;
    const [falla, setFalla] = useState(false);
    useEffect(() => {
        setFalla(false);
        const v = ref.current;
        if (!v || !url) return;
        v.muted = !video.sonido;
        // Sin un toque reciente el navegador no deja empezar con sonido: se sigue en silencio.
        v.play()?.catch(() => { v.muted = true; void v.play()?.catch(() => undefined); });
    }, [url, video.sonido]);
    if (!video.medio) return <Aviso>Elige un video en Ajustes › Personalización › Salvapantallas.</Aviso>;
    if (yt) {
        const p = new URLSearchParams({ autoplay: "1", mute: video.sonido ? "0" : "1", loop: "1", playlist: yt, controls: "0", rel: "0", playsinline: "1" });
        return <iframe title={video.medio.nombre} src={`https://www.youtube-nocookie.com/embed/${yt}?${p}`} allow="autoplay; encrypted-media" referrerPolicy="strict-origin-when-cross-origin" className="absolute inset-0 h-full w-full border-0" />;
    }
    if (url === "falta") return <Aviso>{FALTA}</Aviso>;
    if (falla) return <Aviso>Este video no se puede reproducir aquí. Prueba con un archivo MP4 o WebM.</Aviso>;
    if (!url) return null;
    return <video ref={ref} src={url} loop playsInline onError={() => setFalla(true)} className={cn("absolute inset-0 h-full w-full", video.ajuste === "llenar" ? "object-cover" : "object-contain")} />;
}

function Foto({ medio, movimiento, segundos }: { medio: MedioSalva; movimiento: boolean; segundos: number }) {
    const url = useDireccion(medio);
    if (!url) return null;
    if (url === "falta") return <Aviso>{FALTA}</Aviso>;
    return (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt="" draggable={false} className={cn("salva-foto absolute inset-0 h-full w-full object-cover", movimiento && "salva-foto-viva")} style={{ "--salva-foto-s": `${segundos + 2}s` } as CSSProperties} />
    );
}

function Fotos({ fotos }: { fotos: DisenoSalva["fotos"] }) {
    const { medios, segundos, movimiento, mezclar } = fotos;
    const clave = medios.map((m) => m.valor).join("|");
    // eslint-disable-next-line react-hooks/exhaustive-deps
    const orden = useMemo(() => (mezclar ? medios.map((m) => ({ m, k: Math.random() })).sort((a, b) => a.k - b.k).map((x) => x.m) : medios), [clave, mezclar]);
    const [i, setI] = useState(0);
    useEffect(() => {
        if (orden.length < 2) return;
        const reloj = window.setInterval(() => setI((n) => n + 1), segundos * 1000);
        return () => window.clearInterval(reloj);
    }, [orden, segundos]);
    if (!orden.length) return <Aviso>Elige tus fotos en Ajustes › Personalización › Salvapantallas.</Aviso>;
    // La anterior se queda debajo mientras la nueva aparece encima.
    return <>{[i - 1, i].filter((n) => n >= 0).map((n) => <Foto key={n} medio={orden[n % orden.length]} movimiento={movimiento} segundos={segundos} />)}</>;
}

function Marco({ app }: { app: DisenoSalva["app"] }) {
    const ficha = app.id ? getApp(app.id) : undefined;
    const src = ficha ? ficha.open.route ?? ficha.open.href : app.enlace;
    if (!src) return <Aviso>Elige una app o una página web en Ajustes › Personalización › Salvapantallas.</Aviso>;
    return <iframe key={src} name={MARCO_SALVA} title={ficha?.name ?? "Página web"} src={src} allow="autoplay; fullscreen; xr-spatial-tracking" className="absolute inset-0 h-full w-full border-0 bg-black" />;
}

function Programa({ medio }: { medio: MedioSalva | null }) {
    const [html, setHtml] = useState<string | null>(null);
    useEffect(() => {
        let vivo = true;
        setHtml(null);
        if (medio?.clase === "archivo") {
            leerArchivo(medio.valor).then((b) => b?.text() ?? "", () => "").then((t) => { if (vivo) setHtml(t); });
        }
        return () => { vivo = false; };
    }, [medio?.clase, medio?.valor]);
    if (!medio) return <Aviso>Elige un archivo HTML en Ajustes › Personalización › Salvapantallas.</Aviso>;
    if (html === "") return <Aviso>{FALTA}</Aviso>;
    // Aislado: puede dibujar y responder, pero no ver tu cuenta, tus datos ni el resto de StarSeed.
    return html === null ? null : <iframe title={medio.nombre} srcDoc={html} sandbox="allow-scripts allow-pointer-lock" className="absolute inset-0 h-full w-full border-0 bg-black" />;
}

const ALINEAR: Record<string, string> = {
    "arriba-izquierda": "items-start justify-start", arriba: "items-start justify-center", "arriba-derecha": "items-start justify-end",
    izquierda: "items-center justify-start", centro: "items-center justify-center", derecha: "items-center justify-end",
    "abajo-izquierda": "items-end justify-start", abajo: "items-end justify-center", "abajo-derecha": "items-end justify-end",
};

function Widgets({ tipos, interactivo, idBase }: { tipos: string[]; interactivo: boolean; idBase: string }) {
    if (!tipos.length) return null;
    return (
        <div className={cn("salva-widgets min-h-0 flex-1", interactivo && "overflow-y-auto")}>
            {tipos.map((t) => (
                <section key={t} aria-label={widgetLabel(t)} className="relative min-h-0 overflow-hidden rounded-3xl border border-white/10 bg-black/40 text-foreground backdrop-blur-xl">
                    <DesktopWidgetHost type={t} instanceId={`${idBase}-${t}`} interactive={interactivo} />
                </section>
            ))}
        </div>
    );
}

export interface ContenidoSalvaProps {
    diseno: DisenoSalva;
    /** En la vista previa los widgets, las apps y los programas se nombran en vez de cargarse. */
    previa?: boolean;
    interactivo: boolean;
}

export function ContenidoSalva({ diseno, previa = false, interactivo }: ContenidoSalvaProps) {
    const { tipo, ambiente, reloj } = diseno;
    const hora = useHora(false);
    const { x, y } = ambiente.proteger && hora && !previa ? desvio(hora.getHours() * 60 + hora.getMinutes()) : { x: 0, y: 0 };
    const conWidgets = tipo === "widgets";
    const filtros = [ambiente.desenfoque ? `blur(${ambiente.desenfoque}px)` : "", ambiente.saturacion !== 1 ? `saturate(${ambiente.saturacion})` : ""].join(" ").trim();
    const nombreApp = diseno.app.id ? getApp(diseno.app.id)?.name : diseno.app.enlace;
    const velo = (ambiente.oscurecer > 0 || filtros) && (
        <div aria-hidden data-testid="salva-velo" className="pointer-events-none absolute inset-0" style={{ backgroundColor: `rgba(0,0,0,${ambiente.oscurecer})`, backdropFilter: filtros || undefined, WebkitBackdropFilter: filtros || undefined }} />
    );
    const elReloj = reloj.visible && (
        <div className="transition-transform duration-[2000ms] motion-reduce:transition-none" style={{ transform: `translate(${x}cqmin, ${y}cqmin)` }}>
            <RelojSalvapantallas reloj={reloj} />
        </div>
    );
    return (
        <div className="absolute inset-0 overflow-hidden [container-type:size]">
            <div className={cn("absolute inset-0", !interactivo && "pointer-events-none")}>
                {previa && (tipo === "fondo" || conWidgets) && <div className="absolute inset-0" style={{ background: TELON }} />}
                {tipo === "animacion" && <LienzoEscena animacion={diseno.animacion} />}
                {tipo === "video" && <Video video={diseno.video} />}
                {tipo === "fotos" && <Fotos fotos={diseno.fotos} />}
                {tipo === "app" && (previa ? <Aviso>{nombreApp || "Elige una app o una página web"}</Aviso> : <Marco app={diseno.app} />)}
                {tipo === "programa" && (previa ? <Aviso>{diseno.programa.medio?.nombre ?? "Elige un archivo HTML"}</Aviso> : <Programa medio={diseno.programa.medio} />)}
            </div>
            {velo}
            {conWidgets ? (
                <div className={cn("absolute inset-0 flex gap-[4cqmin] p-[5cqmin]", reloj.posicion.startsWith("abajo") ? "flex-col-reverse" : "flex-col", !interactivo && "pointer-events-none")}>
                    <div className={cn("flex shrink-0", ALINEAR[reloj.posicion])}>{elReloj}</div>
                    {previa ? (
                        <div className="grid min-h-0 flex-1 grid-cols-3 gap-[2cqmin]">
                            {diseno.widgets.tipos.map((t) => <span key={t} className="grid min-w-0 place-items-center break-words rounded-xl border border-white/15 bg-black/35 p-1 text-center text-[9px] leading-tight text-white/80">{widgetLabel(t)}</span>)}
                        </div>
                    ) : <Widgets tipos={diseno.widgets.tipos} interactivo={interactivo} idBase="salva" />}
                </div>
            ) : (
                <div className={cn("pointer-events-none absolute inset-0 flex p-[max(6cqmin,env(safe-area-inset-top))]", ALINEAR[reloj.posicion])}>{elReloj}</div>
            )}
        </div>
    );
}
