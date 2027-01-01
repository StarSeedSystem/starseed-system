"use client";
/**
 * Montaje global del salvapantallas y del bloqueo automático (SAL1224). Vive en el layout raíz: solo cuenta el tiempo
 * sin uso y pide mantener la pantalla encendida; lo que se ve se carga a demanda.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { flushSync } from "react-dom";
import { useDespierto } from "@/lib/install/usar-despierto";
import { hayOcupacion } from "@/lib/actualizaciones/momento-navegador";
import { leerSalva, useSalva } from "@/lib/salvapantallas/almacen";
import { EVENTO_SALVA_VER } from "@/lib/salvapantallas/config";
import { decidirFase, mantenerDespierta, type FasePantalla } from "@/lib/salvapantallas/inactividad";
import { EVENTO_BLOQUEADO, EVENTO_BLOQUEAR, estaBloqueado } from "@/lib/bloqueo/politica-bloqueo";
import "./salvapantallas.css";

const cargar = () => import("./pantalla-salva");
const PantallaSalva = dynamic(cargar, { ssr: false });

/** Algo que se está mirando sin tocar: un video con sonido o a la vista, pantalla completa, una llamada o un marco con el foco. */
export function hayAlgoQueMirar(doc: Document = document): boolean {
    if (hayOcupacion() || doc.fullscreenElement) return true;
    if (doc.activeElement instanceof HTMLIFrameElement && !doc.activeElement.closest("[data-salva-capa]")) return true;
    return [...doc.querySelectorAll("video")].some((v) =>
        !v.paused && !v.ended && !v.closest("[data-fondo-os], [data-salva-capa]") && !(v.muted && v.loop));
}

/** Lo que tiene que verse sí o sí: una llamada que entra o una alarma. */
export const hayUrgencia = (doc: Document = document): boolean => Boolean(doc.querySelector("[data-aviso-urgente]"));

/** Funde la pantalla entera al entrar y al salir, donde el navegador sabe hacerlo. */
function fundir(cambio: () => void): void {
    const doc = document as Document & { startViewTransition?: (f: () => void) => { ready: Promise<void>; finished: Promise<void> } };
    if (!doc.startViewTransition || doc.hidden || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) { cambio(); return; }
    const t = doc.startViewTransition(() => flushSync(cambio));
    t.ready.catch(() => undefined);
    t.finished.catch(() => undefined);
}

export function SalvapantallasMontaje() {
    // Dentro de un marco (el propio salvapantallas con una app, o una ventana del escritorio) manda la página de fuera.
    const [raiz, setRaiz] = useState(false);
    useEffect(() => setRaiz(window.self === window.top), []);
    return raiz ? <Vigia /> : null;
}

function Vigia() {
    const { diseno } = useSalva();
    const [fase, setFase] = useState<FasePantalla>("normal");
    const [bloqueado, setBloqueado] = useState(false);
    const [despierta, setDespierta] = useState(false);
    const actividad = useRef(Date.now());
    const aMano = useRef(false);
    const actual = useRef<FasePantalla>("normal");
    useDespierto(despierta);

    const pasarA = useCallback((nueva: FasePantalla) => {
        if (nueva === actual.current) return;
        actual.current = nueva;
        const cambiar = () => fundir(() => setFase(nueva));
        if (nueva === "normal") cambiar();
        else void cargar().then(() => { if (actual.current === nueva) cambiar(); }, () => { actual.current = "normal"; });
    }, []);

    const evaluar = useCallback(() => {
        if (document.hidden) return;
        const { tiempos } = leerSalva();
        if (actual.current !== "normal" && hayUrgencia()) {
            aMano.current = false;
            actividad.current = Date.now();
        }
        const ocupada = hayAlgoQueMirar();
        // Lo que se toca dentro de un marco no llega aquí: con el foco en él, se está usando.
        if (document.activeElement instanceof HTMLIFrameElement && document.hasFocus()) actividad.current = Date.now();
        // Mirar un video cuenta como usar la pantalla: al terminar, el tiempo empieza de cero.
        if (ocupada && actual.current === "normal") actividad.current = Date.now();
        const m = { tiempos, quieta: Date.now() - actividad.current, ocupada, aMano: aMano.current };
        const nueva = decidirFase(m);
        setDespierta(mantenerDespierta(m));
        if (nueva === "apagada" && actual.current !== "apagada" && tiempos.pedirClave) window.dispatchEvent(new Event(EVENTO_BLOQUEAR));
        pasarA(nueva);
    }, [pasarA]);

    const usar = useCallback(() => { actividad.current = Date.now(); }, []);
    const salir = useCallback(() => { aMano.current = false; usar(); pasarA("normal"); }, [usar, pasarA]);

    useEffect(() => {
        // Con el salvapantallas puesto, `PantallaSalva` decide qué cuenta como uso.
        const tocar = () => { if (actual.current === "normal") usar(); };
        const volver = () => { if (!document.hidden) { if (actual.current === "apagada") salir(); else usar(); evaluar(); } };
        const ver = () => { aMano.current = true; usar(); evaluar(); };
        const bloqueo = () => setBloqueado(estaBloqueado());
        const gestos = ["pointerdown", "pointermove", "keydown", "wheel", "touchstart", "scroll"] as const;
        for (const g of gestos) window.addEventListener(g, tocar, { passive: true, capture: true });
        document.addEventListener("visibilitychange", volver);
        window.addEventListener(EVENTO_SALVA_VER, ver);
        window.addEventListener(EVENTO_BLOQUEADO, bloqueo);
        bloqueo();
        evaluar();
        const reloj = window.setInterval(evaluar, 1000);
        return () => {
            window.clearInterval(reloj);
            for (const g of gestos) window.removeEventListener(g, tocar, { capture: true });
            document.removeEventListener("visibilitychange", volver);
            window.removeEventListener(EVENTO_SALVA_VER, ver);
            window.removeEventListener(EVENTO_BLOQUEADO, bloqueo);
        };
    }, [evaluar, salir, usar]);

    return fase === "normal" ? null : <PantallaSalva fase={fase} diseno={diseno} bloqueado={bloqueado} onSalir={salir} onActividad={usar} />;
}
