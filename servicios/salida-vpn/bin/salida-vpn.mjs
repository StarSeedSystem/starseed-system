#!/usr/bin/env node
// Arranque. Variables en /etc/starseed/salida-vpn.env: SUPABASE_URL y VPN_DUENO (la cuenta que lleva el nodo).
import { readFileSync } from "node:fs";
import { ORIGENES_POR_DEFECTO } from "../../puerta-datos/src/config.mjs";
import { crearVerificador } from "../../puerta-datos/src/jwt.mjs";
import { crearAccesos } from "../src/accesos.mjs";
import { asegurarRuta } from "../src/ruta-caddy.mjs";
import { crearServidor } from "../src/servidor.mjs";

const e = process.env;
const leer = (f) => { try { return readFileSync(f, "utf8").trim(); } catch { return ""; } };
const dueno = String(e.VPN_DUENO || "").toLowerCase();
if (!/^[0-9a-f-]{36}$/.test(dueno) || !e.SUPABASE_URL) { console.error("faltan VPN_DUENO o SUPABASE_URL"); process.exit(2); }
const host = leer("/etc/starseed/host");
const puerto = Number(e.VPN_WEB_PUERTO) || 8793;
const accesos = crearAccesos({ dir: e.VPN_DIR || "/var/lib/starseed/salida-vpn", dueno });
accesos.guardar();

// Lo escribe el lado con permisos cada minuto: «clave-pública último-saludo subido bajado».
const usoDe = (publica) => {
  const l = leer("/run/starseed-vpn/uso.txt").split("\n").map((x) => x.split(" ")).find((x) => x[0] === publica);
  return l ? { visto: Number(l[1]) * 1000 || null, bytes: Number(l[2]) + Number(l[3]) } : null;
};
crearServidor({
  accesos, usoDe, origenes: ORIGENES_POR_DEFECTO,
  verificador: crearVerificador({ supabaseUrl: e.SUPABASE_URL }),
  nodo: () => ({ publica: leer("/run/starseed-vpn/publica"), punto: `${host}:${e.STARSEED_VPN_PUERTO || 51820}`, nombre: e.VPN_NOMBRE || "Nodo StarSeed" }),
}).listen(puerto, "127.0.0.1", () => console.log("escuchando"));

let antes = "";
const caddy = async () => {
  const r = await asegurarRuta({ admin: "http://localhost:2019", host: host && `datos.${host}`, puerto }).catch((x) => `error ${x.code || x.name}`);
  if (r !== antes) console.log("ruta", (antes = r));
};
void caddy();
setInterval(caddy, 60_000);
