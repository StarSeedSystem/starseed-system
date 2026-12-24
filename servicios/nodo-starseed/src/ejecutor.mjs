// Habla con el ejecutor (administrador) por su socket local.
import { request } from "node:http";

export class ErrorEjecutor extends Error {}

export function crearClienteEjecutor(socketPath) {
  const pedir = (accion, datos = {}, plazo = 120_000) => new Promise((bien, mal) => {
    const cuerpo = Buffer.from(JSON.stringify(datos));
    const req = request({ socketPath, method: "POST", path: `/${accion}`, timeout: plazo, headers: { "content-type": "application/json", "content-length": cuerpo.length } }, (res) => {
      const t = [];
      res.on("data", (d) => t.push(d));
      res.on("end", () => {
        try {
          const r = JSON.parse(Buffer.concat(t).toString());
          return res.statusCode === 200 ? bien(r) : mal(new ErrorEjecutor(r.error));
        } catch {
          mal(new ErrorEjecutor("respuesta ilegible del ejecutor"));
        }
      });
    });
    req.on("timeout", () => req.destroy(new ErrorEjecutor("el ejecutor no respondió a tiempo")));
    req.on("error", (e) => mal(e instanceof ErrorEjecutor ? e : new ErrorEjecutor("el ejecutor no está disponible")));
    req.end(cuerpo);
  });
  return new Proxy({}, { get: (_, accion) => (datos, plazo) => pedir(accion, datos, plazo) });
}
