/**
 * CTL1223A · vigía del vídeo congelado: llegan y se descodifican cuadros, pero el elemento de vídeo no los pinta.
 *
 * (Que no LLEGUEN cuadros es otra cosa y ya se dice como «sin-cuadros».) El remedio es volver a enganchar el flujo al
 * elemento. No reabre la sesión: en Android eso obligaría a la persona a aceptar otra vez la pantalla fluida.
 *
 * VPN1224D · en la app de la Mac el contador `totalVideoFrames` puede quedarse quieto aunque la imagen sí cambie (visto
 * el 24-12 con la Maggaphone): el aviso tapaba una pantalla que funcionaba. Ahora se cuentan los cuadros presentados
 * (`requestVideoFrameCallback`) además del total, y con imagen a la vista no se juzga un contador que nunca ha crecido.
 */

export const CONGELADO_MS = 3000;
export const MAX_REENGANCHES = 3;

export interface MuestraVideo {
    ahora: number;
    /** Cuadros por segundo descodificados según la conexión. */
    fps: number;
    /** Total de cuadros que el elemento dice haber pintado; null si el navegador no lo cuenta. */
    pintados: number | null;
    /** El elemento ya tiene una imagen (tamaño y datos). Sin ella, un contador a cero sí es prueba de que no pinta. */
    conImagen?: boolean;
    /** La página no se ve: el navegador deja de pintar a propósito. */
    oculta: boolean;
}

export class VigiaVideo {
    private ultimos: number | null = null;
    private desde: number | null = null;
    private intentos = 0;
    /** El contador ha crecido alguna vez: se puede confiar en que, si se para, el vídeo se paró. */
    private fiable = false;

    /** «reenganchar» si toca volver a conectar el elemento; «rendido» si ya se intentó `MAX_REENGANCHES` veces; si no, «bien». */
    mirar(m: MuestraVideo): "bien" | "reenganchar" | "rendido" {
        if (m.pintados === null || m.oculta || m.fps <= 0) {
            this.desde = null;
            this.ultimos = m.pintados;
            return "bien";
        }
        if (this.ultimos !== null && m.pintados > this.ultimos) this.fiable = true;
        if (!this.fiable && m.conImagen) {
            this.desde = null;
            this.ultimos = m.pintados;
            return "bien";
        }
        if (this.ultimos === null || m.pintados > this.ultimos) {
            this.ultimos = m.pintados;
            this.desde = m.ahora;
            this.intentos = 0;
            return "bien";
        }
        this.ultimos = m.pintados; // al reenganchar, la cuenta del elemento puede volver a cero
        if (this.desde === null) this.desde = m.ahora;
        // Cada intento espera el doble que el anterior.
        if (m.ahora - this.desde < CONGELADO_MS * 2 ** this.intentos) return "bien";
        if (this.intentos >= MAX_REENGANCHES) return "rendido";
        this.intentos += 1;
        this.desde = m.ahora;
        return "reenganchar";
    }
}

type VideoContable = Pick<HTMLVideoElement, "videoWidth" | "readyState"> & {
    getVideoPlaybackQuality?: () => { totalVideoFrames?: number };
    requestVideoFrameCallback?: (cb: () => void) => number;
    cancelVideoFrameCallback?: (id: number) => void;
};

/** Cuenta lo que un `<video>` pinta de verdad: cuadros presentados más el total del navegador (basta con que uno crezca). */
export class ContadorPintados {
    private presentados = 0;
    private id: number | null = null;

    constructor(private readonly video: VideoContable) {
        this.seguir();
    }

    private seguir(): void {
        if (typeof this.video.requestVideoFrameCallback !== "function") return;
        this.id = this.video.requestVideoFrameCallback(() => {
            this.presentados += 1;
            this.seguir();
        });
    }

    /** Tras volver a enganchar el flujo, el aviso pendiente puede haberse perdido con el anterior. */
    reenganchar(): void {
        this.soltar();
        this.seguir();
    }

    leer(): { pintados: number | null; conImagen: boolean } {
        const total = this.video.getVideoPlaybackQuality?.().totalVideoFrames;
        const porAviso = typeof this.video.requestVideoFrameCallback === "function";
        const pintados = typeof total === "number" ? total + this.presentados : porAviso ? this.presentados : null;
        return { pintados, conImagen: this.video.videoWidth > 0 && this.video.readyState >= 2 };
    }

    soltar(): void {
        if (this.id !== null) this.video.cancelVideoFrameCallback?.(this.id);
        this.id = null;
    }
}
