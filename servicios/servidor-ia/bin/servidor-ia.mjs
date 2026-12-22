#!/usr/bin/env node
/**
 * Arranca el servidor propio de IA (Hono sobre Node). Variables:
 *   STARSEED_SERVIDOR_IA_PUERTO   (4480)
 *   STARSEED_SERVIDOR_IA_HOST     (127.0.0.1; otra dirección exige token)
 *   STARSEED_SERVIDOR_IA_TOKEN    (Bearer que piden /v1/* y /motores; nunca se imprime)
 *   STARSEED_SERVIDOR_IA_ORIGENES (orígenes web permitidos, separados por comas; por defecto, el OS local en :9002)
 *   STARSEED_SERVIDOR_IA_PARES    (JSON con los nodos vecinos; por defecto ~/.starseed/servidor-ia-pares.json)
 *
 * El archivo de pares es una lista de `{ id, nombre, base, tokenVar?, publico? }`. El token de un
 * vecino nunca va en el archivo: `tokenVar` dice qué variable de entorno lo tiene.
 */
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

import { serve } from "@hono/node-server";

import { crearApp } from "../src/app.mjs";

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
serve({ fetch: crearApp({ token, origenes, pares: leerPares() }).fetch, port: puerto, hostname: host }, (i) => {
    console.log(`servidor-ia escuchando en http://${host}:${i.port} (${token ? "con token" : "solo esta máquina"})`);
});
