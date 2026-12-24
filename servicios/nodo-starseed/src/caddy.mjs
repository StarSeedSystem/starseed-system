// HTTPS del nodo sin tocar el Caddyfile de la máquina: un sitio propio por la API de administración de Caddy, con el
// nombre del nodo y uno más por cada web publicada (así cada web tiene su propio origen y no ve los datos de otra).
import { pedirAdmin } from "../../puerta-datos/src/caddy.mjs";

const ID = "starseed-nodo";

export function ruta(nombres, puerto) {
  return {
    "@id": ID, match: [{ host: nombres }], terminal: true,
    handle: [{ handler: "reverse_proxy", upstreams: [{ dial: `127.0.0.1:${puerto}` }], flush_interval: -1 }],
  };
}

export async function asegurarCaddy({ admin, nombres, puerto, pedir = pedirAdmin }) {
  if (!nombres[0]) return false;
  const quiero = ruta(nombres, puerto);
  const enviar = (url, method) => pedir(url, { method, headers: { "content-type": "application/json" }, body: JSON.stringify(quiero) });
  const r = await pedir(`${admin}/id/${ID}`);
  if (r.ok) {
    const hay = await r.json().catch(() => null);
    const igual = JSON.stringify(hay?.match?.[0]?.host) === JSON.stringify(nombres) && hay?.handle?.[0]?.upstreams?.[0]?.dial === `127.0.0.1:${puerto}`;
    return igual || (await enviar(`${admin}/id/${ID}`, "PATCH")).ok;
  }
  const s = await pedir(`${admin}/config/apps/http/servers`);
  const servidores = s.ok ? await s.json() : {};
  const nombre = Object.keys(servidores ?? {}).find((k) => (servidores[k]?.listen ?? []).some((l) => /:443$/.test(String(l))));
  return Boolean(nombre) && (await enviar(`${admin}/config/apps/http/servers/${encodeURIComponent(nombre)}/routes`, "POST")).ok;
}
