#!/usr/bin/env node
/**
 * Sirve un modelo GGUF que no cabe en este nodo prestando memoria de otros nodos TUYOS.
 *
 *   node bin/repartir.mjs modelo.gguf --ayudante <nodo-ssh> [--ayudante <otro>] [--ver] [--puerto 8796] [--contexto 4096] [--reservar 0]
 *
 * Mide la memoria libre de cada nodo, decide cuántas capas procesa cada uno y arranca `llama-server`
 * aquí. A cada ayudante llega por SSH, que a la vez enciende su `ggml-rpc-server` en el bucle local y
 * abre el túnel; al cerrar con Ctrl+C se apaga todo. Si el modelo cabe aquí entero, no usa a nadie.
 * `--reservar` son los GB de este nodo que no se tocan. `--ver` enseña el reparto y no arranca nada. Antes, en cada nodo: deploy/reparto-ia/instalar-motores.sh
 */
import { execFile, spawn } from "node:child_process";
import { closeSync, openSync, readSync, statSync } from "node:fs";
import { connect } from "node:net";
import { parseArgs, promisify } from "node:util";

import { argumentos, capasDeGguf, repartirCapas } from "../src/reparto-capas.mjs";

const PUERTO_RPC = 50052;
const SSH = ["-o", "BatchMode=yes", "-o", "ConnectTimeout=20"];
/** GB libres, en Linux y en macOS. */
const MEDIR = `if [ -r /proc/meminfo ]; then awk '/^MemAvailable/ {printf "%.2f", $2/1048576}' /proc/meminfo; else vm_stat | awk '/page size of/ {t=$8} /Pages (free|inactive|speculative|purgeable)/ {gsub("\\\\.","",$NF); s+=$NF} END {printf "%.2f", s*t/1073741824}'; fi`;

const ejecutar = promisify(execFile);
const salir = (texto) => {
    console.error(`repartir: ${texto}`);
    process.exit(1);
};

let opciones;
try {
    opciones = parseArgs({
        allowPositionals: true,
        options: { ayudante: { type: "string", multiple: true, default: [] }, ver: { type: "boolean", default: false }, puerto: { type: "string", default: "8796" }, contexto: { type: "string", default: "4096" }, reservar: { type: "string", default: "0" } },
    });
} catch (e) {
    salir(e.message);
}
const { values: o, positionals: [archivo] } = opciones;
if (!archivo) salir("di qué archivo .gguf hay que servir.");
// Un nombre que empezara por «-» sería una opción de ssh, no un nodo.
if (o.ayudante.some((h) => !/^[\w][\w.@-]*$/.test(h))) salir("un ayudante es el nombre de un nodo de tu configuración de SSH.");
if (![o.puerto, o.contexto].every((n) => /^\d+$/.test(n))) salir("--puerto y --contexto son números.");
if (!(Number(o.reservar) >= 0)) salir("--reservar son GB.");

function leerModelo() {
    const bytes = statSync(archivo).size;
    const trozo = Buffer.alloc(Math.min(bytes, 32 * 1024 * 1024));
    const fd = openSync(archivo, "r");
    readSync(fd, trozo, 0, trozo.length, 0);
    closeSync(fd);
    return { modeloGb: bytes / 1024 ** 3, capas: capasDeGguf(trozo) };
}

async function medir(nodo) {
    const { stdout } = nodo ? await ejecutar("ssh", [...SSH, nodo, MEDIR], { timeout: 30_000 }) : await ejecutar("sh", ["-c", MEDIR]);
    const gb = Number(stdout.trim());
    if (!Number.isFinite(gb)) throw new Error("no dijo cuánta memoria tiene libre");
    return gb;
}

/**
 * Enciende el ayudante. Con sitio de sobra guarda en su disco los trozos que recibe (`-c`): la primera
 * vez viajan por la red y las siguientes ya los tiene.
 */
const ENCENDER = `guardar=; [ "$(df -Pm "$HOME" | awk 'NR==2 {print $4}')" -gt 20000 ] && guardar=-c; exec "$HOME/.local/bin/ggml-rpc-server" -H 127.0.0.1 -p ${PUERTO_RPC} $guardar`;

const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const abierto = (puerto) =>
    new Promise((si) => {
        const s = connect(puerto, "127.0.0.1");
        s.once("connect", () => { s.destroy(); si(true); });
        s.once("error", () => si(false));
    });

let modelo;
try {
    modelo = leerModelo();
} catch (e) {
    salir(`no se pudo leer el modelo: ${e.message}`);
}
if (!modelo.capas) salir("no es un GGUF completo: no dice cuántas capas tiene.");

const ayudantes = [];
for (const id of new Set(o.ayudante)) {
    try {
        ayudantes.push({ id, libreGb: await medir(id) });
    } catch {
        console.error(`repartir: ${id} no contesta ahora; sigo sin ese nodo.`);
    }
}
const principalLibreGb = Math.max(0, (await medir()) - Number(o.reservar));
const reparto = repartirCapas({ ...modelo, principalLibreGb, ayudantes });
if (reparto.error) salir(`no cabe: ${reparto.error}.`);

console.log(`Modelo de ${modelo.modeloGb.toFixed(1)} GB y ${modelo.capas} capas.`);
console.log(`  este nodo (${principalLibreGb.toFixed(1)} GB libres): ${reparto.propias} de ${modelo.capas + 1}`);
for (const p of reparto.partes) console.log(`  ${p.id} (${ayudantes.find((a) => a.id === p.id).libreGb.toFixed(1)} GB libres): ${p.capas}`);
const puertos = Object.fromEntries(reparto.partes.map((p, i) => [p.id, PUERTO_RPC + 100 + i]));
const args = argumentos({ archivo, reparto, puertos, principalConGpu: process.platform === "darwin", puerto: Number(o.puerto), contexto: Number(o.contexto) });
if (o.ver) {
    console.log(`llama-server ${args.join(" ")}`);
    process.exit(0);
}

const hijos = [];
let cerrando = false;
function cerrar(codigo) {
    if (cerrando) return;
    cerrando = true;
    for (const h of hijos) h.kill("SIGTERM");
    process.exitCode = codigo;
}
for (const s of ["SIGINT", "SIGTERM"]) process.on(s, () => cerrar(0));

for (const { id } of reparto.partes) {
    // -tt: al cortarse la conexión, el nodo apaga también su ayudante.
    const h = spawn("ssh", [...SSH, "-tt", "-o", "ExitOnForwardFailure=yes", "-o", "ServerAliveInterval=15", "-L", `127.0.0.1:${puertos[id]}:127.0.0.1:${PUERTO_RPC}`, id, ENCENDER], { stdio: ["ignore", "pipe", "inherit"] });
    hijos.push(h);
    h.on("exit", () => {
        if (!cerrando) console.error(`repartir: se perdió ${id}; cierro para no servir respuestas a medias.`);
        cerrar(1);
    });
    // El túnel escucha antes de que el ayudante esté listo: se espera a que él mismo lo diga.
    const listo = await Promise.race([new Promise((si) => h.stdout.on("data", (d) => /endpoint/i.test(String(d)) && si(true))), espera(30_000).then(() => false)]);
    if (cerrando) break;
    if (!listo || !(await abierto(puertos[id]))) {
        console.error(`repartir: ${id} no encendió su ayudante. ¿Tiene puesto instalar-motores.sh?`);
        cerrar(1);
        break;
    }
}
if (!cerrando) {
    const servidor = spawn("llama-server", args, { stdio: "inherit" });
    hijos.push(servidor);
    servidor.on("error", () => { console.error("repartir: falta llama-server en este nodo (deploy/reparto-ia/instalar-motores.sh)."); cerrar(1); });
    servidor.on("exit", (c) => cerrar(c ?? 0));
}
