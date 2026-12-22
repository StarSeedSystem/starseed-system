import { createHmac, timingSafeEqual } from "node:crypto";

const PREFIJO_FIRMA = "nen1|";
const BASE64URL_CHARS = /^[A-Za-z0-9_-]+$/;

function base64url(input) {
  return Buffer.from(input).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function base64urlDecode(input) {
  const base64 = input.replace(/-/g, "+").replace(/_/g, "/");
  const pad = base64.length % 4;
  return Buffer.from(base64 + (pad === 2 ? "==" : pad === 3 ? "=" : ""), "base64");
}

function firmar(clave, datos) {
  return base64url(createHmac("sha256", clave).update(datos).digest());
}

function verificarFirmaConstante(clave, datos, firmaEsperada) {
  const firmaCalculada = firmar(clave, datos);
  if (firmaCalculada.length !== firmaEsperada.length) return false;
  return timingSafeEqual(Buffer.from(firmaCalculada), Buffer.from(firmaEsperada));
}

export function crearPase({ clave, sala, segundos, ahora, tope }) {
  const expiracionSegundos = Math.floor(ahora / 1000) + Math.min(segundos, tope);
  const datos = `${PREFIJO_FIRMA}${sala}|${expiracionSegundos}`;
  const firma = firmar(clave, datos);
  return `${expiracionSegundos}.${firma}`;
}

export function verificarPase({ clave, sala, pase, ahora }) {
  if (typeof pase !== "string" || !pase.includes(".")) {
    return { ok: false, motivo: "formato inválido" };
  }
  const [caducaStr, firma] = pase.split(".", 2);
  if (!caducaStr || !firma || !BASE64URL_CHARS.test(caducaStr) || !BASE64URL_CHARS.test(firma)) {
    return { ok: false, motivo: "formato inválido" };
  }
  const caduca = Number(caducaStr);
  if (!Number.isInteger(caduca) || caduca <= 0) {
    return { ok: false, motivo: "formato inválido" };
  }
  const ahoraSegundos = Math.floor(ahora / 1000);
  if (caduca < ahoraSegundos) {
    return { ok: false, motivo: "caducado" };
  }
  const datos = `${PREFIJO_FIRMA}${sala}|${caduca}`;
  if (!verificarFirmaConstante(clave, datos, firma)) {
    return { ok: false, motivo: "firma inválida" };
  }
  return { ok: true };
}

export function credencialTurn({ secreto, urls, ahora, segundos, aleatorio }) {
  const caduca = Math.floor(ahora / 1000) + Math.min(segundos, 3600);
  const usuario = `${caduca}:${aleatorio}`;
  const credencial = createHmac("sha1", secreto).update(usuario).digest("base64");
  const iceServers = urls.map((url) => ({
    urls: url,
    username: usuario,
    credential: credencial,
  }));
  return { iceServers, caduca };
}