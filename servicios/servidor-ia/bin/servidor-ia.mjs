#!/usr/bin/env node
/**
 * Arranca el servidor propio de IA (Hono sobre Node). Variables:
 *   STARSEED_SERVIDOR_IA_PUERTO   (4480)
 *   STARSEED_SERVIDOR_IA_HOST     (127.0.0.1; otra dirección exige token)
 *   STARSEED_SERVIDOR_IA_TOKEN    (Bearer que piden /v1/* y /motores; nunca se imprime)
 *   STARSEED_SERVIDOR_IA_ORIGENES (orígenes web permitidos, separados por comas; por defecto, el OS local en :9002)
 *   STARSEED_SERVIDOR_IA_PARES    (JSON con los nodos vecinos; por defecto ~/.starseed/servidor-ia-pares.json)
 *   STARSEED_SERVIDOR_IA_VECINOS  (0 para no buscar solo tus otros nodos por SSH; por defecto los busca)
 *
 * El archivo de pares es una lista de `{ id, nombre, base, tokenVar?, publico? }`. El token de un
 * vecino nunca va en el archivo: `tokenVar` dice qué variable de entorno lo tiene. Además entran solos
 * los nodos `starseed-*` de ~/.ssh/config que tengan su servidor-ia (src/vecinos.mjs).
 * Los .gguf de ~/.starseed/motores-ia/modelos se sirven solos (src/motor-propio.mjs).
 * ~/.starseed/servidor-ia-publico.json con `"activo": true` abre la puerta pública (src/publica.mjs).
 * ~/.starseed/servidor-ia-preferencias.json con `"liberados": false` deja de preferir las versiones liberadas.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

import { serve } from "@hono/node-server";

import { crearApp } from "../src/app.mjs";
import { cuidarMotor } from "../src/motor-propio.mjs";
import { crearAppPublica, leerOferta, PUERTO_PUBLICO } from "../src/publica.mjs";
import { buscarVecinos, nodosDeSsh, PUERTOS_SERVIDOR } from "../src/vecinos.mjs";

const puerto = Number(process.env.STARSEED_SERVIDOR_IA_PUERTO || 4480);
const host = process.env.STARSEED_SERVIDOR_IA_HOST || "127.0.0.1";
const token = process.env.STARSEED_SERVIDOR_IA_TOKEN || "";
const origenes = (process.env.STARSEED_SERVIDOR_IA_ORIGENES || "http://localhost:9002,http://127.0.0.1:9002").split(",").map((s) => s.trim()).filter(Boolean);
const local = host === "127.0.0.1" || host === "::1" || host === "localhost";

if (!local && !token) {
    console.error("servidor-ia: para escuchar fuera de esta máquina hace falta STARSEED_SERVIDOR_IA_TOKEN.");
    process.exit(2);
}
function leerPares() {
    try {
        const lista = JSON.parse(readFileSync(process.env.STARSEED_SERVIDOR_IA_PARES || join(homedir(), ".starseed", "servidor-ia-pares.json"), "utf8"));
        return (Array.isArray(lista) ? lista : []).map(({ tokenVar, ...p }) => ({ ...p, token: tokenVar ? process.env[tokenVar] || "" : "" }));
    } catch (e) {
        if (e.code !== "ENOENT") console.error("servidor-ia: el archivo de pares no se pudo leer; sigo solo con los motores de aquí.");
        return [];
    }
}
const enStarseed = (nombre) => join(homedir(), ".starseed", nombre);
function leerJson(ruta) {
    try {
        return JSON.parse(readFileSync(ruta, "utf8"));
    } catch {
        return null;
    }
}
function nodosPropios() {
    if (process.env.STARSEED_SERVIDOR_IA_VECINOS === "0") return [];
    try {
        return nodosDeSsh(readFileSync(join(homedir(), ".ssh", "config"), "utf8"));
    } catch {
        return [];
    }
}

const declarados = leerPares();
const motor = cuidarMotor(homedir());
const vecinos = buscarVecinos(nodosPropios());
/** Versiones liberadas primero en lo privado, salvo que el dueño del nodo lo apague en la pantalla. */
let liberados = true;
const releerPreferencias = () => (liberados = leerJson(enStarseed("servidor-ia-preferencias.json"))?.liberados !== false);
releerPreferencias();
setInterval(releerPreferencias, 3_000).unref();
const app = crearApp({ token, origenes, pares: () => [...declarados, ...vecinos.pares()], prefiereLiberados: () => liberados });
function escuchar([p, ...otros]) {
    const servidor = serve({ fetch: app.fetch, port: p, hostname: host }, (i) => {
        console.log(`servidor-ia escuchando en http://${host}:${i.port} (${token ? "con token" : "solo esta máquina"})`);
    });
    servidor.on("error", (e) => {
        if (e.code === "EADDRINUSE" && otros.length) {
            console.log(`servidor-ia: el puerto ${p} es de otro programa; pruebo ${otros[0]}`);
            return escuchar(otros);
        }
        console.error(`servidor-ia: ${e.message}`);
        motor.parar();
        vecinos.parar();
        process.exit(1);
    });
}
escuchar(process.env.STARSEED_SERVIDOR_IA_PUERTO ? [puerto] : PUERTOS_SERVIDOR);

/** Abre y cierra la puerta pública según su archivo, sin reiniciar: lo cambia la pantalla de Genesis. */
const rutaUso = enStarseed("servidor-ia-publico-uso.json");
const uso = { dia: "", hechas: 0, ...leerJson(rutaUso) };
let publica = null;
let ofertaPuesta = "";
function revisarOferta() {
    const oferta = leerOferta(leerJson(enStarseed("servidor-ia-publico.json")));
    const clave = JSON.stringify(oferta);
    if (clave === ofertaPuesta) return;
    ofertaPuesta = clave;
    publica?.close();
    publica = null;
    if (!oferta.activo) return;
    const alUsar = (u) => {
        try {
            writeFileSync(rutaUso, JSON.stringify(u));
        } catch {
            /* sin disco: el tope sigue contando en memoria */
        }
    };
    publica = serve({ fetch: crearAppPublica({ interna: app, token, oferta, uso, alUsar }).fetch, port: PUERTO_PUBLICO, hostname: "127.0.0.1" }, () => {
        console.log(`servidor-ia: puerta pública en 127.0.0.1:${PUERTO_PUBLICO} (${oferta.solicitudesDia} solicitudes al día)`);
    });
    publica.on("error", (e) => {
        console.error(`servidor-ia: sin puerta pública: ${e.message}`);
        ofertaPuesta = ""; // se reintenta en la próxima revisión
    });
}
revisarOferta();
setInterval(revisarOferta, 3_000).unref();

for (const s of ["SIGINT", "SIGTERM"]) {
    process.on(s, () => {
        motor.parar();
        vecinos.parar();
        process.exit(0);
    });
}
