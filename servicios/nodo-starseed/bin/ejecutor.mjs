#!/usr/bin/env node
// Arranca el ejecutor (systemd: starseed-nodo-ejecutor, como root). Los topes salen de su propio entorno, no de la petición.
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { servirEjecutor, crearEjecutor } from "../ejecutor/ejecutor.mjs";

const env = process.env;
const grupo = Number(readFileSync("/etc/group", "utf8").split("\n").find((l) => l.startsWith("starseed-nodo:"))?.split(":")[2]);
if (!Number.isInteger(grupo)) throw new Error("falta el grupo starseed-nodo");
const montaje = env.NODO_MONTAJE || "/var/lib/starseed/nodo-starseed/disco";
if (!existsSync(`${montaje}/.disco-starseed`)) throw new Error("el disco del nodo no está montado");
const op = {
  socket: env.NODO_EJECUTOR || "/run/starseed-nodo/ejecutor.sock", grupo, montaje, dirVolumenes: `${montaje}/volumenes`,
  slice: "starseed-nodos.slice", runtime: env.NODO_RUNTIME || "",
  maxVcpu: Number(env.NODO_VCPU || 1), maxRamMb: Number(env.NODO_RAM_MB || 1536), maxDiscoMb: Number(env.NODO_DISCO_MB || 5120),
};
mkdirSync(op.dirVolumenes, { recursive: true, mode: 0o711 });
const { red } = crearEjecutor(op);
await red();
const servidor = servirEjecutor(op);
// Docker o un reinicio del cortafuegos pueden quitar las reglas: se comprueban solas.
setInterval(() => red().catch((e) => process.stderr.write(`red: ${e.message}\n`)), 60_000).unref();
for (const s of ["SIGTERM", "SIGINT"]) process.on(s, () => servidor.close(() => process.exit(0)));
