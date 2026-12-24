// API del nodo. Escucha solo en 127.0.0.1; el HTTPS lo pone Caddy. Toda persona entra con su sesión de StarSeed, que se
// comprueba aquí mismo con las claves públicas del proyecto. Nunca se registra qué hace cada quien: solo errores.
import { createServer, request } from "node:http";
import { ErrorCartera } from "./cartera.mjs";
import { VERSION } from "./config.mjs";
import { ErrorEjecutor } from "./ejecutor.mjs";
import { ErrorNodo } from "./error.mjs";

const MAX_JSON = 262_144;
const MAX_ARCHIVO = 67_108_864;
const PUBLICO = { "access-control-allow-origin": "*", "x-content-type-options": "nosniff", "referrer-policy": "no-referrer" };

async function cuerpo(req, max) {
  const t = [];
  let n = 0;
  for await (const d of req) {
    n += d.length;
    if (n > max) throw new ErrorNodo(413, "demasiado grande");
    t.push(d);
  }
  return Buffer.concat(t);
}
async function json(req) {
  const c = await cuerpo(req, MAX_JSON);
  if (!c.length) return {};
  try {
    const v = JSON.parse(c.toString());
    if (v && typeof v === "object" && !Array.isArray(v)) return v;
  } catch { /* abajo */ }
  throw new ErrorNodo(400, "petición ilegible");
}

/** PURA. `bytes=a-b` → {start, end}, null si no hay rango, false si no se puede servir. */
export function rangoDe(cabecera, bytes) {
  const m = /^bytes=(\d*)-(\d*)$/.exec(cabecera ?? "");
  if (!m || (!m[1] && !m[2])) return null;
  const start = m[1] ? Number(m[1]) : Math.max(0, bytes - Number(m[2]));
  const end = m[1] && m[2] ? Math.min(Number(m[2]), bytes - 1) : bytes - 1;
  return start > end || start >= bytes ? false : { start, end };
}

export function crearServidor({ config, estado, recursos, archivos, ia, ejecutor, verificador, tarifa, ahora = () => Date.now() }) {
  const dominio = config.host.replace(/^nodo\./, "");
  const cors = (req) => {
    const o = req.headers.origin;
    return o && config.origenes.includes(o) ? { "access-control-allow-origin": o, vary: "Origin", "access-control-expose-headers": "content-range, x-huella, x-cifrado" } : { vary: "Origin" };
  };
  const enviar = (req, res, codigo, datos) => {
    res.writeHead(codigo, { ...cors(req), "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff" });
    res.end(JSON.stringify(datos));
  };

  // Freno por cuenta: 20 de golpe y 5 por segundo.
  const cubos = new Map();
  function frenar(cuenta) {
    const c = cubos.get(cuenta) ?? { n: 20, t: ahora() };
    c.n = Math.min(20, c.n + ((ahora() - c.t) / 1000) * 5) - 1;
    c.t = ahora();
    if (cubos.size > 5000) cubos.clear();
    cubos.set(cuenta, c);
    if (c.n < 0) throw new ErrorNodo(429, "demasiadas peticiones seguidas; espera un momento");
  }
  async function quien(req) {
    const m = /^Bearer (.+)$/.exec(req.headers.authorization ?? "");
    if (!m) throw new ErrorNodo(401, "inicia sesión en StarSeed");
    const v = await verificador.verificar(m[1]);
    if (!v.ok) throw new ErrorNodo(v.codigo, v.codigo === 503 ? "no se pudo comprobar tu sesión; prueba en un momento" : "tu sesión no vale o caducó");
    frenar(v.cuenta);
    return v.cuenta;
  }

  const ficha = async () => ({
    id: config.id, nombre: config.nombre, pais: config.pais, version: VERSION, oferta: config.oferta, libre: await recursos.libre(), tarifa: tarifa(), ia: ia.modelos,
    dondeWeb: dominio || null,
  });
  const almacenDe = (cuenta) => estado.recursosDe(cuenta).find((r) => r.tipo === "almacen");

  function servirArchivo(req, res, f, cabeceras) {
    const r = rangoDe(req.headers.range, f.bytes);
    if (r === false) {
      res.writeHead(416, { ...cabeceras, "content-range": `bytes */${f.bytes}` });
      return res.end();
    }
    res.writeHead(r ? 206 : 200, {
      ...cabeceras, "content-type": f.tipo, "content-length": r ? r.end - r.start + 1 : f.bytes, "accept-ranges": "bytes", etag: `"${f.huella}"`,
      "x-huella": f.huella, "x-cifrado": String(f.cifrado), "content-disposition": `inline; filename*=UTF-8''${encodeURIComponent(f.ruta.split("/").pop())}`,
      // Un archivo nunca se ejecuta con el origen del nodo, aunque sea una página.
      "content-security-policy": "sandbox; default-src 'none'; img-src 'self'; media-src 'self'; style-src 'unsafe-inline'",
      ...(r ? { "content-range": `bytes ${r.start}-${r.end}/${f.bytes}` } : {}),
    });
    if (req.method === "HEAD" || !f.bytes) return res.end();
    const flujo = archivos.abrir(f, r ?? undefined);
    let salieron = 0;
    flujo.on("data", (d) => { salieron += d.length; });
    flujo.on("error", () => res.destroy());
    res.on("close", () => {
      flujo.destroy();
      const a = almacenDe(f.cuenta);
      if (a) recursos.medidor.sumar(a.id, (salieron / 1e9) * tarifa().salidaGb);
    });
    flujo.pipe(res);
  }

  async function api(req, res, url) {
    const p = url.pathname.split("/").slice(2).map((x) => {
      try { return decodeURIComponent(x); } catch { throw new ErrorNodo(400, "dirección no válida"); }
    });
    const m = req.method;
    if (p[0] === "nodo" && m === "GET") return enviar(req, res, 200, await ficha());
    const cuenta = await quien(req);
    const usar = () => recursos.exigirPermiso(cuenta);
    const ver = (r, codigo = 200) => enviar(req, res, codigo, recursos.vista(r));

    if (p[0] === "mio" && m === "GET") {
      return enviar(req, res, 200, {
        recursos: estado.recursosDe(cuenta).map(recursos.vista), usadoBytes: archivos.usado(cuenta),
        eventos: estado.q("select t, que from eventos where cuenta = ? order by n desc limit 50").all(cuenta),
      });
    }
    if (p[0] === "ia" && m === "POST") {
      await usar();
      const b = await json(req);
      return enviar(req, res, 200, await ia.preguntar(cuenta, { modelo: b.modelo, mensajes: b.mensajes, maximo: b.maximo }));
    }
    if (p[0] === "recursos") {
      const [, id, accion] = p;
      if (!id && m === "POST") {
        await usar();
        const b = await json(req);
        return ver(await recursos.crear(cuenta, b.id, b.tipo, b.nombre, b.config ?? {}), 201);
      }
      if (!id) throw new ErrorNodo(405, "no se puede");
      const r = recursos.mio(cuenta, id);
      if (!accion) {
        if (m === "GET") return ver(r);
        if (m === "PATCH") {
          await usar();
          return ver(await recursos.cambiar(cuenta, id, await json(req)));
        }
        if (m === "DELETE") {
          await recursos.borrar(cuenta, id, archivos.borrarTodo);
          return enviar(req, res, 200, {});
        }
      }
      if (accion === "parar" && m === "POST") return ver(await recursos.pararMio(cuenta, id));
      if (accion === "encender" && m === "POST") {
        await usar();
        return ver(await recursos.encender(cuenta, id));
      }
      if (r.tipo === "almacen") throw new ErrorNodo(404, "no existe");
      const tocar = () => estado.cambiar(id, { actividad: ahora() });
      const vivo = () => {
        if (r.estado !== "encendido") throw new ErrorNodo(409, "enciéndela primero");
        tocar();
      };
      if (accion === "registros" && m === "GET") return enviar(req, res, 200, await ejecutor.registros({ id }));
      if (accion === "uso" && m === "GET") {
        vivo();
        return enviar(req, res, 200, await ejecutor.medir({ id }));
      }
      if (accion === "orden" && m === "POST") {
        vivo();
        const b = await json(req);
        const s = await ejecutor.orden({ id, orden: b.orden, plazoS: b.plazoS, carpeta: b.carpeta }, 640_000);
        tocar();
        return enviar(req, res, 200, s);
      }
      if (accion === "archivo") {
        const ruta = url.searchParams.get("ruta") ?? "";
        // Sacar lo propio funciona también con la máquina parada.
        if (m === "GET") {
          const datos = Buffer.from((await ejecutor.leer({ id, ruta })).base64, "base64");
          res.writeHead(200, { ...cors(req), "content-type": "application/octet-stream", "content-length": datos.length, "cache-control": "no-store", "x-content-type-options": "nosniff" });
          return res.end(datos);
        }
        if (m === "PUT") {
          vivo();
          const i = ruta.lastIndexOf("/");
          return enviar(req, res, 200, await ejecutor.escribir({ id, carpeta: ruta.slice(0, i) || "/", nombre: ruta.slice(i + 1), base64: (await cuerpo(req, MAX_ARCHIVO)).toString("base64") }));
        }
      }
    }
    if (p[0] === "archivos") {
      const ruta = p.slice(1).join("/");
      if (m === "GET" && !ruta) return enviar(req, res, 200, { archivos: archivos.lista(cuenta, url.searchParams.get("prefijo") ?? "") });
      if (m === "GET" || m === "HEAD") return servirArchivo(req, res, archivos.uno(cuenta, ruta), { ...cors(req), "cache-control": "private, no-cache" });
      if (m === "DELETE") {
        await archivos.borrar(cuenta, ruta);
        return enviar(req, res, 200, {});
      }
      if (m === "PUT") {
        await usar();
        const a = almacenDe(cuenta);
        if (!a) throw new ErrorNodo(409, "primero crea tu almacén");
        if (a.estado !== "encendido") throw new ErrorNodo(402, "tu almacén no tiene Semillas: puedes sacar lo tuyo, pero no guardar más");
        const largo = req.headers["content-length"] === undefined ? undefined : Number(req.headers["content-length"]);
        return enviar(req, res, 200, await archivos.guardar(cuenta, ruta, req, { cuotaBytes: a.config.discoMb * 1_048_576, tipo: req.headers["content-type"], cifrado: req.headers["x-cifrado"] === "1", largo }));
      }
      if (m === "POST") {
        const b = await json(req);
        if (typeof b.mover === "string") archivos.mover(cuenta, ruta, b.mover);
        if (typeof b.compartir === "boolean") {
          const e = archivos.compartir(cuenta, ruta, b.compartir);
          return enviar(req, res, 200, { enlace: e && config.host ? `https://${config.host}/a/${e}` : null });
        }
        return enviar(req, res, 200, {});
      }
    }
    throw new ErrorNodo(404, "no existe");
  }

  /** ¿La petición es para una web publicada? Devuelve su enlace. */
  const enlaceDe = (req) => {
    const h = String(req.headers.host ?? "").toLowerCase().split(":")[0];
    if (!dominio || h === config.host || !h.endsWith(`.${dominio}`)) return null;
    return h.slice(0, -dominio.length - 1);
  };
  const ips = new Map();
  async function ipDe(r) {
    const g = ips.get(r.id);
    if (g && ahora() - g.t < 10_000) return g.ip;
    const v = await ejecutor.ver({ id: r.id });
    if (!v.ip) throw new ErrorNodo(503, "esta web se está encendiendo");
    ips.set(r.id, { ip: v.ip, t: ahora() });
    return v.ip;
  }
  const tocados = new Map(); // la visita cuenta como uso, apuntada como mucho cada 30 s
  function visita(r) {
    if (ahora() - (tocados.get(r.id) ?? 0) < 30_000) return;
    tocados.set(r.id, ahora());
    estado.cambiar(r.id, { actividad: ahora() });
  }
  const sinSaltos = (h) => {
    const { connection, "keep-alive": k, "proxy-connection": pc, te, trailer, ...resto } = h;
    return resto;
  };
  async function haciaWeb(req, res, enlace) {
    const r = recursos.deEnlace(enlace);
    if (!r) throw new ErrorNodo(404, "esta web no existe o está apagada");
    visita(r);
    const s = request({ host: await ipDe(r), port: 8080, method: req.method, path: req.url, headers: sinSaltos(req.headers), timeout: 120_000 }, (x) => {
      res.writeHead(x.statusCode, sinSaltos(x.headers));
      x.pipe(res);
    });
    s.on("timeout", () => s.destroy());
    s.on("error", () => {
      ips.delete(r.id);
      if (res.headersSent) return res.destroy();
      res.writeHead(502, { "content-type": "text/plain; charset=utf-8" });
      res.end("El programa de esta web no responde.");
    });
    res.on("close", () => s.destroy());
    req.pipe(s);
  }

  const servidor = createServer(async (req, res) => {
    try {
      const enlace = enlaceDe(req);
      if (enlace) return await haciaWeb(req, res, enlace);
      if (req.method === "OPTIONS") {
        res.writeHead(204, { ...cors(req), "access-control-allow-methods": "GET, HEAD, POST, PUT, PATCH, DELETE", "access-control-allow-headers": "authorization, content-type, range, x-cifrado", "access-control-max-age": "3600" });
        return res.end();
      }
      const url = new URL(req.url, "http://nodo");
      if (url.pathname === "/salud") return enviar(req, res, 200, { ok: true, version: VERSION });
      if (url.pathname.startsWith("/a/") && (req.method === "GET" || req.method === "HEAD")) {
        const f = archivos.deEnlace(url.pathname.slice(3));
        if (!f) throw new ErrorNodo(404, "este enlace ya no existe");
        return servirArchivo(req, res, f, { ...PUBLICO, "cache-control": "no-cache" });
      }
      if (url.pathname.startsWith("/v1/")) return await api(req, res, url);
      throw new ErrorNodo(404, "no existe");
    } catch (e) {
      if (res.headersSent) return res.destroy();
      let codigo = 500, error = "algo falló en el nodo";
      if (e instanceof ErrorNodo) [codigo, error] = [e.codigo, e.message];
      else if (e instanceof ErrorCartera) [codigo, error] = e.definitivo ? [402, e.message] : [503, "no se pudo hablar con la cartera; prueba en un momento"];
      else if (e instanceof ErrorEjecutor) [codigo, error] = [409, e.message];
      else if (e?.code !== "ECONNRESET" && e?.code !== "ERR_STREAM_PREMATURE_CLOSE") process.stderr.write(`${new Date().toISOString()} ${e?.stack}\n`);
      // Si quedaba cuerpo por leer, se cierra la conexión en vez de tragarlo entero.
      if (!req.complete) res.setHeader("connection", "close");
      enviar(req, res, codigo, { error });
    }
  });

  servidor.on("upgrade", async (req, socket, cabeza) => {
    socket.on("error", () => {});
    try {
      const r = recursos.deEnlace(enlaceDe(req) ?? "");
      if (!r) throw new Error("sin web");
      visita(r);
      const s = request({ host: await ipDe(r), port: 8080, path: req.url, headers: req.headers });
      s.on("error", () => socket.destroy());
      s.on("response", () => socket.destroy()); // el programa no aceptó el WebSocket
      s.on("upgrade", (x, arriba, inicio) => {
        const lineas = [];
        for (let i = 0; i < x.rawHeaders.length; i += 2) lineas.push(`${x.rawHeaders[i]}: ${x.rawHeaders[i + 1]}`);
        socket.write(`HTTP/1.1 101 Switching Protocols\r\n${lineas.join("\r\n")}\r\n\r\n`);
        if (inicio.length) socket.write(inicio);
        if (cabeza.length) arriba.write(cabeza);
        const vivo = setInterval(() => visita(r), 60_000);
        arriba.on("error", () => socket.destroy());
        arriba.on("close", () => { clearInterval(vivo); socket.destroy(); });
        socket.on("close", () => arriba.destroy());
        arriba.pipe(socket).pipe(arriba);
      });
      s.end();
    } catch {
      socket.destroy();
    }
  });
  servidor.requestTimeout = 3_600_000; // subidas grandes por conexiones lentas
  servidor.headersTimeout = 20_000;
  return servidor;
}
