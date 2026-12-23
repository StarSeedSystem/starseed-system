// Nodo de encuentro: une llamadas, estaciones y TURN en un servidor propio (NEN1222B).
// Contrato: architecture/nodo-encuentro-1222.md §2. Reparte sobres cifrados que no puede leer.
// Nunca registra contenido, sala, pase ni IP: por `registrar` solo salen cuentas y el arranque.
// Necesita al lado `../estaciones-rele/salas.mjs` (las salas de estación no se copian aquí).
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { realpathSync } from "node:fs";
import { createServer } from "node:http";
import { fileURLToPath } from "node:url";
import { WebSocketServer } from "ws";
import { crearSalas } from "../estaciones-rele/salas.mjs";
import { credencialTurn, crearPase, verificarPase } from "./pases.mjs";
import { crearSalasLlamada } from "./salas-llamada.mjs";

const ABIERTO = 1; // WebSocket.OPEN
const MAX_CUERPO = 4096;
const MAX_TRAMA = 192 * 1024; // 64 000 caracteres son como mucho 192 000 bytes en UTF-8
const MAX_PENDIENTE = 1024 * 1024; // lo que se acumula para un oyente lento
const SALA = /^(ll-[a-f0-9]{32,64}|estacion-(vivo|p):[A-Za-z0-9_:-]{8,80})$/;
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Authorization, Content-Type",
};
const huella = (texto) => createHash("sha256").update(texto).digest();
const cero = () => ({ entradas: 0, rechazadas: 0, entregas: 0, saltados: 0 });

/** Lee el entorno; si algo impide arrancar, lanza un error que dice por qué (sin enseñar valores). */
function leerEntorno(e) {
  const modo = e.NODO_MODO || "privado";
  if (modo !== "privado" && modo !== "publico") throw new Error("NODO_MODO tiene que ser «privado» o «publico».");
  const token = e.NODO_TOKEN || "";
  if (modo === "privado" && token.length < 32) throw new Error("Un nodo privado necesita NODO_TOKEN, de 32 caracteres o más.");
  const puerto = Number(e.NODO_PUERTO || 8788);
  if (!Number.isInteger(puerto) || puerto < 0 || puerto > 65535) throw new Error("NODO_PUERTO no es un puerto válido.");
  const urls = (e.NODO_TURN_URLS || "").split(",").map((u) => u.trim()).filter(Boolean);
  const secreto = e.NODO_TURN_SECRETO || "";
  const nombre = (e.NODO_NOMBRE || "").trim().slice(0, 60) || "Nodo StarSeed";
  return { modo, token, puerto, urls, secreto, nombre, host: e.NODO_HOST || "127.0.0.1", turn: Boolean(secreto && urls.length) };
}

/** El cuerpo JSON (un objeto) o el código HTTP con el que se rechaza. */
async function leerCuerpo(req) {
  const trozos = [];
  let bytes = 0;
  for await (const t of req) {
    bytes += t.length;
    if (bytes <= MAX_CUERPO) trozos.push(t); // lo que sobra se lee sin guardarlo: cortar aquí perdería el 413
  }
  if (bytes > MAX_CUERPO) return 413;
  return objeto(Buffer.concat(trozos).toString()) ?? 400;
}

function objeto(texto) {
  try {
    const v = JSON.parse(texto);
    return v && typeof v === "object" ? v : null;
  } catch {
    return null;
  }
}

/** Monta el nodo sin abrir el puerto. `limites` solo se cambia en las pruebas. */
export function crearNodo({ entorno = process.env, ahora = Date.now, registrar = console.log, limites = {} } = {}) {
  const { esperaHolaMs = 5_000, latidoMs = 30_000, cuentasMs = 60_000, maxConexiones = 1_000 } = limites;
  const c = leerEntorno(entorno);
  const privado = c.modo === "privado";
  const clave = privado ? c.token : randomBytes(32).toString("hex"); // en público, los pases mueren con el proceso
  const tope = privado ? 43_200 : 7_200;
  const medios = {
    "/v1/llamada": { salas: crearSalasLlamada({ ahora }), maxTexto: 64_000, estacion: false },
    "/v1/estacion": { salas: crearSalas(), maxTexto: 40_000, estacion: true },
  };
  const vivas = new WeakSet();
  let cuentas = cero();
  let temporizadores = [];

  async function atender(req) {
    if (req.method === "OPTIONS") return [204];
    if (req.method === "GET" && req.url === "/salud") {
      return [200, { ok: true, nombre: c.nombre, modo: c.modo, version: 1, llamadas: true, estaciones: true, turn: c.turn }];
    }
    if (req.method !== "POST" || (req.url !== "/v1/pase" && req.url !== "/v1/turn")) return [404, { error: "No existe." }];
    const paraPase = req.url === "/v1/pase";
    if (paraPase && privado && !timingSafeEqual(huella(req.headers.authorization ?? ""), huella(`Bearer ${c.token}`))) {
      return [401, { error: "Falta el token del nodo o no es correcto." }];
    }
    if (!paraPase && !c.turn) return [404, { error: "Este nodo no tiene TURN." }];
    const cuerpo = await leerCuerpo(req);
    if (typeof cuerpo === "number") return [cuerpo, { error: "El cuerpo no es válido." }];
    const { sala, segundos, pase } = cuerpo;
    if (typeof sala !== "string" || !SALA.test(sala)) return [400, { error: "La sala no es válida." }];
    if (paraPase) {
      if (!Number.isFinite(segundos) || segundos < 1) return [400, { error: "La duración no es válida." }];
      const nuevo = crearPase({ clave, sala, segundos: Math.floor(segundos), ahora: ahora(), tope });
      return [200, { pase: nuevo, caduca: Number(nuevo.split(".")[0]) }];
    }
    if (!verificarPase({ clave, sala, pase, ahora: ahora() }).ok) return [401, { error: "El pase no vale." }];
    const aleatorio = randomBytes(12).toString("hex");
    return [200, credencialTurn({ secreto: c.secreto, urls: c.urls, ahora: ahora(), segundos: 3_600, aleatorio })];
  }

  const http = createServer({ requestTimeout: 10_000, headersTimeout: 5_000 }, async (req, res) => {
    const [estado, cuerpo] = await atender(req).catch(() => [400, { error: "La petición se cortó." }]);
    res.writeHead(estado, { ...CORS, "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
    res.end(cuerpo ? JSON.stringify(cuerpo) : undefined);
  });

  const wss = new WebSocketServer({ noServer: true, maxPayload: MAX_TRAMA });
  http.on("upgrade", (req, socket, cabeza) => {
    const medio = Object.hasOwn(medios, req.url) ? medios[req.url] : null; // con `?…` tampoco: nada viaja en la URL
    if (medio) return wss.handleUpgrade(req, socket, cabeza, (ws) => conectar(ws, medio));
    socket.on("error", () => {});
    socket.end("HTTP/1.1 404 Not Found\r\nConnection: close\r\nContent-Length: 0\r\n\r\n");
  });

  function anunciar({ salas, estacion }, sala) {
    if (!estacion) return;
    const aviso = JSON.stringify({ t: "rele", n: salas.presencia(sala) });
    for (const otro of salas.miembros(sala)) if (otro.readyState === ABIERTO) otro.send(aviso);
  }

  function conectar(ws, medio) {
    const { salas, maxTexto, estacion } = medio;
    let sala = null;
    ws.on("error", () => {}); // un socket roto no tumba el nodo: su «close» llega igual
    const rechazar = (codigo, motivo) => (cuentas.rechazadas++, ws.close(codigo, motivo));
    if (wss.clients.size > maxConexiones) return rechazar(1013, "nodo saturado");
    vivas.add(ws);
    ws.on("pong", () => vivas.add(ws));
    const espera = setTimeout(() => rechazar(1008, "falta el saludo"), esperaHolaMs);

    function saludar(texto) {
      clearTimeout(espera);
      const h = objeto(texto);
      const valido = h?.t === "hola" && h.v === 1 && typeof h.sala === "string";
      if (!valido || !verificarPase({ clave, sala: h.sala, pase: h.pase, ahora: ahora() }).ok) return rechazar(1008, "saludo no válido");
      const r = salas.entrar(h.sala, ws);
      if (!r.ok) return rechazar(r.motivo.startsWith("Límite") ? 1013 : 1008, r.motivo);
      sala = h.sala;
      cuentas.entradas++;
      ws.send(JSON.stringify({ t: "listo", n: salas.presencia(sala) }));
      anunciar(medio, sala);
    }

    ws.on("message", (datos, binario) => {
      if (ws.readyState !== ABIERTO) return; // ya se le cerró: lo que siga mandando no cuenta
      if (sala === null) return saludar(binario ? "" : datos.toString());
      if (binario) return;
      const texto = datos.toString();
      if (texto.length > maxTexto) return ws.close(1009, "trama demasiado grande");
      for (const otro of salas.difundir(ws, texto)) {
        if (otro.readyState !== ABIERTO) continue;
        if (otro.bufferedAmount > MAX_PENDIENTE) {
          cuentas.saltados++;
          // Un sobre de estación se repite; una señal de llamada no: mejor que vuelva a conectar.
          if (!estacion) otro.close(1013, "conexión demasiado lenta");
        } else {
          otro.send(texto);
          cuentas.entregas++;
        }
      }
    });
    ws.on("close", () => {
      clearTimeout(espera);
      if (sala === null) return;
      salas.salir(ws);
      anunciar(medio, sala);
    });
  }

  // Quien no contestó al ping anterior se corta (su «close» lo saca de la sala).
  function latir() {
    for (const ws of wss.clients) {
      if (vivas.delete(ws)) ws.ping();
      else ws.terminate();
    }
  }

  function volcarCuentas() {
    if (Object.values(cuentas).some(Boolean)) registrar(JSON.stringify({ conexiones: wss.clients.size, ...cuentas }));
    cuentas = cero();
  }

  /** Abre el puerto y devuelve el que quedó (con `NODO_PUERTO=0` lo elige el sistema). */
  function escuchar() {
    return new Promise((listo, fallo) => {
      http.once("error", fallo);
      http.listen(c.puerto, c.host, () => {
        http.off("error", fallo);
        temporizadores = [setInterval(latir, latidoMs), setInterval(volcarCuentas, cuentasMs)];
        const { port } = http.address();
        registrar(`nodo de encuentro ${c.modo} escuchando en el puerto ${port}`);
        listo(port);
      });
    });
  }

  /** 1001 («me voy»): el cliente vuelve a conectar solo. A quien no se despida en 1 s se le corta. */
  function cerrar() {
    temporizadores.forEach(clearInterval);
    volcarCuentas();
    return new Promise((listo) => {
      const corte = setTimeout(() => wss.clients.forEach((ws) => ws.terminate()), 1_000);
      http.close(() => (clearTimeout(corte), listo()));
      http.closeAllConnections();
      for (const ws of wss.clients) ws.close(1001, "el nodo se reinicia");
    });
  }

  return { http, escuchar, cerrar };
}

async function arrancar() {
  try {
    const nodo = crearNodo();
    await nodo.escuchar();
    for (const senal of ["SIGTERM", "SIGINT"]) process.once(senal, () => nodo.cerrar().then(() => process.exit(0)));
  } catch (e) {
    console.error(`nodo de encuentro: no arranca. ${e.code === "EADDRINUSE" ? "El puerto ya está ocupado." : e.message}`);
    process.exit(1);
  }
}

// Arranca solo al ejecutarlo (`node servidor.mjs`), nunca al importarlo en una prueba.
const real = (ruta) => (ruta ? realpathSync(ruta) : "");
if (real(process.argv[1]) === real(fileURLToPath(import.meta.url))) arrancar();
