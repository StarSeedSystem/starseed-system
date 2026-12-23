/**
 * Nombres para quien aún no ha aceptado (INT1222-U) · contrato: architecture/internet-gratuito-malla-1222.md §4.
 *
 * Un sistema sabe que hay ventana porque pide su página de prueba y recibe otra. Antes necesita que alguien le diga la
 * dirección de esa página: si el nodo no tiene internet en ese momento, nadie contesta y el sistema dice «sin internet» sin
 * abrir nada. Aquí se pregunta fuera y, si no hay respuesta a tiempo, se da una dirección que no es de nadie: lo que se le
 * pida acaba en la ventana (`nodo-linux.sh`, cadena prerouting).
 */
import { createSocket } from "node:dgram";

/** De la red reservada para ejemplos (RFC 5737). No vale una privada: Android la toma por «sin internet» y no abre. */
export const DE_NADIE = "192.0.2.1";

/** Dónde acaba la única pregunta del mensaje y de qué tipo es. `null` si no es una pregunta normal. */
export function leerPregunta(m) {
  if (m.length < 17 || (m[2] & 0xf8) !== 0 || m.readUInt16BE(4) !== 1) return null;
  let i = 12;
  while (i < m.length && m[i] !== 0) {
    if (m[i] > 63) return null;
    i += m[i] + 1;
  }
  return i + 5 <= m.length ? { tipo: m.readUInt16BE(i + 1), fin: i + 5 } : null;
}

/** La dirección de nadie si piden una IPv4; a lo demás, que no hay. Sin memoria: al volver internet se pregunta otra vez. */
export function respuestaPropia(m, ip = DE_NADIE) {
  const p = leerPregunta(m);
  if (!p) return null;
  const cabeza = Buffer.from(m.subarray(0, p.fin));
  cabeza.writeUInt16BE(0x8080 | (m.readUInt16BE(2) & 0x0100), 2); // respuesta, con recursión, conservando lo que pidió
  cabeza.writeUInt16BE(p.tipo === 1 ? 1 : 0, 6);
  cabeza.writeUInt32BE(0, 8);
  if (p.tipo !== 1) return cabeza;
  return Buffer.concat([cabeza, Buffer.from([0xc0, 12, 0, 1, 0, 1, 0, 0, 0, 0, 0, 4, ...ip.split(".").map(Number)])]);
}

/** ¿Trae algo que sirva? «Fallo del servidor» y «rechazada» son que quien contesta no alcanza internet. */
const sirve = (m) => m.length >= 12 && ![2, 5].includes(m[3] & 15);

/** @param {{ direccion: string, puerto: number, dnsmasq?: number, esperaMs?: number, sinInternet: () => boolean, log?: (...a: unknown[]) => void }} o */
export function crearNombres({ direccion, puerto, dnsmasq = 53, esperaMs = 1500, sinInternet, log = () => undefined }) {
  const s = createSocket("udp4");
  let abiertas = 0;
  s.on("error", (e) => log("nombres:", e.message));
  s.on("message", (m, de) => {
    const contestar = (r) => r && s.send(r, de.port, de.address, () => undefined);
    if (!leerPregunta(m)) return;
    if (sinInternet() || abiertas >= 200) return contestar(respuestaPropia(m));
    abiertas++;
    const fuera = createSocket("udp4");
    let hecho = false;
    const fin = (r) => {
      if (hecho) return;
      hecho = true;
      abiertas--;
      clearTimeout(reloj);
      fuera.close();
      contestar(r);
    };
    const reloj = setTimeout(() => fin(respuestaPropia(m)), esperaMs);
    fuera.on("error", () => fin(respuestaPropia(m)));
    fuera.on("message", (r) => r.readUInt16BE(0) === m.readUInt16BE(0) && fin(sirve(r) ? r : respuestaPropia(m)));
    fuera.send(m, dnsmasq, direccion, () => undefined);
  });
  s.bind(puerto, direccion);
  return s;
}
