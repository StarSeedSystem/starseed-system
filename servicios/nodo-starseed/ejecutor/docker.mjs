// Cliente mínimo de la API de Docker por su socket. Solo lo que el ejecutor necesita, sin pasar por ninguna shell.
import { request } from "node:http";

const API = "/v1.44";
export class ErrorDocker extends Error {
  constructor(estado, mensaje) {
    super(mensaje);
    this.estado = estado;
  }
}

export function crearDocker(socketPath = "/var/run/docker.sock") {
  function pedir(metodo, ruta, { json, cuerpo, tipo, plazo = 60_000 } = {}) {
    return new Promise((bien, mal) => {
      const datos = json === undefined ? cuerpo : Buffer.from(JSON.stringify(json));
      const req = request({
        socketPath, method: metodo, path: API + ruta, timeout: plazo,
        headers: { host: "docker", ...(datos ? { "content-type": tipo || "application/json", "content-length": datos.length } : {}) },
      }, (res) => {
        if (res.statusCode < 400) return bien(res);
        const t = [];
        res.on("data", (d) => t.push(d));
        res.on("end", () => {
          const texto = Buffer.concat(t).toString();
          let m = texto;
          try { m = JSON.parse(texto).message; } catch { /* no era JSON */ }
          mal(new ErrorDocker(res.statusCode, String(m).slice(0, 300)));
        });
      });
      req.on("timeout", () => req.destroy(new Error("Docker no respondió a tiempo")));
      req.on("error", mal);
      req.end(datos);
    });
  }
  /** Lee la respuesta entera, con tope: lo que pase de `max` se corta y se dice. */
  async function leer(res, max = 1_048_576) {
    const t = [];
    let n = 0, cortado = false;
    for await (const d of res) {
      if (n + d.length > max) {
        t.push(d.subarray(0, max - n));
        cortado = true;
        break;
      }
      t.push(d);
      n += d.length;
    }
    return { datos: Buffer.concat(t), cortado };
  }
  return {
    pedir,
    leer,
    async json(metodo, ruta, op) {
      const { datos } = await leer(await pedir(metodo, ruta, op), 8_388_608);
      return datos.length ? JSON.parse(datos.toString()) : null;
    },
  };
}

/** Docker mezcla salida y errores en marcos de 8 bytes de cabecera: [canal,0,0,0,largo(4)]. */
export function separar(datos) {
  const salida = [];
  let i = 0;
  while (i + 8 <= datos.length) {
    const largo = datos.readUInt32BE(i + 4);
    salida.push(datos.subarray(i + 8, Math.min(datos.length, i + 8 + largo)));
    i += 8 + largo;
  }
  return Buffer.concat(salida).toString("utf8");
}
