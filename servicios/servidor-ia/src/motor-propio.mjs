/**
 * Motor de este nodo, solo cuando hace falta (REP1222B · 2026-12-22).
 *
 * Con llama.cpp puesto y algún .gguf en ~/.starseed/motores-ia/modelos, arranca `llama-server` en modo
 * enrutador: ocupa casi nada hasta que alguien pide un modelo, tiene uno cargado como mucho y suelta la
 * memoria a los cinco minutos sin uso. Solo ofrece los que caben en la memoria del nodo.
 */
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, rmSync, statSync, symlinkSync } from "node:fs";
import { totalmem } from "node:os";
import { join } from "node:path";

export const PUERTO_MOTOR = 8798;
export const MOTOR_PROPIO = { id: "nodo", nombre: "Modelos de este nodo", base: `http://127.0.0.1:${PUERTO_MOTOR}/v1` };
/** Parte de la memoria TOTAL que puede ocupar el archivo: el resto es para el sistema y el contexto. */
const FRACCION = 0.6;
const REVISION_MS = 60_000;

/** Los que caben enteros aquí. Los partidos en varios archivos necesitan `repartir.mjs`. PURA. */
export function losQueCaben(archivos, memoriaBytes) {
    return archivos.filter((a) => /^[\w.-]+\.gguf$/i.test(a.nombre) && !/-\d{5}-of-\d{5}\.gguf$/i.test(a.nombre) && a.bytes > 0 && a.bytes <= memoriaBytes * FRACCION).map((a) => a.nombre).sort();
}

function lanzar(bin, carpeta) {
    return spawn(bin, ["--models-dir", carpeta, "--models-max", "1", "--sleep-idle-seconds", "300", "--host", "127.0.0.1", "--port", String(PUERTO_MOTOR), "-c", "4096"], { stdio: "ignore" });
}

/** Vigila la carpeta: arranca al aparecer un modelo, se rehace si cambian y se apaga si no queda ninguno. */
export function cuidarMotor(casa, { arrancar = lanzar, memoria = totalmem(), revisionMs = REVISION_MS } = {}) {
    const raiz = join(casa, ".starseed", "motores-ia");
    const origen = join(raiz, "modelos");
    const enUso = join(raiz, "en-uso");
    const bin = join(casa, ".local", "bin", "llama-server");
    let hijo = null;
    let puestos = "";

    function revisar() {
        let archivos = [];
        try {
            archivos = readdirSync(origen).map((nombre) => ({ nombre, bytes: statSync(join(origen, nombre)).size }));
        } catch {
            /* sin carpeta de modelos: no hay motor que arrancar */
        }
        const caben = existsSync(bin) ? losQueCaben(archivos, memoria) : [];
        const clave = caben.join("\n");
        if (clave === puestos && (hijo || !clave)) return;
        hijo?.kill("SIGTERM");
        hijo = null;
        puestos = clave;
        if (!clave) return;
        // Carpeta propia con enlaces: el enrutador ofrece todo lo que ve, también lo que no cabe.
        rmSync(enUso, { recursive: true, force: true });
        mkdirSync(enUso, { recursive: true });
        for (const n of caben) symlinkSync(join(origen, n), join(enUso, n));
        const nuevo = arrancar(bin, enUso);
        hijo = nuevo;
        const perdido = () => {
            if (hijo === nuevo) hijo = null; // la próxima revisión lo vuelve a arrancar
        };
        nuevo.once("exit", perdido);
        nuevo.once("error", perdido);
    }

    revisar();
    const reloj = setInterval(revisar, revisionMs);
    reloj.unref?.();
    return {
        revisar,
        parar() {
            clearInterval(reloj);
            hijo?.kill("SIGTERM");
            hijo = null;
        },
    };
}
