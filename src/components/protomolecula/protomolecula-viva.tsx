"use client";
/**
 * La Protomolécula en grande dentro de un widget (WAS1222A): el mismo motor 4D de la orbe (caras
 * de cristal, transformaciones y voz) cuando el aparato da para ello, y la versión ligera en SVG
 * mientras carga, en aparatos modestos, con movimiento reducido o fuera de la pantalla. El motor
 * se carga a demanda y se destruye al dejar de verse: nunca queda un contexto WebGL de más.
 */
import * as React from "react";
import type { MotorOrbe } from "@/lib/protomolecula/orbe4d/motor";
import type { IdForma, Modo, Registro } from "@/lib/protomolecula/orbe4d/coreografia";
import { formaDeEstado, type EstadoAsistente } from "@/lib/widgets/astraura/estado-forma";
import { useNivelRender } from "@/lib/widgets/forma/nivel-dispositivo";
import { ProtomoleculaLigera } from "./protomolecula-ligera";

/** Por debajo de este lado el motor no se distingue de la versión ligera. */
const LADO_MINIMO_MOTOR = 96;
/** La forma ocupa ~0,55 del lienzo del motor: se agranda para que mida lo mismo que la ligera. */
const FACTOR_LIENZO = 1.6;
/** La flor de la vida que rodea a la forma se desvanece antes del borde del widget, sin cortes. */
const DESVANECER = "radial-gradient(closest-side, #000 50%, transparent 64%)";
const FPS_WIDGET = 30;

const MODO: Record<EstadoAsistente, Modo> = {
    calma: "reposo", escuchando: "atento", pensando: "cargando", hablando: "hablando", error: "reposo",
};

export interface ProtomoleculaVivaProps {
    estado: EstadoAsistente;
    tam: number;
    /** Forma en calma; sin ella, la secuencia de la orbe. Los demás estados tienen su propia forma. */
    forma?: IdForma;
    paleta?: Registro;
    visible?: boolean;
    animada?: boolean;
}

export function ProtomoleculaViva({ estado, tam, forma, paleta = "astraura", visible = true, animada = true }: ProtomoleculaVivaProps) {
    const nivel = useNivelRender();
    const hueco = React.useRef<HTMLSpanElement>(null);
    const motor = React.useRef<MotorOrbe | null>(null);
    const [listo, setListo] = React.useState(false);
    const lado = Math.round(tam * FACTOR_LIENZO);
    const registro: Registro = estado === "error" ? "trinity" : paleta;
    const formaAhora = estado === "calma" ? forma ?? null : formaDeEstado(estado);
    const conMotor = animada && visible && nivel === "pleno" && tam >= LADO_MINIMO_MOTOR && typeof WebGLRenderingContext !== "undefined";

    // Lo último pedido, para el motor que se crea más tarde.
    const pedido = React.useRef({ lado, registro, formaAhora, estado });
    pedido.current = { lado, registro, formaAhora, estado };

    React.useEffect(() => {
        const caja = hueco.current;
        if (!conMotor || !caja) return;
        let vivo = true;
        // Un lienzo por motor: al destruirlo se suelta también su contexto WebGL (el navegador solo
        // admite unos pocos, y perder el más viejo apagaría la orbe).
        const lienzo = document.createElement("canvas");
        lienzo.style.cssText = "width:100%;height:100%;display:block";
        void Promise.all([
            import("@/lib/protomolecula/orbe4d/motor"),
            import("@/lib/protomolecula/orbe4d/eventos"),
            import("@/lib/perf/ritmo-cuadros"),
        ]).then(([{ crearMotor }, { leerEstilo }, { fpsDelModo }]) => {
            if (!vivo) return;
            const p = pedido.current;
            const m = crearMotor(lienzo, {
                estilo: leerEstilo(window.localStorage), registro: p.registro, reducido: false, tamano: p.lado,
                fpsMaximo: () => Math.min(fpsDelModo() || FPS_WIDGET, FPS_WIDGET),
            });
            if (!m) return;
            caja.appendChild(lienzo);
            motor.current = m;
            m.fijarForma(p.formaAhora);
            m.fijarModo(MODO[p.estado]);
            setListo(true);
        }).catch(() => { /* sin motor: se queda la versión ligera */ });
        return () => {
            vivo = false;
            motor.current?.destruir();
            motor.current = null;
            lienzo.remove();
            const gl = lienzo.getContext("webgl2") ?? lienzo.getContext("webgl");
            gl?.getExtension("WEBGL_lose_context")?.loseContext();
            setListo(false);
        };
    }, [conMotor]);

    React.useEffect(() => { motor.current?.redimensionar(lado); }, [lado]);
    React.useEffect(() => { motor.current?.fijarRegistro(registro); }, [registro]);
    React.useEffect(() => { motor.current?.fijarForma(formaAhora); }, [formaAhora]);
    React.useEffect(() => { motor.current?.fijarModo(MODO[estado]); }, [estado]);

    return (
        <span className="pointer-events-none relative grid place-items-center" style={{ width: tam, height: tam }} data-motor={listo ? "4d" : "ligero"}>
            {!listo && (
                <ProtomoleculaLigera estado={estado} tam={tam} animada={animada && visible} forma={formaAhora ?? undefined} paleta={registro} />
            )}
            <span ref={hueco} aria-hidden
                className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 transition-opacity duration-300"
                style={{ width: lado, height: lado, opacity: listo ? 1 : 0, maskImage: DESVANECER, WebkitMaskImage: DESVANECER }} />
        </span>
    );
}
