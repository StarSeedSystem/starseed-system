/**
 * Encuentra solo los servidores de IA de tus otros nodos (REP1222B · 2026-12-22).
 *
 * Tus nodos ya están en la configuración de SSH de esta máquina con el nombre `starseed-<algo>`: esa
 * llave es la prueba de que son tuyos y además cifra. Por cada uno se abre un túnel a su
 * 127.0.0.1:4480 y, si allí contesta un servidor-ia, entra como par propio. Si se cae, sale y se
 * vuelve a probar cada vez más despacio (de 30 s a 10 min). Nada se abre a la red.
 */
import { spawn } from "node:child_process";

export const PUERTO_REMOTO = 4480;
/** Puertos locales de los túneles: uno por nodo, desde aquí. */
export const PUERTO_TUNELES = 44800;
export const ESPERA_MIN_MS = 30_000;
export const ESPERA_MAX_MS = 600_000;
const REVISION_MS = 30_000;
const MAX_NODOS = 8;

/** Nodos propios de un `~/.ssh/config`: `Host starseed-…`, sin comodines ni repetidos. PURA. */
export function nodosDeSsh(texto) {
    const nombres = String(texto || "")
        .split("\n")
        .flatMap((l) => (/^\s*host\s+(.+)$/i.exec(l)?.[1] ?? "").split(/\s+/))
        .filter((n) => /^starseed-[a-z0-9-]{1,31}$/.test(n));
    return [...new Set(nombres)].slice(0, MAX_NODOS);
}

/** Cuánto esperar tras `fallos` seguidos. PURA. */
export function esperaTras(fallos) {
    return Math.min(ESPERA_MAX_MS, ESPERA_MIN_MS * 2 ** Math.max(0, fallos - 1));
}

function abrirTunel(nodo, puerto) {
    return spawn(
        "ssh",
        ["-N", "-o", "BatchMode=yes", "-o", "ConnectTimeout=20", "-o", "ExitOnForwardFailure=yes", "-o", "ServerAliveInterval=30", "-o", "ServerAliveCountMax=3", "-L", `127.0.0.1:${puerto}:127.0.0.1:${PUERTO_REMOTO}`, nodo],
        { stdio: "ignore" },
    );
}

/**
 * Mantiene los túneles. `pares()` da los que contestan ahora, para `crearApp`. `abrir`, `fetchImpl` y
 * `revisionMs` se inyectan en las pruebas.
 */
export function buscarVecinos(nodos, { abrir = abrirTunel, fetchImpl = fetch, revisionMs = REVISION_MS, ahora = Date.now } = {}) {
    const vecinos = nodos.map((nodo, i) => ({ nodo, id: nodo.slice("starseed-".length), puerto: PUERTO_TUNELES + i, hijo: null, vivo: false, fallos: 0, desde: 0 }));
    let parado = false;

    async function contesta(v) {
        try {
            const r = await fetchImpl(`http://127.0.0.1:${v.puerto}/salud`, { signal: AbortSignal.timeout(5_000) });
            return r.ok && (await r.json())?.servicio === "servidor-ia";
        } catch {
            return false;
        }
    }

    function cerrar(v) {
        v.hijo?.kill("SIGTERM");
        v.hijo = null;
        v.vivo = false;
    }

    async function revisar(v) {
        if (v.hijo) {
            const ok = await contesta(v);
            if (parado || !v.hijo) return;
            v.vivo = ok;
            if (ok) {
                v.fallos = 0;
                return;
            }
            // Un túnel recién abierto tarda en estar listo: se le da una revisión entera antes de cerrarlo.
            if (ahora() - v.desde < revisionMs) return;
            cerrar(v);
            v.fallos += 1;
            v.desde = ahora();
            return;
        }
        if (v.fallos && ahora() - v.desde < esperaTras(v.fallos)) return;
        const hijo = abrir(v.nodo, v.puerto);
        v.hijo = hijo;
        v.desde = ahora();
        const perdido = () => {
            if (v.hijo !== hijo) return;
            v.hijo = null;
            v.vivo = false;
            v.fallos += 1;
            v.desde = ahora();
        };
        hijo.once("exit", perdido);
        hijo.once("error", perdido);
    }

    const vuelta = () => Promise.all(vecinos.map(revisar));
    void vuelta();
    // La segunda pasada llega pronto para que un nodo sano no tarde medio minuto en aparecer.
    const pronto = setTimeout(vuelta, Math.min(4_000, revisionMs));
    const reloj = setInterval(vuelta, revisionMs);
    pronto.unref?.();
    reloj.unref?.();

    return {
        vuelta,
        pares: () => vecinos.filter((v) => v.vivo).map((v) => ({ id: v.id, nombre: v.id[0].toUpperCase() + v.id.slice(1), base: `http://127.0.0.1:${v.puerto}/v1` })),
        estado: () => vecinos.map((v) => ({ nodo: v.nodo, id: v.id, vivo: v.vivo })),
        parar() {
            parado = true;
            clearTimeout(pronto);
            clearInterval(reloj);
            vecinos.forEach(cerrar);
        },
    };
}
