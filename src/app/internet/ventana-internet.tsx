"use client";

/**
 * /internet — la ventana de bienvenida del Wi-Fi gratuito de StarSeed (INT1222 §4).
 * Se abre sola al conectarse a la red de un nodo (que manda la ficha para abrir internet) y también por internet
 * normal, como presentación. Al llegar desde un nodo solo se alcanza StarSeed hasta aceptar las condiciones: nada de
 * lo que hace falta aquí puede venir de otro servidor.
 *
 * Hasta que carga el sistema, los botones los atiende el guion de `ventana-arranque.ts`, que los busca por `data-ig`.
 * Por eso lo que depende de venir de un nodo está siempre en el HTML y se oculta con `hidden`.
 */

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { Compass, Download, ExternalLink, LogIn, Wifi } from "lucide-react";

import { SimboloStarSeed } from "@/components/marca/simbolo-starseed";
import { EVENTO_ACCION_GUIA, abrirGuia, type AccionGuia } from "@/lib/onboarding/guia-acceso";
import { esAppNativa } from "@/lib/nativa/puente";
import { relevarGuion } from "@/lib/malla/internet-gratuito/ventana-arranque";
import { VOLVER_DE_LA_CUENTA, enlaceAceptar, guardarVisita, leerVisita, recogerVisita, type VisitaDesdeNodo } from "@/lib/malla/internet-gratuito/ventana-web";
import { cn } from "@/lib/utils";

import { FondoLigero } from "./fondo-ligero";

const BOTON =
    "inline-flex min-h-[48px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-center font-semibold transition-colors duration-200 focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-sky-300 disabled:cursor-wait disabled:opacity-70";
const SECUNDARIO = "border border-white/25 bg-white/[0.04] text-white hover:bg-white/10";
const TARJETA = "mt-4 rounded-2xl border border-white/15 bg-[#0a0f20]/75 p-4 text-left backdrop-blur-md sm:p-5";

/** Fuera de la app, el enlace que la abre; dentro, la misma pantalla (`RUTA_INTERNET` en enlaces_app.rs). */
const ABRIR_APP = "starseed://malla/internet-gratuito";
const DENTRO_DE_LA_APP = "/red-mesh?vista=internet";

/** La guía se monta con el resto del OS: si aún no escucha, se espera un poco en vez de perder el toque. */
const guiaLista = () => typeof (window as unknown as { openStarseedGuide?: unknown }).openStarseedGuide === "function";

export function VentanaInternet() {
    const router = useRouter();
    const [visita, setVisita] = useState<VisitaDesdeNodo | null>(null);
    const [condiciones, setCondiciones] = useState(false);
    const [faltan, setFaltan] = useState(false);
    const [enApp, setEnApp] = useState(false);
    const [guia, setGuia] = useState<"reposo" | "abriendo" | "fallo">("reposo");
    const espera = useRef<number | undefined>(undefined);
    const casilla = useRef<HTMLInputElement>(null);

    const abrir = useCallback(() => {
        window.clearInterval(espera.current);
        const tope = Date.now() + 10_000;
        const probar = () => {
            const lista = guiaLista();
            if (!lista && Date.now() < tope) return false;
            window.clearInterval(espera.current);
            setGuia(lista && abrirGuia({ desde: "internet" }) ? "reposo" : "fallo");
            return true;
        };
        if (probar()) return;
        setGuia("abriendo");
        espera.current = window.setInterval(probar, 200);
    }, []);

    useEffect(() => {
        setEnApp(esAppNativa());
        const p = new URLSearchParams(window.location.search);
        // Vuelve de entrar o crear su cuenta: el nodo abre internet y su sistema cierra la ventana.
        const vuelta = p.get("listo") === "1" ? recogerVisita() : null;
        const ya = relevarGuion();
        setVisita(vuelta ?? leerVisita(window.location.hash));
        setCondiciones(ya.condiciones);
        setFaltan(ya.falta);
        if (vuelta) window.location.replace(enlaceAceptar(vuelta));
        else if (ya.guia || p.get("guia") === "1") abrir();
        return () => window.clearInterval(espera.current);
    }, [abrir]);

    // Desde un nodo, la descarga (GitHub) solo se alcanza con internet abierto: el nodo lo abre y sigue a instalar.
    const instalar = useCallback(() => {
        if (visita) window.location.assign(enlaceAceptar(visita, "instalar"));
        else router.push("/instalar");
    }, [router, visita]);

    const cuenta = useCallback((nueva: boolean) => {
        const p = new URLSearchParams();
        if (nueva) p.set("cuenta", "nueva");
        if (visita) {
            guardarVisita(visita);
            p.set("next", VOLVER_DE_LA_CUENTA);
        }
        router.push(p.size ? `/login?${p}` : "/login");
    }, [router, visita]);

    // El final de la guía: instalar, crear cuenta o entrar.
    useEffect(() => {
        const alPedir = (e: Event) => {
            const accion = (e as CustomEvent<{ accion?: AccionGuia }>).detail?.accion;
            if (accion === "instalar") instalar();
            else if (accion) cuenta(accion === "crear-cuenta");
        };
        window.addEventListener(EVENTO_ACCION_GUIA, alPedir);
        return () => window.removeEventListener(EVENTO_ACCION_GUIA, alPedir);
    }, [cuenta, instalar]);

    const conectar = () => {
        if (!visita) return;
        if (!condiciones) {
            setFaltan(true);
            casilla.current?.focus();
            return;
        }
        window.location.assign(enlaceAceptar(visita));
    };

    return (
        <main className="relative min-h-[100dvh] px-4 pb-12 pt-8 text-white">
            <FondoLigero />
            <div className="mx-auto w-full max-w-md">
                <header className="flex flex-col items-center text-center">
                    <SimboloStarSeed tamano={168} siembra className="-my-3" />
                    <p className="font-semibold text-sky-200">StarSeed Internet Libre</p>
                    <h1 className="mt-1 text-balance text-2xl font-bold leading-tight sm:text-3xl">Internet gratis, compartido entre vecinos</h1>
                    <p className="mt-2 text-white/85">
                        Este Wi-Fi lo sostienen personas con StarSeed OS. Puedes usarlo tal cual, o sumar tu aparato a la malla.
                    </p>
                </header>

                <section className={TARJETA} aria-labelledby="ig-conocer">
                    <h2 id="ig-conocer" className="font-semibold">¿Es tu primera vez?</h2>
                    <p className="mt-1 text-sm text-white/80">La guía te enseña cómo funciona StarSeed OS paso a paso. Al final decides si instalarlo o crear tu cuenta.</p>
                    <button type="button" data-ig="guia" onClick={abrir} disabled={guia === "abriendo"} className={cn(BOTON, "mt-3 bg-sky-300 text-[#04121f] hover:bg-sky-200")}>
                        <Compass className="h-5 w-5" aria-hidden />
                        <span data-ig-guia-normal hidden={guia === "abriendo"}>Empezar la guía de introducción</span>
                        <span data-ig-guia-espera hidden={guia !== "abriendo"}>Abriendo la guía…</span>
                    </button>
                    {guia === "fallo" && <p role="alert" className="mt-2 text-sm text-amber-200">La guía no ha podido cargar. Toca otra vez para reintentarlo.</p>}
                </section>

                <section className={TARJETA} aria-labelledby="ig-os">
                    <h2 id="ig-os" className="font-semibold">Con StarSeed OS</h2>
                    <p className="mt-1 text-sm text-white/80">
                        Tu aparato también hace de router: todos llegan más lejos y tú tienes prioridad. Usas y ofreces la misma cantidad, con un
                        límite que respeta tu aparato. Los datos móviles limitados no se comparten.
                    </p>
                    <div className="mt-3 space-y-2">
                        <a href={visita ? enlaceAceptar(visita, "abrir") : enApp ? DENTRO_DE_LA_APP : ABRIR_APP} data-ig="abrir" className={cn(BOTON, SECUNDARIO)}>
                            <ExternalLink className="h-5 w-5" aria-hidden /> Ya lo tengo: abrir StarSeed OS
                        </a>
                        <button type="button" data-ig="cuenta" onClick={() => cuenta(false)} className={cn(BOTON, SECUNDARIO)}>
                            <LogIn className="h-5 w-5" aria-hidden /> Iniciar sesión en mi cuenta
                        </button>
                        <button type="button" data-ig="instalar" onClick={instalar} className={cn(BOTON, SECUNDARIO)}>
                            <Download className="h-5 w-5" aria-hidden /> Instalar StarSeed OS
                        </button>
                    </div>
                    <p data-ig-con hidden={!visita} className="mt-2 text-xs text-white/70">Al terminar cualquiera de estas opciones, o la guía, tu aparato queda conectado a internet y la ventana se cierra: al usarlas aceptas las condiciones de uso de abajo.</p>
                </section>

                <section className={TARJETA} aria-labelledby="ig-wifi">
                    <h2 id="ig-wifi" className="font-semibold">Solo el Wi-Fi gratis</h2>
                    <div data-ig-con hidden={!visita}>
                        <p className="mt-1 text-sm text-white/80">
                            Sin cuenta y sin instalar nada. Tu aparato usa su Wi-Fi normal
                            {visita?.kbps ? `, hasta ${(visita.kbps / 1000).toLocaleString("es", { maximumFractionDigits: 1 })} Mb/s` : ""}.
                        </p>
                        <label className="mt-2 flex min-h-[44px] cursor-pointer items-center gap-3">
                            <input
                                ref={casilla}
                                id="ig-condiciones"
                                type="checkbox"
                                checked={condiciones}
                                aria-describedby={faltan ? "ig-faltan" : undefined}
                                onChange={(e) => { setCondiciones(e.target.checked); setFaltan(false); }}
                                className="h-6 w-6 shrink-0 cursor-pointer accent-emerald-300"
                            />
                            <span>Acepto las condiciones de uso</span>
                        </label>
                        <p id="ig-faltan" role="alert" hidden={!faltan} className="mb-2 text-sm text-amber-200">Marca que aceptas las condiciones de uso para conectarte.</p>
                        <button type="button" data-ig="conectar" onClick={conectar} className={cn(BOTON, "mt-1 bg-emerald-300 text-[#06210f] hover:bg-emerald-200")}>
                            <Wifi className="h-5 w-5" aria-hidden /> Conectarme gratis
                        </button>
                    </div>
                    <p data-ig-sin hidden={!!visita} className="mt-1 text-sm text-white/80">
                        Sin cuenta y sin instalar nada: conéctate a la red Wi-Fi «StarSeed Internet Libre» cuando tengas un nodo cerca y esta ventana se
                        abrirá sola con el botón para navegar.
                    </p>
                    <details className="mt-3 text-sm text-white/80">
                        <summary className="min-h-[32px] cursor-pointer text-sky-200">Condiciones de uso</summary>
                        <ul className="mt-1 list-disc space-y-1.5 pl-5">
                            <li>La velocidad se reparte entre todas las personas conectadas y tiene un límite.</li>
                            <li>Es una red abierta. Las páginas con candado (HTTPS) van protegidas; evita escribir datos personales en las demás.</li>
                            <li>No la uses para dañar, acosar ni para nada ilegal.</li>
                            <li>El nodo no guarda por dónde navegas. Recuerda tu aparato solo mientras sigues conectado.</li>
                            <li>Puedes moverte entre nodos sin volver aquí. Si te desconectas, esta ventana aparece otra vez.</li>
                        </ul>
                    </details>
                </section>
            </div>
        </main>
    );
}
