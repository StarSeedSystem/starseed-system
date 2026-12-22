/**
 * Reparto de este nodo · lado servidor (REP1222B). Lee el estado y cumple las órdenes de la pantalla usando las
 * mismas piezas que la terminal: `scripts/puente/servidor_ia_servicio.sh` y `servicios/servidor-ia/bin/repartir.mjs`.
 */
import { execFile, spawn } from "node:child_process";
import { closeSync, openSync } from "node:fs";
import { mkdir, readFile, readdir, rm, stat, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

import { raizDelProyecto } from "@/lib/mando/raiz";
import { SOLICITUDES_DIA, type EstadoRepartoNodo, type OrdenReparto } from "./reparto-nodo-tipos";

const correr = promisify(execFile);
/** El segundo es donde se pone si otro programa tiene el primero (`servicios/servidor-ia/src/vecinos.mjs`). */
const SERVIDORES = ["http://127.0.0.1:4480", "http://127.0.0.1:4483"];
const PARTIDO = "http://127.0.0.1:8796";

const casa = (...partes: string[]) => join(homedir(), ".starseed", ...partes);
const carpetaModelos = () => casa("motores-ia", "modelos");
const archivoReparto = () => casa("reparto-ia.json");
/** Lo relee solo `servicios/servidor-ia/bin/servidor-ia.mjs`. */
const archivoPublico = () => casa("servidor-ia-publico.json");
const archivoPreferencias = () => casa("servidor-ia-preferencias.json");
const registro = () => casa("reparto-ia.log");

interface Guardado {
    pid: number;
    modelo: string;
    ayudantes: string[];
    desde: string;
}

async function pedir<T>(url: string): Promise<T | null> {
    try {
        const r = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(3_000) });
        return r.ok ? ((await r.json()) as T) : null;
    } catch {
        return null;
    }
}

async function leerModelos(): Promise<EstadoRepartoNodo["modelos"]> {
    const nombres = (await readdir(carpetaModelos()).catch(() => [])).filter((n) => /^[\w][\w.-]*\.gguf$/i.test(n)).sort();
    const tamanos = await Promise.all(nombres.map((n) => stat(join(carpetaModelos(), n)).catch(() => null)));
    return nombres.flatMap((nombre, i) => {
        const t = tamanos[i];
        return t ? [{ nombre, gb: t.size / 1024 ** 3 }] : [];
    });
}

/** La misma regla que `servicios/servidor-ia/src/vecinos.mjs`: un `Host starseed-…` es un nodo propio. */
async function leerNodos(): Promise<string[]> {
    const texto = await readFile(join(homedir(), ".ssh", "config"), "utf8").catch(() => "");
    const nombres = [...texto.matchAll(/^\s*host\s+(.+)$/gim)].flatMap((m) => m[1].split(/\s+/));
    return [...new Set(nombres.filter((n) => /^starseed-[a-z0-9-]{1,31}$/.test(n)))];
}

/** El reparto guardado, solo si ese pid sigue siendo el nuestro: los pid se reutilizan. */
async function repartoVivo(): Promise<Guardado | null> {
    try {
        const g = JSON.parse(await readFile(archivoReparto(), "utf8")) as Guardado;
        if (!Number.isInteger(g.pid) || g.pid <= 1) return null;
        const { stdout } = await correr("ps", ["-o", "command=", "-p", String(g.pid)]);
        return stdout.includes("repartir.mjs") ? g : null;
    } catch {
        return null;
    }
}

async function ultimoAviso(): Promise<string | undefined> {
    const hubo = await readFile(archivoReparto(), "utf8").catch(() => "");
    if (!hubo) return undefined;
    const lineas = (await readFile(registro(), "utf8").catch(() => "")).split("\n").filter((l) => l.startsWith("repartir: "));
    return lineas.at(-1)?.slice("repartir: ".length, 300);
}

async function leerAjustes(archivo: string): Promise<Record<string, unknown>> {
    try {
        const j: unknown = JSON.parse(await readFile(archivo, "utf8"));
        return j && typeof j === "object" ? (j as Record<string, unknown>) : {};
    } catch {
        return {};
    }
}

async function servidorVivo(): Promise<string | null> {
    const salud = await Promise.all(SERVIDORES.map((s) => pedir<{ servicio?: string }>(`${s}/salud`)));
    return SERVIDORES[salud.findIndex((x) => x?.servicio === "servidor-ia")] ?? null;
}

export async function estadoReparto(): Promise<EstadoRepartoNodo> {
    const servidor = await servidorVivo();
    const [m, lista, modelos, nodos, vivo, listo, publica, preferencias] = await Promise.all([
        servidor ? pedir<{ motores?: { id: string; nombre: string; modelos: number; par?: boolean }[] }>(`${servidor}/motores?fresco=1`) : null,
        servidor ? pedir<{ data?: { id: string; owned_by: string; par?: boolean }[] }>(`${servidor}/v1/models`) : null,
        leerModelos(),
        leerNodos(),
        repartoVivo(),
        pedir<unknown>(`${PARTIDO}/health`),
        leerAjustes(archivoPublico()),
        leerAjustes(archivoPreferencias()),
    ]);
    const aviso = vivo ? undefined : await ultimoAviso();
    return {
        servidor: servidor !== null,
        motores: (m?.motores ?? []).filter((x) => x.modelos > 0).map((x) => ({ id: x.id, nombre: x.nombre, modelos: x.modelos, nodo: Boolean(x.par) })),
        instalados: (lista?.data ?? []).filter((x) => x.owned_by !== "starseed").map((x) => ({ id: x.id, nodo: x.par ? x.owned_by : "" })),
        liberados: preferencias.liberados !== false,
        modelos,
        nodos,
        reparto: vivo ? { modelo: vivo.modelo, ayudantes: vivo.ayudantes, desde: vivo.desde, listo: listo !== null } : null,
        publica: { activo: publica.activo === true, solicitudesDia: Number(publica.solicitudesDia) || SOLICITUDES_DIA[0] },
        ...(aviso ? { aviso } : {}),
    };
}

async function repartir(o: Extract<OrdenReparto, { accion: "repartir" }>): Promise<void> {
    if (await repartoVivo()) throw new Error("ya hay un modelo repartido: apágalo antes.");
    await mkdir(casa(), { recursive: true });
    const salida = openSync(registro(), "w");
    try {
        const hijo = spawn(
            process.execPath,
            [join(raizDelProyecto(), "servicios", "servidor-ia", "bin", "repartir.mjs"), join(carpetaModelos(), o.modelo), ...o.ayudantes.flatMap((a) => ["--ayudante", a])],
            // Suelto: sigue sirviendo aunque Genesis se reinicie.
            { detached: true, stdio: ["ignore", salida, salida], env: { ...process.env, PATH: `${join(homedir(), ".local", "bin")}:${process.env.PATH ?? ""}` } },
        );
        await new Promise<void>((si, no) => {
            hijo.once("spawn", si);
            hijo.once("error", no);
        });
        hijo.unref();
        const guardado: Guardado = { pid: hijo.pid as number, modelo: o.modelo, ayudantes: o.ayudantes, desde: new Date().toISOString() };
        await writeFile(archivoReparto(), JSON.stringify(guardado));
    } finally {
        closeSync(salida);
    }
}

export async function cumplirOrden(o: OrdenReparto): Promise<void> {
    if (o.accion === "repartir") return repartir(o);
    if (o.accion === "ofrecer") {
        await mkdir(casa(), { recursive: true });
        // Se conservan los demás límites que alguien haya puesto a mano.
        await writeFile(archivoPublico(), JSON.stringify({ ...(await leerAjustes(archivoPublico())), activo: o.encender, solicitudesDia: o.solicitudesDia }));
        return;
    }
    if (o.accion === "preferir") {
        await mkdir(casa(), { recursive: true });
        await writeFile(archivoPreferencias(), JSON.stringify({ ...(await leerAjustes(archivoPreferencias())), liberados: o.liberados }));
        return;
    }
    if (o.accion === "apagar") {
        const vivo = await repartoVivo();
        if (vivo) process.kill(vivo.pid, "SIGTERM");
        await rm(archivoReparto(), { force: true });
        // Cierra también los ayudantes de los otros nodos: se le da un momento antes de volver a mirar.
        for (let i = 0; vivo && i < 20 && (await sigue(vivo.pid)); i++) await new Promise((s) => setTimeout(s, 250));
        return;
    }
    await correr("bash", [join(raizDelProyecto(), "scripts", "puente", "servidor_ia_servicio.sh"), o.encender ? "encender" : "apagar"], { timeout: 50_000 });
}

async function sigue(pid: number): Promise<boolean> {
    try {
        process.kill(pid, 0);
        return true;
    } catch {
        return false;
    }
}
