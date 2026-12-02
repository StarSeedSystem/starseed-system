/**
 * CTL1130F · modo de pantalla por sonda. Pura (sin red, sin disco, sin reloj).
 * Decide si usar pantalla fluida (WebRTC) o por cuadros (malla) basándose en
 * la sonda GStreamer del aparato controlado. Si la sonda dice que se puede,
 * el modo por defecto es fluido; la malla es respaldo cuando el fluido falla.
 */

const SI = "si";
const NO = "no";

export interface SondaResult {
    gstreamer: boolean;
    vp8_webrtc: boolean;
    linux: boolean;
}

export const SONDA_GSTREAMER_DEFECTO: SondaResult = {
    gstreamer: false,
    vp8_webrtc: false,
    linux: false,
};

export function sondaFluidaUsable(s: SondaResult): boolean {
    return s.gstreamer && s.vp8_webrtc;
}

export function sistemaOperativoAparato(sistemaOperativo?: string): string {
    return sistemaOperativo ?? (typeof navigator !== "undefined"
        ? (function detectar(): string {
              const ua = navigator.userAgent;
              if (/Linux|X11/i.test(ua) && !/Android/i.test(ua)) return "linux";
              if (/Mac/i.test(ua)) return "macos";
              if (/Windows/i.test(ua)) return "windows";
              if (/Android/i.test(ua)) return "android";
              return "desconocido";
          })()
        : "desconocido");
}

export interface ModoPantalla {
    modo: "fluido" | "malla";
    razon: string;
    primerCuadroMaxMs: number;
    /** En modo malla: si el cuadro solicitado ya cambió, devolver el nuevo en vez de error. */
    entregarCuadroNuevo: boolean;
}

export function decidirModoPantalla(
    sonda: SondaResult,
    sistemaOperativo?: string,
): ModoPantalla {
    const so = sistemaOperativoAparato(sistemaOperativo);
    const fluidaUsable = sondaFluidaUsable(sonda);

    if (fluidaUsable) {
        return {
            modo: "fluido",
            razon: "Sonda GStreamer: gstreamer=si, vp8_webrtc=si → WebRTC disponible",
            primerCuadroMaxMs: 2000,
            entregarCuadroNuevo: false,
        };
    }

    const esLinux = so === "linux";
    return {
        modo: "malla",
        razon: esLinux
            ? `Sonda GStreamer no disponible (gstreamer=${sonda.gstreamer ? SI : NO}, vp8_webrtc=${sonda.vp8_webrtc ? SI : NO}) → pantalla por cuadros`
            : `Sonda GStreamer no disponible → pantalla por cuadros`,
        primerCuadroMaxMs: esLinux ? 5000 : 2000,
        entregarCuadroNuevo: true,
    };
}

export function sondaDeCapacidades(caps: { gstreamer?: boolean; vp8_webrtc?: boolean; linux?: boolean }): SondaResult {
    return {
        gstreamer: caps.gstreamer === true,
        vp8_webrtc: caps.vp8_webrtc === true,
        linux: caps.linux === true,
    };
}

export function lineaModoDecidido(modo: "fluido" | "malla", sonda: SondaResult, so: string): string {
    const gstr = sonda.gstreamer ? SI : NO;
    const vp8 = sonda.vp8_webrtc ? SI : NO;
    if (modo === "fluido") {
        return `control-pantalla modo=fluido sonda-gstreamer gstreamer=${gstr} vp8_webrtc=${vp8} so=${so}`;
    }
    return `control-pantalla modo=malla so=${so} sonda-gstreamer gstreamer=${gstr} vp8_webrtc=${vp8}`;
}

/**
 * Calcula el primer cuadro máximo según el contexto.
 * - En Linux sin malla fluida: 5s (el aparato tarda en arrancar la captura)
 * - En otros sistemas o con sonda sí: 2s
 */
export function primerCuadroMaximoPara(linuxSinFluida: boolean): number {
    return linuxSinFluida ? 5000 : 2000;
}