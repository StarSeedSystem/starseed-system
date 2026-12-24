// VPN1223F · La puerta web de las invitaciones. Solo escucha en 127.0.0.1; el TLS lo pone Caddy en `datos.<host>/vpn/*`.
// Es un proceso aparte de la puerta de datos a propósito: si este se cae, la otra ni se entera.

import { createServer } from "node:http";
import { Rechazo } from "./accesos.mjs";

const CUERPO_MAX = 4096;
const POR_MINUTO = 40;

function leer(req) {
  return new Promise((si, no) => {
    let n = 0;
    const t = [];
    req.on("data", (x) => { n += x.length; if (n <= CUERPO_MAX) t.push(x); });
    req.on("end", () => {
      if (n > CUERPO_MAX) return no(new Rechazo(413, "Demasiado largo."));
      try { const v = JSON.parse(Buffer.concat(t).toString("utf8") || "{}"); si(v && typeof v === "object" ? v : {}); } catch { no(new Rechazo(400, "No se entiende la petición.")); }
    });
    req.on("error", no);
  });
}

/** @param {{accesos, verificador, origenes: string[], nodo: () => {publica: string, punto: string, nombre: string}, usoDe?: (p: string) => unknown, ahora?: () => number}} o */
export function crearServidor(o) {
  const ahora = o.ahora ?? (() => Date.now());
  const origenes = new Set(o.origenes);
  let minuto = 0;
  let cuentas = new Map();
  const cabe = (c) => {
    const m = Math.floor(ahora() / 60_000);
    if (m !== minuto) { minuto = m; cuentas = new Map(); }
    cuentas.set(c, (cuentas.get(c) || 0) + 1);
    return cuentas.get(c) <= POR_MINUTO;
  };
  const { accesos } = o;
  const ordenes = {
    invitar: (q, c) => accesos.invitar(q.cuenta, c),
    pedir: (q, c) => accesos.pedir(q, c),
    aprobar: (q, c) => accesos.aprobar(q.cuenta, c.id),
    quitar: (q, c) => accesos.quitar(q.cuenta, c.id),
    activar: (q, c) => { const n = o.nodo(); return { ...accesos.activar(q.cuenta, c), servidor: n.publica, punto: n.punto, nombre: n.nombre }; },
  };

  async function atender(req) {
    const ruta = new URL(req.url, "http://x").pathname.replace(/^\/vpn\/?/, "");
    if (req.method === "GET" && ruta === "salud") return { ok: true };
    const m = /^Bearer\s+(\S+)$/i.exec(req.headers.authorization || "");
    if (!m) throw new Rechazo(401, "Inicia sesión en StarSeed OS.");
    const v = await o.verificador.verificar(m[1]);
    if (!v.ok) throw new Rechazo(v.codigo, v.codigo === 503 ? "El nodo no puede comprobar tu sesión ahora. Prueba en unos minutos." : "Tu sesión no vale. Vuelve a entrar.");
    if (!cabe(v.cuenta)) throw new Rechazo(429, "Demasiado seguido. Espera un minuto.");
    if (req.method === "GET" && ruta === "ver") return { nodo: o.nodo().nombre, ...accesos.ver(v.cuenta, o.usoDe) };
    if (req.method !== "POST" || !Object.hasOwn(ordenes, ruta)) throw new Rechazo(404, "Eso no existe.");
    return ordenes[ruta]({ cuenta: v.cuenta, correo: v.claims.email }, await leer(req));
  }

  return createServer(async (req, resp) => {
    const origen = req.headers.origin;
    const cab = { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff", vary: "Origin" };
    if (origen && origenes.has(origen)) Object.assign(cab, { "access-control-allow-origin": origen, "access-control-allow-headers": "authorization, content-type", "access-control-allow-methods": "GET, POST", "access-control-max-age": "600" });
    const decir = (codigo, x) => { resp.writeHead(codigo, cab); resp.end(codigo === 204 ? undefined : JSON.stringify(x)); };
    if (req.method === "OPTIONS") return decir(204);
    if (origen && !origenes.has(origen)) return decir(403, { error: "Origen no admitido." });
    try { decir(200, await atender(req)); } catch (e) {
      if (!(e instanceof Rechazo)) console.error("fallo", e?.code || e?.name); // sin cuentas, correos ni direcciones
      decir(e instanceof Rechazo ? e.codigo : 500, { error: e instanceof Rechazo ? e.message : "El nodo ha tenido un problema." });
    }
  });
}
