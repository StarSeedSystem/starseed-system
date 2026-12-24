// Almacén: archivos de cada cuenta, guardados con nombre al azar (el nombre de verdad solo está en la base del nodo).
// Leer y borrar funciona SIEMPRE, aunque se acaben las Semillas o se retire el permiso: lo tuyo no queda retenido.
import { createHash, randomBytes } from "node:crypto";
import { createReadStream, createWriteStream, mkdirSync, readdirSync } from "node:fs";
import { rename, rm } from "node:fs/promises";
import { Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { ErrorNodo } from "./error.mjs";

const TROZO = /^[a-f0-9]{32}$/;

export function rutaValida(r) {
  if (typeof r !== "string" || !r || Buffer.byteLength(r) > 1000 || /[\0\r\n]/.test(r)) return null;
  const p = r.split("/");
  return p.some((x) => !x || x === "." || x === "..") ? null : p.join("/");
}

export function crearArchivos({ dir, estado, ahora = () => Date.now() }) {
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const lugar = (trozo) => {
    if (!TROZO.test(trozo)) throw new Error("trozo no válido");
    return `${dir}/${trozo}`;
  };
  const usado = (cuenta) => estado.q("select coalesce(sum(bytes),0) n from archivos where cuenta = ?").get(cuenta).n;
  const enCamino = new Map(); // bytes de subidas a medias, para que dos a la vez no pasen de la cuota
  const ruta = (r) => rutaValida(r) ?? (() => { throw new ErrorNodo(400, "ruta no válida"); })();
  const uno = (cuenta, r) => estado.q("select * from archivos where cuenta = ? and ruta = ?").get(cuenta, ruta(r)) ?? (() => { throw new ErrorNodo(404, "no existe"); })();

  return {
    usado, uno,
    lista: (cuenta, prefijo = "") => estado.q("select ruta, bytes, tipo, huella, cifrado, enlace, modificado from archivos where cuenta = ? and substr(ruta, 1, ?) = ? order by ruta limit 10000").all(cuenta, prefijo.length, prefijo),
    abrir: (f, rango) => createReadStream(lugar(f.trozo), rango),
    deEnlace: (e) => estado.q("select * from archivos where enlace = ?").get(e) ?? null,

    async guardar(cuenta, destino, flujo, { cuotaBytes, tipo, cifrado, largo }) {
      const r = ruta(destino), trozo = randomBytes(16).toString("hex"), h = createHash("sha256");
      const antes = estado.q("select bytes, trozo from archivos where cuenta = ? and ruta = ?").get(cuenta, r);
      const cabe = () => cuotaBytes - usado(cuenta) + (antes?.bytes ?? 0) - (enCamino.get(cuenta) ?? 0);
      if (Number.isFinite(largo) && largo > cabe()) throw new ErrorNodo(413, "no cabe en tu almacén");
      let bytes = 0;
      try {
        await pipeline(flujo, new Transform({
          transform(d, _, sigue) {
            if (d.length > cabe()) return sigue(new ErrorNodo(413, "no cabe en tu almacén"));
            bytes += d.length;
            enCamino.set(cuenta, (enCamino.get(cuenta) ?? 0) + d.length);
            h.update(d);
            sigue(null, d);
          },
        }), createWriteStream(`${dir}/.sube-${trozo}`, { mode: 0o600, flush: true }));
        await rename(`${dir}/.sube-${trozo}`, lugar(trozo));
      } catch (e) {
        await rm(`${dir}/.sube-${trozo}`, { force: true });
        throw e.code === "ENOSPC" ? new ErrorNodo(507, "el nodo no tiene más sitio") : e;
      } finally {
        const q = (enCamino.get(cuenta) ?? 0) - bytes;
        if (q > 0) enCamino.set(cuenta, q); else enCamino.delete(cuenta);
      }
      const viejo = estado.q("select trozo from archivos where cuenta = ? and ruta = ?").get(cuenta, r);
      estado.q(`insert into archivos (cuenta, ruta, trozo, bytes, tipo, huella, cifrado, modificado) values (?,?,?,?,?,?,?,?)
        on conflict (cuenta, ruta) do update set trozo = excluded.trozo, bytes = excluded.bytes, tipo = excluded.tipo, huella = excluded.huella, cifrado = excluded.cifrado, modificado = excluded.modificado`)
        .run(cuenta, r, trozo, bytes, String(tipo || "application/octet-stream").slice(0, 120), h.digest("hex"), cifrado ? 1 : 0, ahora());
      if (viejo) await rm(lugar(viejo.trozo), { force: true });
      return { ruta: r, bytes };
    },
    async borrar(cuenta, r) {
      const f = uno(cuenta, r);
      estado.q("delete from archivos where cuenta = ? and ruta = ?").run(cuenta, f.ruta);
      await rm(lugar(f.trozo), { force: true });
    },
    mover(cuenta, de, a) {
      const f = uno(cuenta, de), destino = ruta(a);
      if (estado.q("select 1 from archivos where cuenta = ? and ruta = ?").get(cuenta, destino)) throw new ErrorNodo(409, "ya hay un archivo con ese nombre");
      estado.q("update archivos set ruta = ? where cuenta = ? and ruta = ?").run(destino, cuenta, f.ruta);
    },
    /** Compartir por enlace o dejar de hacerlo. Quien tenga el enlace puede verlo; nadie puede adivinarlo. */
    compartir(cuenta, r, si) {
      const f = uno(cuenta, r), enlace = si ? (f.enlace ?? randomBytes(18).toString("base64url")) : null;
      estado.q("update archivos set enlace = ? where cuenta = ? and ruta = ?").run(enlace, cuenta, f.ruta);
      return enlace;
    },
    async borrarTodo(cuenta) {
      for (const f of estado.q("select trozo from archivos where cuenta = ?").all(cuenta)) await rm(lugar(f.trozo), { force: true });
      estado.q("delete from archivos where cuenta = ?").run(cuenta);
    },
    /** Al arrancar: quita subidas a medias y trozos que ya no son de nadie. */
    async limpiar() {
      const mios = new Set(estado.q("select trozo from archivos").all().map((f) => f.trozo));
      for (const n of readdirSync(dir)) if (n.startsWith(".sube-") || (TROZO.test(n) && !mios.has(n))) await rm(`${dir}/${n}`, { force: true });
    },
  };
}
