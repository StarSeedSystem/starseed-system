// `datos.<host>/vpn/*` → este servicio. Va delante de la ruta de la puerta de datos (que se queda con todo lo demás de ese
// nombre) y no la toca. Caddy la olvida al recargarse: se revisa cada minuto.

import { pedirAdmin } from "../../puerta-datos/src/caddy.mjs";

export const ID = "starseed-salida-vpn";

export const ruta = (host, puerto) => ({
  "@id": ID,
  match: [{ host: [host], path: ["/vpn/*"] }],
  handle: [{ handler: "reverse_proxy", upstreams: [{ dial: `127.0.0.1:${puerto}` }], headers: { request: { delete: ["Cookie"] } } }],
  terminal: true,
});

export async function asegurarRuta({ admin, host, puerto, pedir = pedirAdmin }) {
  if (!host) return "sin-host";
  const r = await pedir(`${admin}/config/apps/http/servers`);
  if (!r.ok) return `error ${r.status}`;
  const servidores = (await r.json()) || {};
  const nombre = Object.keys(servidores).find((k) => (servidores[k].listen || []).some((l) => /:443$/.test(l)));
  if (!nombre) return "sin-443";
  const rutas = servidores[nombre].routes || [];
  const mia = rutas.findIndex((x) => x["@id"] === ID);
  const otra = rutas.findIndex((x) => x["@id"] !== ID && x.match?.some((m) => m.host?.includes(host)));
  if (mia >= 0 && (otra < 0 || mia < otra) && JSON.stringify(rutas[mia].match) === JSON.stringify(ruta(host, puerto).match)) return "ya-estaba";
  if (mia >= 0) await pedir(`${admin}/id/${ID}`, { method: "DELETE" });
  const p = await pedir(`${admin}/config/apps/http/servers/${encodeURIComponent(nombre)}/routes/0`, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(ruta(host, puerto)) });
  return p.ok ? "puesta" : `error ${p.status}`;
}
