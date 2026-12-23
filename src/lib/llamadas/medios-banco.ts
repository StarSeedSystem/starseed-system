/**
 * BAN1222D · medios de prueba para las llamadas del banco con la ventana oculta.
 *
 * WebKit (la app de la Mac) no abre el micrófono ni la cámara mientras la página no se ve: `getUserMedia` se queda
 * esperando sin error hasta que la ventana vuelve a la vista. El 22-12 (21:36 UTC) las llamadas de prueba de la Mac a
 * Maggaphone y a la tableta se quedaron en «paso=identidad» y nunca llegaron a «paso=medios» ni al timbre: el banco
 * las daba por «sin-marcar:tope» y el lado que recibe no se pudo probar.
 *
 * Solo para una llamada que pide el banco (`permitirMediosSinteticos`, ventana corta) y solo con la página oculta:
 * se usa un vídeo dibujado y un tono en silencio, sin pedir nada al sistema. Una llamada de una persona nunca pasa
 * por aquí: la ventana del banco caduca sola y con la página a la vista se piden los medios de verdad.
 */

let permitidosHasta = 0;

/** El banco abre una ventana corta en la que una llamada con la página oculta usa medios de prueba. */
export function permitirMediosSinteticos(ms: number, ahora: number = Date.now()): void {
    permitidosHasta = ahora + Math.max(0, Math.min(ms, 120_000));
}

/** Cierra la ventana (al terminar la prueba). */
export function cerrarMediosSinteticos(): void {
    permitidosHasta = 0;
}

/** ¿Toca usar medios de prueba? Solo dentro de la ventana del banco y con la página oculta. */
export function tocanMediosSinteticos(oculta: boolean, ahora: number = Date.now()): boolean {
    return oculta && ahora < permitidosHasta;
}

export function paginaOculta(): boolean {
    return typeof document !== "undefined" && document.visibilityState === "hidden";
}

/** Vídeo dibujado (canvas) y audio en silencio (WebAudio). null si el navegador no sabe hacerlos. */
export function crearMediosSinteticos(video: boolean): MediaStream | null {
    try {
        const pistas: MediaStreamTrack[] = [];
        const Ctx = (globalThis as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext }).AudioContext
            ?? (globalThis as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (Ctx) {
            const ac = new Ctx();
            const osc = ac.createOscillator();
            const vol = ac.createGain();
            vol.gain.value = 0;
            const destino = ac.createMediaStreamDestination();
            osc.connect(vol).connect(destino);
            osc.start();
            pistas.push(...destino.stream.getAudioTracks());
        }
        if (video && typeof document !== "undefined") {
            const c = document.createElement("canvas");
            c.width = 320;
            c.height = 240;
            const g = c.getContext("2d");
            const capturar = (c as HTMLCanvasElement & { captureStream?: (fps?: number) => MediaStream }).captureStream;
            if (g && typeof capturar === "function") {
                let n = 0;
                let s: MediaStream | null = null;
                let iv: ReturnType<typeof setInterval> | null = null;
                const dibujar = () => {
                    // `stop()` no lanza «ended»: se mira el estado de la pista para dejar de dibujar al colgar.
                    if (s && s.getVideoTracks().every((p) => p.readyState === "ended")) {
                        if (iv) clearInterval(iv);
                        return;
                    }
                    n++;
                    g.fillStyle = "#120a2a";
                    g.fillRect(0, 0, c.width, c.height);
                    g.fillStyle = "#e8d9ff";
                    g.font = "20px sans-serif";
                    g.fillText("StarSeed · prueba del banco", 16, 110);
                    g.fillText(new Date().toISOString().slice(11, 19), 16, 140);
                    g.fillRect((n * 7) % c.width, 200, 24, 8);
                };
                dibujar();
                s = capturar.call(c, 10);
                iv = setInterval(dibujar, 200);
                pistas.push(...s.getVideoTracks());
            }
        }
        if (!pistas.length) return null;
        return new MediaStream(pistas);
    } catch {
        return null;
    }
}
