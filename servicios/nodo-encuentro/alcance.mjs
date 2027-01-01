// ¿Puede este aparato hacer de puente para los que están en otras redes? (PUE0101A)
// Contrato: architecture/puentes-entre-neuronas-0101.md §3. Solo mira: no abre puertos ni cambia el router.
// Uso: node alcance.mjs            → una línea JSON, sin direcciones IP completas.
import { randomBytes } from "node:crypto";
import { createSocket } from "node:dgram";
import { lookup } from "node:dns/promises";
import { realpathSync } from "node:fs";
import { networkInterfaces } from "node:os";
import { fileURLToPath } from "node:url";

const STUN = [["stun.l.google.com", 19302], ["stun.cloudflare.com", 3478]];
const GALLETA = 0x2112a442;
const RE_V4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/;

/** «publica», «operador» (CGNAT, 100.64/10), «privada» o null si no es una IPv4. */
export function claseIp(ip) {
  const m = RE_V4.exec(ip ?? "");
  if (!m) return null;
  const [a, b] = [Number(m[1]), Number(m[2])];
  if (m.slice(1).some((n) => Number(n) > 255)) return null;
  if (a === 100 && b >= 64 && b <= 127) return "operador";
  if (a === 10 || a === 127 || a === 0 || a >= 224 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 169 && b === 254)) return "privada";
  return "publica";
}

/** La dirección XOR de una respuesta STUN (RFC 8489), o null si no es para `id`. */
export function leerStun(datos, id) {
  if (datos.length < 20 || datos.readUInt16BE(0) !== 0x0101 || datos.readUInt32BE(4) !== GALLETA || !datos.subarray(8, 20).equals(id)) return null;
  for (let i = 20; i + 4 <= datos.length; ) {
    const tipo = datos.readUInt16BE(i), largo = datos.readUInt16BE(i + 2);
    if (tipo === 0x0020 && largo >= 8 && i + 12 <= datos.length && datos[i + 5] === 1) {
      const ip = (datos.readUInt32BE(i + 8) ^ GALLETA) >>> 0;
      return { ip: [24, 16, 8, 0].map((n) => (ip >>> n) & 255).join("."), puerto: datos.readUInt16BE(i + 6) ^ (GALLETA >>> 16) };
    }
    i += 4 + largo + ((4 - (largo % 4)) % 4);
  }
  return null;
}

/** Pregunta a cada servidor desde el MISMO puerto: si los dos ven el mismo, la conexión directa suele poder abrirse. */
export async function vistasStun(servidores = STUN, ms = 2500) {
  const s = createSocket("udp4");
  await new Promise((listo, mal) => s.once("error", mal).bind(0, listo));
  const pendientes = new Map();
  s.on("error", () => {});
  s.on("message", (d) => { for (const [id, fin] of pendientes) { const v = leerStun(d, Buffer.from(id, "hex")); if (v) fin(v); } });
  const pedir = async ([host, puerto]) => {
    const destino = await lookup(host, 4).catch(() => null);
    if (!destino) return null;
    const id = randomBytes(12), trama = Buffer.alloc(20);
    trama.writeUInt16BE(1, 0); trama.writeUInt32BE(GALLETA, 4); id.copy(trama, 8);
    return new Promise((listo) => {
      const clave = id.toString("hex");
      const mandar = () => s.send(trama, puerto, destino.address, () => {});
      const repetir = setInterval(mandar, 600);
      const fin = (v) => { clearInterval(repetir); clearTimeout(tope); pendientes.delete(clave); listo(v); };
      const tope = setTimeout(() => fin(null), ms);
      pendientes.set(clave, fin); mandar();
    });
  };
  const vistas = await Promise.all(servidores.map(pedir));
  s.close();
  return vistas;
}

const etiqueta = (xml, n) => new RegExp(`<${n}>\\s*([^<]{1,300}?)\\s*</${n}>`, "i").exec(xml)?.[1] ?? null;

/** Del XML del router: servicio y dirección de control, solo si siguen en ese mismo router. */
export function controlDelRouter(xml, base) {
  for (const [, bloque] of xml.matchAll(/<service>([\s\S]*?)<\/service>/gi)) {
    const tipo = etiqueta(bloque, "serviceType"), ruta = etiqueta(bloque, "controlURL");
    if (!ruta || !/^urn:schemas-upnp-org:service:WAN(IP|PPP)Connection:\d$/.test(tipo ?? "")) continue;
    try {
      const url = new URL(ruta, base);
      if (url.protocol === "http:" && url.hostname === new URL(base).hostname) return { tipo, url: url.href };
    } catch { /* dirección rota: se ignora */ }
  }
  return null;
}

/** Pregunta al router (UPnP) su dirección de fuera. Solo lectura. null = no contesta a UPnP. */
export async function preguntarRouter(ms = 3000) {
  const s = createSocket("udp4");
  s.on("error", () => {});
  const sitio = await new Promise((listo) => {
    const tope = setTimeout(() => listo(null), ms);
    s.on("message", (d, de) => {
      const url = /^location:\s*(http:\/\/\S{1,200})\s*$/im.exec(d.toString("latin1"))?.[1];
      try { if (url && claseIp(de.address) === "privada" && new URL(url).hostname === de.address) { clearTimeout(tope); listo(url); } } catch { /* otra respuesta */ }
    });
    for (const st of ["InternetGatewayDevice:1", "InternetGatewayDevice:2"]) {
      s.send(`M-SEARCH * HTTP/1.1\r\nHOST: 239.255.255.250:1900\r\nMAN: "ssdp:discover"\r\nMX: 2\r\nST: urn:schemas-upnp-org:device:${st}\r\n\r\n`, 1900, "239.255.255.250", () => {});
    }
  });
  s.close();
  if (!sitio) return null;
  try {
    const o = () => ({ redirect: "error", signal: AbortSignal.timeout(ms) });
    const c = controlDelRouter((await (await fetch(sitio, o())).text()).slice(0, 200_000), sitio);
    if (!c) return { ip: null };
    const r = await fetch(c.url, {
      ...o(), method: "POST",
      headers: { "Content-Type": 'text/xml; charset="utf-8"', SOAPAction: `"${c.tipo}#GetExternalIPAddress"` },
      body: `<?xml version="1.0"?><s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/" s:encodingStyle="http://schemas.xmlsoap.org/soap/encoding/"><s:Body><u:GetExternalIPAddress xmlns:u="${c.tipo}"/></s:Body></s:Envelope>`,
    });
    return { ip: etiqueta((await r.text()).slice(0, 20_000), "NewExternalIPAddress") };
  } catch {
    return { ip: null };
  }
}

/** Junta lo medido. «puente» nunca es un sí: que se llegue desde fuera solo lo prueba otra red. */
export function veredicto({ vistas, router, propias }) {
  const buenas = vistas.filter(Boolean);
  const fuera = buenas[0]?.ip ?? null;
  const directa = buenas.length < 2 ? "sin-medir" : buenas.every((v) => v.ip === fuera && v.puerto === buenas[0].puerto) ? "facil" : "dificil";
  const r = { internet: buenas.length > 0, directa, router: router === null ? "no-contesta" : claseIp(router.ip) ?? "no-lo-dice" };
  if (!fuera) return { ...r, puente: "no", motivo: "No hay salida a internet para medirlo." };
  if (propias.includes(fuera)) return { ...r, puente: "probable", motivo: "El aparato tiene dirección pública propia." };
  if (router?.ip && router.ip === fuera) return { ...r, puente: "abriendo-puerto", motivo: "El router tiene dirección pública: haría falta abrirle un puerto." };
  if (r.router === "operador" || r.router === "privada" || (router?.ip && router.ip !== fuera)) return { ...r, puente: "no", motivo: "Hay otra red del operador por encima del router: desde fuera no se puede entrar." };
  return { ...r, puente: "por-comprobar", motivo: "El router no dice su dirección: hay que probarlo desde otra red." };
}

export async function medirAlcance() {
  const propias = Object.values(networkInterfaces()).flat().filter((i) => i && i.family === "IPv4").map((i) => i.address);
  const [vistas, router] = await Promise.all([vistasStun(), preguntarRouter()]);
  return veredicto({ vistas, router, propias });
}

const real = (ruta) => (ruta ? realpathSync(ruta) : "");
if (real(process.argv[1]) === real(fileURLToPath(import.meta.url))) console.log(JSON.stringify(await medirAlcance()));
