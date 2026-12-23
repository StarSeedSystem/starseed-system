#!/usr/bin/env node
/*
 * starseed-arranque.cjs — la puerta del servidor local de la app nativa (APP1107A, 2026-11-07).
 * ════════════════════════════════════════════════════════════════════════════════════════════
 * Contrato: architecture/apps-autonomas-sin-internet.md
 *
 * La app de escritorio de StarSeed OS lanza `starseed-node starseed-arranque.cjs` dentro de la
 * carpeta del servidor (`<recursos>/servidor`, el build `standalone` de Next + .next/static +
 * public). Este envoltorio:
 *
 *   1. Arranca el `server.js` de Next en un puerto interno (127.0.0.1, elegido al azar).
 *   2. Escucha en 127.0.0.1:STARSEED_PUERTO (el que ve la ventana) y reparte:
 *        · GET /__starseed/salud → { servidor, firma, listo, red } (Rust comprueba su firma antes de
 *          llevar la ventana aquí: así nunca abre otro programa que haya ocupado el puerto).
 *        · GET /__starseed/red   → { red: en-linea | sin-conexion | desconocida } (lo lee el aviso
 *          «Sin conexión: trabajando en local» de la web).
 *        · /api/* CON internet  → a la web publicada (STARSEED_WEB_PUBLICADA). Es lo que la app hacía
 *          hasta ahora: las rutas que necesitan claves del servidor siguen funcionando igual.
 *        · /api/* SIN internet  → al Next local (lo que no necesita claves funciona; lo demás
 *          contesta su propio error). Un fallo de red al ir a la web se repite en local si la
 *          petición se puede repetir (cuerpo ≤ 8 MB).
 *        · todo lo demás        → al Next local (páginas, /_next/static, public).
 *        · GET /__starseed/migracion (+ su script) → la página que trae, UNA vez, lo que la app tenía en
 *          el origen de la web publicada (APP1107B · T4; la lógica: migracion-origen.js). Sin el código
 *          del OS: así nada escribe valores por defecto antes de importar.
 *        · /api/mando/**        → 404 siempre (APP1107B · T8): es el motor de la consola de MetaGenesis,
 *          que solo vive en la Mac de desarrollo; su puerta (`guardianMando`) trata 127.0.0.1 como «esta
 *          Mac» y aquí lo abriría sin sesión. El build nativo además lo quita (solo-mac.mjs).
 *   3. Sale solo cuando se cierra su entrada estándar: la app la tiene abierta mientras vive; si la
 *      app muere aunque sea de golpe, el sistema la cierra y este proceso no queda huérfano.
 *   4. (SEG1107A · T11) ANTES de repartir, la guarda (`guarda.cjs`, lógica pura) decide si la
 *      petición viene de la ventana de la app: Host exacto (contra el DNS rebinding), Origin y
 *      Sec-Fetch-Site del propio origen, y la cookie del PASE de este arranque en /api/*, en todo
 *      lo que no sea GET/HEAD y en los «upgrade». El pase lo genera Rust y llega por la entrada
 *      estándar (`pase:<hex>`, primera línea); `/__starseed/entrar?t=<pase>` pone la cookie
 *      (HttpOnly; SameSite=Strict). Sin CORS abierto hacia fuera, el pase nunca sale hacia la web
 *      publicada y el Next INTERNO (puerto al azar) solo atiende a esta puerta (testigo propio).
 *   5. (AND1107A) En Android (nodejs-mobile) Node corre DENTRO del proceso de la app (no hay padre ni
 *      entrada estándar propia): con STARSEED_EN_PROCESO=1 el pase llega por la tubería cuyo
 *      descriptor dice STARSEED_ENTRADA_FD, nunca se llama a process.exit (cerraría la app entera: si
 *      algo lo pide, la puerta se cierra y Rust lleva la ventana a la web publicada) y un error sin
 *      capturar se registra sin tumbar la app.
 *
 * Nunca escucha fuera de 127.0.0.1 y no lleva claves: el servidor local no tiene secretos (el
 * pase no es una clave de nada: solo dice «soy la ventana de esta app»; nunca se escribe en el
 * registro). Pruebas: native/servidor-local/__tests__/arranque.test.cjs y guarda.test.cjs.
 */
"use strict";

const crypto = require("node:crypto");
const fs = require("node:fs");
const http = require("node:http");
const https = require("node:https");
const net = require("node:net");
const path = require("node:path");
const G = require(path.join(__dirname, "guarda.cjs"));

const HOST = "127.0.0.1";
const RUTA_SALUD = "/__starseed/salud";
const RUTA_RED = "/__starseed/red";
const RUTA_MIGRACION = "/__starseed/migracion";
const RUTA_MIGRACION_JS = "/__starseed/migracion-origen.js";
const RUTA_PUERTA = "/__starseed/puerta/";
const ARCHIVO_MIGRACION_JS = "migracion-origen.js";
/** Rutas que solo viven en la Mac de desarrollo: nunca se sirven desde la app (APP1107B · T8). */
const RUTAS_SOLO_MAC = ["/api/mando"];
/**
 * BAN1115O: rutas de /api que atienden a ESTA app y nunca van a la web publicada, haya o no internet. El banco de llamadas
 * lee `orden.json` y escribe `app.json` en la carpeta de la Mac: en Vercel la ruta contesta «no disponible» y rechaza el
 * informe, así que la app nunca recibió una orden. (Antes se creía que el servidor de la app no tenía la ruta: la tiene.)
 */
const RUTAS_SIEMPRE_LOCAL = ["/api/banco-llamadas"];
const NOMBRE = "starseed-os-local";
/**
 * (CAP1107A · T1) Protocolo entre la app (Rust) y este envoltorio: entorno STARSEED_*, pase por la
 * entrada estándar, salud con firma, salida al cerrarse la entrada. Va en el manifiesto de cada capa
 * del servidor; la app solo lanza capas con un protocolo que conoce (`PROTOCOLOS_ADMITIDOS` en
 * native/src-tauri/src/servidor_capas_logica.rs). Si cambia algo de eso de forma incompatible, se
 * sube aquí y allí a la vez.
 */
const PROTOCOLO = 1;
const LIMITE_CUERPO = 8 * 1024 * 1024;
const ESPERA_CONECTAR_MS = 5000;
/** Tope para recibir el pase por la entrada estándar (Rust lo escribe nada más lanzar el proceso). */
const ESPERA_PASE_MS = 3000;
/** Eventos del servidor HTTP que llevan una petición (y con qué se contesta). */
const EVENTOS_CON_RESPUESTA = new Set(["request", "checkContinue", "checkExpectation"]);
const EVENTOS_CON_SOCKET = new Set(["upgrade", "connect"]);
const SALTO = new Set([
  "connection", "keep-alive", "proxy-authenticate", "proxy-authorization", "proxy-connection",
  "te", "trailer", "transfer-encoding", "upgrade",
]);
const ERRORES_DE_RED = new Set([
  "ENOTFOUND", "EAI_AGAIN", "ECONNREFUSED", "ECONNRESET", "ETIMEDOUT", "ENETUNREACH",
  "EHOSTUNREACH", "ENETDOWN", "EHOSTDOWN", "EPIPE", "ECONNABORTED", "UND_ERR_CONNECT_TIMEOUT",
  "CERT_HAS_EXPIRED", "UNABLE_TO_VERIFY_LEAF_SIGNATURE", "ERR_TLS_CERT_ALTNAME_INVALID",
]);

// ───────────────────────────── Lógica pura ─────────────────────────────

function leerConfig(env) {
  const puerto = Number.parseInt(env.STARSEED_PUERTO || "", 10);
  const web = String(env.STARSEED_WEB_PUBLICADA || "https://starseed-os.vercel.app").replace(/\/+$/, "");
  const localSiempre = String(env.STARSEED_API_SOLO_LOCAL || "")
    .split(",")
    .map((s) => s.trim())
    .filter((s) => s.startsWith("/api/"));
  return {
    puerto: Number.isInteger(puerto) && puerto > 0 && puerto < 65536 ? puerto : null,
    firma: String(env.STARSEED_FIRMA || ""),
    web,
    apiRemota: env.STARSEED_API_REMOTA !== "nunca",
    localSiempre,
    pausaRedMs: Math.max(100, Number.parseInt(env.STARSEED_PAUSA_RED_MS || "", 10) || 20_000),
    vigiaPadre: env.STARSEED_VIGIA_PADRE !== "0",
    // (AND1107A) Android: Node dentro del proceso de la app y el pase por una tubería propia.
    enProceso: env.STARSEED_EN_PROCESO === "1",
    fdEntrada: fdValido(env.STARSEED_ENTRADA_FD),
  };
}

/** Número de descriptor (≥ 3: 0, 1 y 2 son los estándar) o null. */
function fdValido(v) {
  const t = String(v ?? "").trim();
  if (!/^\d{1,6}$/.test(t)) return null;
  const n = Number(t);
  return n >= 3 ? n : null;
}

/**
 * (AND1107A) Dentro del proceso de la app (nodejs-mobile), process.exit mataría la app entera (la
 * ventana incluida). Se cambia por `alSalir(codigo)` —que cierra la puerta: Rust ve que la salud deja
 * de responder y lleva la ventana a la web publicada— y los errores sin capturar se registran sin tumbar
 * nada. Solo con STARSEED_EN_PROCESO=1: en escritorio Node es un proceso aparte y nada cambia.
 */
function protegerSalidaEnProceso(proc, alSalir, registrar) {
  const original = proc.exit;
  proc.exit = function salidaEnProceso(codigo) {
    const c = codigo === undefined ? proc.exitCode : codigo;
    registrar(`AVISO: process.exit(${c === undefined ? "" : c}) ignorado: en Android cerraría la app entera; se cierra solo el servidor local`);
    if (c !== undefined) proc.exitCode = c;
    alSalir(c);
  };
  proc.on("uncaughtException", (e) => registrar("error sin capturar (la app sigue):", e && e.stack ? e.stack : e));
  return original;
}

function rutaDe(url) {
  const i = String(url || "/").search(/[?#]/);
  return i === -1 ? String(url || "/") : String(url).slice(0, i);
}

/** La ruta como la entendería un servidor: sin `//`, sin `.`/`..` y con %xx decodificado. */
function rutaNormalizada(ruta) {
  let r = String(ruta || "/");
  try {
    r = decodeURIComponent(r);
  } catch {}
  r = path.posix.normalize("/" + r.replace(/\\/g, "/").replace(/\/+/g, "/"));
  return r.length > 1 ? r.replace(/\/+$/, "") : r;
}

/** ¿Es una ruta que solo vive en la Mac de desarrollo? (sin distinguir mayúsculas: defensa). */
function esSoloMac(ruta) {
  const r = rutaNormalizada(ruta).toLowerCase();
  return RUTAS_SOLO_MAC.some((p) => r === p || r.startsWith(p + "/"));
}

/** ¿A dónde va esta petición? "salud" | "red" | "entrar" | "migracion" | "migracion-js" | "puerta" | "solo-mac" | "web" | "local". */
function destino(url, cfg, red, ahora, porMalla) {
  const ruta = rutaDe(url);
  if (ruta === RUTA_SALUD) return "salud";
  if (ruta === RUTA_RED) return "red";
  if (ruta === G.RUTA_ENTRAR) return "entrar";
  if (ruta === RUTA_MIGRACION) return "migracion";
  if (ruta === RUTA_MIGRACION_JS) return "migracion-js";
  if (ruta.startsWith(RUTA_PUERTA)) return "puerta"; // PTA1108A: tuberías de la puerta de internet de la malla
  if (esSoloMac(ruta)) return "solo-mac";
  if (!ruta.startsWith("/api/")) return "local";
  if (!cfg.apiRemota) return "local";
  if (RUTAS_SIEMPRE_LOCAL.some((p) => ruta === p)) return "local"; // BAN1115O
  if (cfg.localSiempre.some((p) => ruta === p || ruta.startsWith(p.endsWith("/") ? p : p + "/"))) return "local";
  // (PTA1108B) Sin salida propia pero con una puerta de la malla: /api/* sigue yendo a la web publicada, por el túnel.
  if (red.sinConexionHasta > ahora && !porMalla) return "local";
  return "web";
}

function esErrorDeRed(err) {
  if (!err) return false;
  const codigo = err.code || (err.cause && err.cause.code) || "";
  return ERRORES_DE_RED.has(codigo) || err.starseedRed === true;
}

/** Estado de la red visto desde el servidor local, para el aviso de la web. */
function estadoRed(red, ahora) {
  if (red.sinConexionHasta > ahora) return "sin-conexion";
  if (red.ultimaRespuesta && ahora - red.ultimaRespuesta < 120_000) return "en-linea";
  return "desconocida";
}

function cabecerasLimpias(h) {
  const out = {};
  const conexion = String(h.connection || "").toLowerCase().split(",").map((s) => s.trim()).filter(Boolean);
  for (const [k, v] of Object.entries(h || {})) {
    const n = k.toLowerCase();
    if (SALTO.has(n) || conexion.includes(n) || v === undefined) continue;
    out[n] = v;
  }
  return out;
}

/** Cabeceras hacia la web publicada: el host, el origen y la referencia pasan a ser los de la web. */
function cabecerasHaciaWeb(h, web) {
  const u = new URL(web);
  const out = cabecerasLimpias(h);
  out.host = u.host;
  if (out.origin) out.origin = u.origin;
  if (typeof out.referer === "string") {
    try {
      const r = new URL(out.referer);
      out.referer = u.origin + r.pathname + r.search;
    } catch {
      delete out.referer;
    }
  }
  delete out["x-forwarded-host"];
  delete out["x-forwarded-proto"];
  delete out["x-forwarded-for"];
  // (SEG1107A) El pase de la ventana y el testigo interno no salen nunca de esta máquina.
  delete out[G.CABECERA_INTERNA];
  const cookie = G.quitarCookie(out.cookie);
  if (cookie === undefined) delete out.cookie;
  else out.cookie = cookie;
  return out;
}

/** Una cookie de la web publicada sirve en 127.0.0.1: sin Domain (sería de otro sitio) ni Secure (es http). */
function adaptarCookie(c) {
  return String(c)
    .split(";")
    .map((s) => s.trim())
    .filter((s) => s && !/^domain=/i.test(s) && !/^secure$/i.test(s))
    .map((s) => (/^samesite=none$/i.test(s) ? "SameSite=Lax" : s))
    .join("; ");
}

function cabecerasDeVuelta(h) {
  const out = cabecerasLimpias(h);
  delete out["strict-transport-security"];
  if (out["set-cookie"]) {
    const lista = Array.isArray(out["set-cookie"]) ? out["set-cookie"] : [out["set-cookie"]];
    out["set-cookie"] = lista.map(adaptarCookie);
  }
  return out;
}

function cuerpoSalud(estado, ahora) {
  return JSON.stringify({
    servidor: NOMBRE,
    firma: estado.firma,
    listo: Boolean(estado.listo),
    red: estadoRed(estado.red, ahora),
    puertoInterno: estado.puertoInterno || null,
    node: process.version,
    protocolo: PROTOCOLO,
    // (SEG1107A) Si recibió el pase de la app (nunca el pase en sí) y si el Next interno solo
    // atiende a esta puerta: "protegida" | "sin-proteger" | "comprobando".
    pase: Boolean(estado.pase),
    interna: estado.interna || "comprobando",
  });
}

/**
 * La página que importa los datos de la versión anterior (APP1107B · T4). Mínima, sin recursos de
 * fuera y sin el código del OS; si algo falla, va a `/` igualmente (la app nunca se queda aquí).
 */
function paginaMigracion() {
  return `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; connect-src 'self' ipc: http://ipc.localhost">
<title>StarSeed OS</title>
<style>
  :root { color-scheme: dark; }
  html, body { margin: 0; height: 100%; background: #0A0712; color: #ECE8F5;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Ubuntu, "Helvetica Neue", Arial, sans-serif; }
  body { display: grid; place-items: center; }
  main { width: min(30rem, 88vw); text-align: center; padding: 2.4rem 2rem; border-radius: 1.6rem;
    background: rgba(255,255,255,.04); border: 1px solid rgba(255,255,255,.09); }
  h1 { margin: 0 0 .5rem; font-size: 1.2rem; font-weight: 600; }
  p { margin: 0; line-height: 1.5; color: #A79FBF; font-size: .95rem; }
  .nota { margin-top: 1rem; font-size: .8rem; }
</style>
</head>
<body>
<main>
  <h1>StarSeed OS</h1>
  <p id="texto" role="status" aria-live="polite">Trayendo tus datos de la versión anterior…</p>
  <p class="nota">La sesión no se copia por seguridad: si te la pide, vuelve a iniciarla en esta app.</p>
</main>
<script src="${RUTA_MIGRACION_JS}" onerror="location.replace('/')"></script>
<script>
(function () {
  var irA = function (u) { location.replace(u); };
  setTimeout(function () { irA("/"); }, 120000);
  var M = window.StarseedMigracionOrigen;
  if (!M) return irA("/");
  var pintar = function (fase, texto) { var e = document.getElementById("texto"); if (e) e.textContent = texto; };
  M.invocador(window, 8000).then(function (inv) {
    return M.paginaImportar({
      invoke: inv, localStorage: window.localStorage, indexedDB: window.indexedDB, ir: irA, pintar: pintar,
      esperar: function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
    });
  }).catch(function () { irA("/"); });
})();
</script>
</body>
</html>
`;
}

// ───────────────────────────── Servidor ─────────────────────────────

function log(...a) {
  console.log("[starseed-arranque]", new Date().toISOString(), ...a);
}

function puertoLibreAlAzar() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.unref();
    s.once("error", reject);
    s.listen(0, HOST, () => {
      const p = s.address().port;
      s.close(() => resolve(p));
    });
  });
}

function esperarPuerto(puerto, alListo) {
  const probar = () => {
    const c = net.connect({ host: HOST, port: puerto });
    c.once("connect", () => {
      c.destroy();
      alListo();
    });
    c.once("error", () => {
      c.destroy();
      setTimeout(probar, 100);
    });
  };
  probar();
}

function json(res, codigo, cuerpo, extra) {
  const texto = typeof cuerpo === "string" ? cuerpo : JSON.stringify(cuerpo);
  res.writeHead(codigo, {
    "content-type": "application/json; charset=utf-8",
    "content-length": Buffer.byteLength(texto),
    "cache-control": "no-store",
    ...(extra || {}),
  });
  res.end(texto);
}

// ───────────────────────────── Guarda (SEG1107A · T11) ─────────────────────────────

function origenPropio(req) {
  return "http://" + String(req.headers.host || "").toLowerCase();
}

/** Rechazo de la guarda: JSON claro (`guarda.cjs` · respuestaRechazo). */
function rechazar(res, d) {
  const r = G.respuestaRechazo(d);
  res.writeHead(r.codigo, r.cabeceras);
  res.end(r.cuerpo);
}

/** Lo mismo sobre un socket ya «actualizado» (WebSocket): respuesta HTTP mínima y cierre. */
function rechazarSocket(socket, d) {
  const r = G.respuestaRechazo(d);
  const lineas = [`HTTP/1.1 ${r.codigo} ${http.STATUS_CODES[r.codigo] || "Error"}`];
  for (const [k, v] of Object.entries(r.cabeceras)) lineas.push(`${k}: ${v}`);
  lineas.push("connection: close");
  try {
    socket.end(lineas.join("\r\n") + "\r\n\r\n" + r.cuerpo);
  } catch {}
  setTimeout(() => socket.destroy(), 1000).unref();
}

/** Quita el testigo interno antes de que Next vea la petición (ni la registra ni la reenvía). */
function quitarTestigo(req) {
  try {
    delete req.headers[G.CABECERA_INTERNA];
  } catch {}
  const raw = req.rawHeaders;
  if (Array.isArray(raw)) {
    for (let i = raw.length - 2; i >= 0; i -= 2) {
      if (String(raw[i]).toLowerCase() === G.CABECERA_INTERNA) raw.splice(i, 2);
    }
  }
}

const RECHAZO_INTERNO = { pasa: false, codigo: 403, motivo: "interna", mensaje: "El servidor interno solo atiende a la puerta del servidor local." };

/**
 * El Next de dentro escucha en 127.0.0.1:<puerto al azar>: una web podría dar con él probando
 * puertos y hablarle sin pasar por la guarda (y un rebinding, leerlo). Antes de cargar `server.js`,
 * todo servidor HTTP que se cree en este proceso queda envuelto: lo que llegue por el puerto
 * INTERNO sin el testigo de la puerta (ni la cookie del pase: Next se llama a sí mismo por ahí al
 * redirigir tras una server action, con las cookies de la petición) recibe 403 y no llega a Next.
 * Los servidores en otros puertos (si la app crea alguno) no cambian.
 */
function protegerServidoresInternos(modHttp, estado) {
  const crear = modHttp.createServer;
  modHttp.createServer = function (...args) {
    const servidor = crear.apply(this, args);
    const emitir = servidor.emit;
    servidor.emit = function (evento, req, salida, ...resto) {
      const conRespuesta = EVENTOS_CON_RESPUESTA.has(evento);
      if (
        (conRespuesta || EVENTOS_CON_SOCKET.has(evento)) &&
        req &&
        req.socket &&
        estado.puertoInterno &&
        req.socket.localPort === estado.puertoInterno
      ) {
        if (!G.permiteInterna(req.headers, estado.testigo, estado.pase)) {
          if (conRespuesta) {
            try {
              rechazar(salida, RECHAZO_INTERNO);
            } catch {
              salida.destroy();
            }
          } else {
            rechazarSocket(salida, RECHAZO_INTERNO);
          }
          return true;
        }
        quitarTestigo(req);
      }
      return emitir.call(this, evento, req, salida, ...resto);
    };
    return servidor;
  };
}

/** ¿Quedó envuelto el Next interno? Una petición sin testigo debe volver con el 403 de la guarda. */
function comprobarInterna(puerto) {
  return new Promise((resolve) => {
    const p = http.request({ host: HOST, port: puerto, method: "GET", path: "/__starseed/comprobar-interna", agent: false }, (r) => {
      r.resume();
      resolve(r.statusCode === 403 && r.headers[G.CABECERA_GUARDA] === "interna");
    });
    p.setTimeout(5000, () => p.destroy());
    p.on("error", () => resolve(false));
    p.end();
  });
}

/**
 * El pase llega como primera línea de la entrada estándar (`pase:<hex>`): así no queda en el
 * entorno del proceso. Devuelve el pase o null (tope, línea mala o entrada cerrada).
 */
function leerPaseDeEntrada(entrada, topeMs) {
  return new Promise((resolve) => {
    let buf = "";
    let hecho = false;
    const fin = (v) => {
      if (hecho) return;
      hecho = true;
      clearTimeout(t);
      entrada.removeListener("data", alDato);
      resolve(v);
    };
    const alDato = (c) => {
      buf += c.toString("utf8");
      const i = buf.indexOf("\n");
      if (i !== -1) fin(G.lineaPase(buf.slice(0, i)));
      else if (buf.length > 512) fin(null);
    };
    // DIR1125M: al vencer, una vuelta de entrada/salida antes de rendirse. En un arranque en frío cargar Next bloquea el
    // hilo más que el tope; al soltarse, Node atiende antes los temporizadores que la entrada y el tope ganaba a un pase
    // que ya esperaba en la tubería (Maggabox, 25-11: «sin-pase-configurado» en la primera apertura tras encender).
    const t = setTimeout(() => setImmediate(() => fin(null)), topeMs);
    entrada.on("data", alDato);
    entrada.once("end", () => fin(null));
  });
}

// ───────────────────── Estáticos de las capas anteriores (DIR1125D) ─────────────────────
// Una página guardada (o aún abierta) de la capa ANTERIOR pide sus `/_next/static/**` con la huella de entonces; esta capa ya no
// los tiene y Next contesta 404: la página se queda sin scripts (se ve y no responde). Medido el 25-11 en la Maggabox: el relevo
// recargó con la copia guardada de otra capa. Aquí, si Next no tiene un estático con huella, se busca en las capas guardadas
// junto a esta (`<datos>/servidor-capas/<otra>/.next/static/`). Son archivos inmutables y ya verificados (firma + SHA-256 al
// bajarlos). Nunca se sale de `.next/static` de una capa hermana.

const TIPOS_ESTATICOS = {
  ".js": "application/javascript; charset=utf-8", ".mjs": "application/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8", ".map": "application/json; charset=utf-8", ".txt": "text/plain; charset=utf-8",
  ".woff2": "font/woff2", ".woff": "font/woff", ".ttf": "font/ttf", ".otf": "font/otf",
  ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".gif": "image/gif", ".webp": "image/webp", ".avif": "image/avif",
  ".svg": "image/svg+xml", ".ico": "image/x-icon", ".wasm": "application/wasm", ".mp4": "video/mp4", ".webm": "video/webm", ".mp3": "audio/mpeg",
};

function tipoEstatico(archivo) {
  return TIPOS_ESTATICOS[path.extname(String(archivo)).toLowerCase()] || "application/octet-stream";
}

/** ¿Un estático de Next pedido con GET/HEAD? Devuelve su ruta relativa dentro de `.next/static` (segura) o null. Pura. */
function rutaEstaticoNext(metodo, url) {
  const m = String(metodo || "GET").toUpperCase();
  if (m !== "GET" && m !== "HEAD") return null;
  let ruta;
  try {
    ruta = decodeURIComponent(String(url || "").split("?")[0].split("#")[0]);
  } catch {
    return null;
  }
  const PREFIJO = "/_next/static/";
  if (!ruta.startsWith(PREFIJO)) return null;
  const rel = ruta.slice(PREFIJO.length);
  if (!rel || rel.length > 400) return null;
  const partes = rel.split("/");
  for (const p of partes) {
    // Sin tramos vacíos, ocultos ni de subida; solo los caracteres de nombre de archivo que usan las rutas de Next.
    if (!p || p.startsWith(".") || !/^[\w.~()[\]@+,=!$-]+$/.test(p)) return null;
  }
  return partes.join("/");
}

/** Busca ese estático en las capas guardadas junto a `dirCapa` (las más recientes primero). `{ archivo, bytes }` o null. */
function buscarEnOtrasCapas(dirCapa, rel) {
  try {
    const propia = path.resolve(String(dirCapa));
    const padre = path.dirname(propia);
    const otras = fs
      .readdirSync(padre, { withFileTypes: true })
      .filter((d) => d.isDirectory() && d.name !== path.basename(propia) && /^[\w-]{6,64}$/.test(d.name))
      .map((d) => {
        try {
          return { nombre: d.name, t: fs.statSync(path.join(padre, d.name)).mtimeMs };
        } catch {
          return { nombre: d.name, t: 0 };
        }
      })
      .sort((a, b) => b.t - a.t)
      .slice(0, 6);
    for (const o of otras) {
      const base = path.join(padre, o.nombre, ".next", "static");
      try {
        const real = fs.realpathSync(path.join(base, rel));
        if (!real.startsWith(fs.realpathSync(base) + path.sep)) continue; // un enlace que saliera de la capa: no
        const st = fs.statSync(real);
        if (st.isFile()) return { archivo: real, bytes: st.size };
      } catch {
        /* no está en esa capa */
      }
    }
  } catch {
    /* sin carpeta de capas (el paquete del instalador): como antes */
  }
  return null;
}

function crearPuerta(cfg, estado) {
  let avisosCapaAnterior = 0;
  const agenteWeb = new (cfg.web.startsWith("https:") ? https : http).Agent({ keepAlive: true, maxSockets: 32 });
  const moduloWeb = cfg.web.startsWith("https:") ? https : http;

  function marcarSinConexion(err) {
    const antes = estadoRed(estado.red, Date.now());
    estado.red.sinConexionHasta = Date.now() + cfg.pausaRedMs;
    if (antes !== "sin-conexion") log("sin conexión con la web publicada:", (err && err.code) || String(err), "→ trabajando en local");
  }

  function alLocal(req, res, cuerpo) {
    if (!estado.listo) {
      return json(res, 503, { error: "arrancando", mensaje: "El servidor local está arrancando." }, { "retry-after": "1" });
    }
    const p = http.request(
      {
        host: HOST,
        port: estado.puertoInterno,
        method: req.method,
        path: req.url,
        headers: { ...cabecerasLimpias(req.headers), [G.CABECERA_INTERNA]: estado.testigo },
      },
      (r) => {
        // (DIR1125D) Un estático con huella que esta capa no tiene: puede ser de la página de una capa anterior.
        if (r.statusCode === 404) {
          const rel = rutaEstaticoNext(req.method, req.url);
          const hallado = rel ? buscarEnOtrasCapas(__dirname, rel) : null;
          if (hallado) {
            r.resume();
            if (avisosCapaAnterior++ < 3) log("estático de una capa anterior (la página abierta es de otra capa):", rel);
            res.writeHead(200, G.cabecerasCorsSeguras({
              "content-type": tipoEstatico(hallado.archivo), "content-length": hallado.bytes,
              "cache-control": "public, max-age=31536000, immutable", "x-content-type-options": "nosniff", "x-starseed-ruta": "local-capa-anterior",
            }, origenPropio(req)));
            if (req.method === "HEAD") return void res.end();
            fs.createReadStream(hallado.archivo).on("error", () => res.destroy()).pipe(res);
            return;
          }
        }
        res.writeHead(r.statusCode || 502, G.cabecerasCorsSeguras({ ...cabecerasLimpias(r.headers), "x-starseed-ruta": "local" }, origenPropio(req)));
        r.pipe(res);
      },
    );
    p.on("error", (e) => {
      if (!res.headersSent) json(res, 502, { error: "servidor-local", mensaje: String(e.message || e) });
      else res.destroy();
    });
    if (cuerpo) p.end(cuerpo);
    else req.pipe(p);
  }

  /**
   * (PTA1108B) La puerta de la malla, si ahora ofrece salida a la web publicada (https, modo encendido y la página
   * escuchando); si no, null. No carga `puerta.cjs` por esto: si nadie la usó, no hay malla.
   */
  function mallaDisponible() {
    const pl = puertaMod;
    return pl && cfg.web.startsWith("https:") && typeof pl.disponibleMalla === "function" && pl.disponibleMalla() ? pl : null;
  }

  function aLaWeb(req, res) {
    const repetible = req.method === "GET" || req.method === "HEAD" || req.method === "OPTIONS";
    const trozos = [];
    let tam = 0;
    let resuelto = false;
    let terminado = repetible;
    let alTerminar = null;
    let actual = null;

    // Como siempre: sin red, a la copia local (GET/HEAD/OPTIONS ya; el resto cuando haya llegado el cuerpo entero).
    function aLocal() {
      if (repetible) return alLocal(req, res, null);
      const repetir = () =>
        tam <= LIMITE_CUERPO
          ? alLocal(req, res, Buffer.concat(trozos))
          : json(res, 503, { error: "sin-conexion", mensaje: "Sin conexión, y el envío es demasiado grande para repetirlo en local." });
      if (terminado) repetir();
      else alTerminar = repetir;
    }

    // (PTA1108B) Reintento por la malla cuando la red propia falló ANTES de conectar (nada salió) o la petición es
    // repetible; el cuerpo, entero en memoria. Un envío no repetible nunca se manda dos veces.
    function porMallaDespues() {
      const repetir = () => {
        if (!repetible && tam > LIMITE_CUERPO) return aLocal();
        lanzar(true, repetible ? null : Buffer.concat(trozos));
      };
      if (terminado) repetir();
      else alTerminar = repetir;
    }

    function alError(e, porMalla, conecto) {
      if (resuelto) return res.headersSent ? res.destroy() : undefined;
      resuelto = true;
      if (res.headersSent) return res.destroy();
      if (!esErrorDeRed(e)) return json(res, 502, { error: "web-publicada", mensaje: String(e.message || e) });
      if (!porMalla) {
        marcarSinConexion(e);
        if (mallaDisponible() && (repetible || !conecto)) {
          resuelto = false;
          return porMallaDespues();
        }
        return aLocal();
      }
      // Por la malla: si ni siquiera se abrió el túnel (nada salió), vale la copia local; si se abrió, un GET
      // puede repetirse en local pero un envío ya no (podría haber llegado).
      if (e.starseedNoEnviado || repetible) return aLocal();
      return json(res, 502, { error: "web-publicada", mensaje: "El envío por la malla se cortó; no se repite para no duplicarlo." });
    }

    function lanzar(porMalla, cuerpo) {
      let conecto = false;
      const puerta = porMalla ? mallaDisponible() : null;
      if (porMalla && !puerta) {
        const e = new Error("la malla ya no ofrece salida");
        e.code = "ENETUNREACH";
        e.starseedRed = true;
        e.starseedNoEnviado = true;
        return alError(e, true, false);
      }
      const remota = moduloWeb.request(new URL(req.url, cfg.web), {
        method: req.method,
        headers: cabecerasHaciaWeb(req.headers, cfg.web),
        agent: puerta ? puerta.agenteMalla() : agenteWeb,
      });
      actual = remota;
      remota.on("socket", (s) => {
        if (!porMalla && !s.connecting) {
          conecto = true; // socket reutilizado del agente: ya estaba conectado
          return;
        }
        const t = setTimeout(() => {
          const e = new Error("la web publicada no contestó a tiempo");
          e.code = "ETIMEDOUT";
          remota.destroy(e);
        }, ESPERA_CONECTAR_MS * (porMalla ? 3 : 1));
        s.once(cfg.web.startsWith("https:") ? "secureConnect" : "connect", () => {
          conecto = true;
          clearTimeout(t);
        });
        s.once("close", () => clearTimeout(t));
      });
      remota.on("response", (r) => {
        if (resuelto) return r.resume();
        resuelto = true;
        if (!porMalla) {
          estado.red.ultimaRespuesta = Date.now();
          estado.red.sinConexionHasta = 0;
        }
        res.writeHead(r.statusCode || 502, G.cabecerasCorsSeguras({ ...cabecerasDeVuelta(r.headers), "x-starseed-ruta": porMalla ? "web-malla" : "web" }, origenPropio(req)));
        r.pipe(res);
      });
      remota.on("error", (e) => alError(e, porMalla, conecto));
      if (cuerpo !== null || repetible) remota.end(cuerpo && cuerpo.length ? cuerpo : undefined);
    }

    // (PTA1108B) Sin salida propia conocida y con puerta: directo por la malla, una sola vez (no se duplica nada).
    lanzar(estado.red.sinConexionHasta > Date.now() && Boolean(mallaDisponible()), null);
    if (repetible) return;
    // Se guarda una copia del cuerpo (hasta 8 MB) para repetir en local si no hay red.
    req.on("data", (c) => {
      tam += c.length;
      if (tam <= LIMITE_CUERPO) trozos.push(c);
      if (actual && !actual.destroyed && !actual.writableEnded) actual.write(c);
    });
    req.on("end", () => {
      terminado = true;
      if (actual && !actual.destroyed && !actual.writableEnded) actual.end();
      if (alTerminar) alTerminar();
    });
    req.on("error", () => actual && actual.destroy());
  }

  function sondearWeb() {
    return new Promise((resolve) => {
      const p = moduloWeb.request(new URL("/version.json", cfg.web), { method: "HEAD", agent: agenteWeb, timeout: 3000 }, (r) => {
        r.resume();
        estado.red.ultimaRespuesta = Date.now();
        estado.red.sinConexionHasta = 0;
        resolve();
      });
      p.on("timeout", () => p.destroy(Object.assign(new Error("tiempo"), { code: "ETIMEDOUT" })));
      p.on("error", (e) => {
        marcarSinConexion(e);
        resolve();
      });
      p.end();
    });
  }

  // (PTA1108A) Carga perezosa y opcional de `puerta.cjs` (apagable con STARSEED_PUERTA=0).
  let puertaMod;
  function puertaLocal() {
    if (puertaMod !== undefined) return puertaMod;
    puertaMod = null;
    try {
      const m = require(path.join(__dirname, "puerta.cjs"));
      if (m.habilitada(process.env)) {
        // (VPN1223B) La VPN propia, opcional (STARSEED_VPN=0 la apaga). Sin sus archivos, la puerta sigue igual.
        let crearVpn;
        if (process.env.STARSEED_VPN !== "0") try { crearVpn = require(path.join(__dirname, "vpn.cjs")).crearVpn; } catch {}
        puertaMod = m.crearPuertaLocal({ log, crearVpn });
      }
    } catch {}
    return puertaMod;
  }

  async function manejar(req, res) {
    // (SEG1107A · T11) Primero la guarda: rebinding, otras webs y quien no traiga el pase.
    const decision = G.decidir({ metodo: req.method, url: req.url, cabeceras: req.headers }, { puerto: cfg.puerto, pase: estado.pase });
    if (!decision.pasa) return rechazar(res, decision);
    const ahora = Date.now();
    switch (destino(req.url, cfg, estado.red, ahora, Boolean(mallaDisponible()))) {
      case "salud":
        return json(res, 200, cuerpoSalud(estado, ahora));
      case "entrar": {
        const r = G.entrar(req.url, { pase: estado.pase });
        if (!r.pasa) return rechazar(res, r);
        res.writeHead(r.codigo, r.cabeceras);
        return res.end();
      }
      case "red": {
        if (estadoRed(estado.red, ahora) === "desconocida") await sondearWeb();
        return json(res, 200, { red: estadoRed(estado.red, Date.now()), apiRemota: cfg.apiRemota, web: cfg.web });
      }
      case "migracion": {
        const html = paginaMigracion();
        res.writeHead(200, {
          "content-type": "text/html; charset=utf-8",
          "content-length": Buffer.byteLength(html),
          "cache-control": "no-store",
          "x-content-type-options": "nosniff",
        });
        return res.end(html);
      }
      case "migracion-js": {
        let js;
        try {
          js = fs.readFileSync(path.join(__dirname, ARCHIVO_MIGRACION_JS));
        } catch {
          return json(res, 404, { error: "sin-migracion", mensaje: "Este paquete no trae la migración." });
        }
        res.writeHead(200, { "content-type": "text/javascript; charset=utf-8", "content-length": js.length, "cache-control": "no-store", "x-content-type-options": "nosniff" });
        return res.end(js);
      }
      case "puerta": {
        // (PTA1108A) Solo POST y tras la guarda del pase (arriba). Módulo opcional: sin él, 404.
        const pl = puertaLocal();
        if (!pl) return json(res, 404, { error: "sin-puerta", mensaje: "Este paquete no trae la puerta de internet de la malla." });
        return pl.manejar(req, res);
      }
      case "solo-mac":
        return json(res, 404, { error: "solo-mac", mensaje: "La consola de MetaGenesis vive en la Mac de desarrollo; desde la app se llega a ella por su túnel (/metagenesis)." });
      case "web":
        return aLaWeb(req, res);
      default:
        return alLocal(req, res, null);
    }
  }

  // WebSocket y demás «upgrade»: siempre al Next local, y solo desde la propia ventana (un
  // WebSocket no tiene política de mismo origen: sin esto, cualquier web podría abrir uno).
  function alActualizar(req, socket, cabeza) {
    socket.on("error", () => socket.destroy());
    const decision = G.decidir(
      { metodo: req.method, url: req.url, cabeceras: req.headers, actualizar: true },
      { puerto: cfg.puerto, pase: estado.pase },
    );
    if (!decision.pasa) return rechazarSocket(socket, decision);
    if (!estado.listo) return socket.destroy();
    const s = net.connect({ host: HOST, port: estado.puertoInterno }, () => {
      const lineas = [`${req.method} ${req.url} HTTP/${req.httpVersion}`];
      for (let i = 0; i < req.rawHeaders.length; i += 2) {
        if (String(req.rawHeaders[i]).toLowerCase() === G.CABECERA_INTERNA) continue;
        lineas.push(`${req.rawHeaders[i]}: ${req.rawHeaders[i + 1]}`);
      }
      lineas.push(`${G.CABECERA_INTERNA}: ${estado.testigo}`);
      s.write(lineas.join("\r\n") + "\r\n\r\n");
      if (cabeza && cabeza.length) s.write(cabeza);
      s.pipe(socket);
      socket.pipe(s);
    });
    s.on("error", () => socket.destroy());
    socket.on("error", () => s.destroy());
  }

  return { manejar, alActualizar };
}

async function principal() {
  const cfg = leerConfig(process.env);
  if (!cfg.puerto) {
    console.error("[starseed-arranque] falta STARSEED_PUERTO: este archivo lo lanza la app nativa.");
    if (cfg.enProceso) return; // (AND1107A) en Android, salir sin matar la app (node::Start termina solo)
    process.exit(2);
  }
  const estado = {
    firma: cfg.firma,
    listo: false,
    nextListo: false,
    puertoInterno: null,
    red: { sinConexionHasta: 0, ultimaRespuesta: 0 },
    // (SEG1107A) El pase de la ventana (de Rust), el testigo con el que esta puerta habla con el
    // Next interno (nuevo en cada arranque del proceso) y si el Next interno quedó envuelto.
    pase: "",
    paseResuelto: false,
    testigo: crypto.randomBytes(32).toString("hex"),
    interna: "comprobando",
  };
  // «listo» (lo que espera Rust para llevar la ventana aquí) = Next acepta Y ya se sabe el pase.
  const marcarListo = () => {
    estado.listo = estado.nextListo && estado.paseResuelto;
  };

  // El pase: primera línea de la entrada estándar (Rust). STARSEED_PASE_VENTANA solo para probar a
  // mano; en ambos casos se borra del entorno antes de cargar Next (que no lo vea nadie más).
  const paseEntorno = process.env.STARSEED_PASE_VENTANA;
  delete process.env.STARSEED_PASE_VENTANA;
  // (AND1107A) En Android, la tubería propia del lanzador (Rust la escribe y la cierra antes de
  // node::Start); el número del descriptor no es secreto, pero tampoco lo necesita nadie más.
  delete process.env.STARSEED_ENTRADA_FD;
  let entradaPase = null;
  if (cfg.fdEntrada !== null) {
    try {
      entradaPase = fs.createReadStream(null, { fd: cfg.fdEntrada, autoClose: true });
      entradaPase.on("error", () => {});
    } catch {
      entradaPase = null;
    }
  }
  const pasePrometido = G.paseValido(paseEntorno)
    ? Promise.resolve(paseEntorno)
    : entradaPase
      ? leerPaseDeEntrada(entradaPase, ESPERA_PASE_MS)
      : cfg.enProceso || process.stdin.isTTY
        ? Promise.resolve(null)
        : leerPaseDeEntrada(process.stdin, ESPERA_PASE_MS);
  pasePrometido.then((pase) => {
    if (entradaPase) entradaPase.destroy();
    estado.pase = pase || "";
    estado.paseResuelto = true;
    log(pase ? "pase de la app recibido" : "AVISO: sin pase de la app: /api y los cambios responderán 403 (la app debe mandarlo por la entrada estándar)");
    marcarListo();
  });

  if (cfg.vigiaPadre && !cfg.enProceso && !process.stdin.isTTY) {
    process.stdin.on("end", () => {
      log("la app se cerró: salgo");
      process.exit(0);
    });
    process.stdin.on("error", () => process.exit(0));
    process.stdin.resume();
  }
  if (!cfg.enProceso) for (const s of ["SIGTERM", "SIGINT"]) process.on(s, () => process.exit(0));

  const puerta = crearPuerta(cfg, estado);
  const servidor = http.createServer((req, res) => {
    puerta.manejar(req, res).catch((e) => {
      if (!res.headersSent) json(res, 500, { error: "puerta", mensaje: String(e && e.message ? e.message : e) });
      else res.destroy();
    });
  });
  servidor.on("upgrade", puerta.alActualizar);
  if (cfg.enProceso) {
    // (AND1107A) Nada de process.exit: si algo lo pide, se cierra la puerta (la salud deja de
    // responder y Rust lleva la ventana a la web publicada) y la app sigue viva.
    protegerSalidaEnProceso(
      process,
      () => {
        estado.listo = false;
        try {
          servidor.close();
          if (typeof servidor.closeAllConnections === "function") servidor.closeAllConnections();
        } catch {}
      },
      log,
    );
  }
  servidor.on("error", (e) => {
    console.error("[starseed-arranque] no puedo escuchar en", `${HOST}:${cfg.puerto}`, String(e.code || e));
    process.exit(3);
  });
  await new Promise((r) => servidor.listen(cfg.puerto, HOST, r));
  log(`puerta en http://${HOST}:${cfg.puerto} (web publicada: ${cfg.web}, /api en línea → ${cfg.apiRemota ? "web" : "local"})`);

  estado.puertoInterno = await puertoLibreAlAzar();
  process.env.PORT = String(estado.puertoInterno);
  process.env.HOSTNAME = HOST;
  process.env.NODE_ENV = "production";
  esperarPuerto(estado.puertoInterno, () => {
    estado.nextListo = true;
    marcarListo();
    log(`Next listo en el puerto interno ${estado.puertoInterno}`);
    comprobarInterna(estado.puertoInterno).then((ok) => {
      estado.interna = ok ? "protegida" : "sin-proteger";
      if (ok) log("el Next interno solo atiende a esta puerta");
      else log("AVISO: el Next interno NO quedó envuelto (¿cambió cómo crea su servidor?): su puerto al azar responde sin la guarda");
    });
  });
  // (SEG1107A) Antes de cargar Next: su servidor (127.0.0.1:<interno>) solo atenderá a esta puerta.
  protegerServidoresInternos(http, estado);
  require(path.join(__dirname, "server.js"));
}

module.exports = {
  leerConfig, fdValido, protegerSalidaEnProceso, rutaDe, rutaNormalizada, esSoloMac, destino, paginaMigracion, esErrorDeRed, estadoRed, cabecerasLimpias, cabecerasHaciaWeb,
  adaptarCookie, cabecerasDeVuelta, cuerpoSalud, RUTA_SALUD, RUTA_RED, RUTA_MIGRACION, RUTA_MIGRACION_JS, RUTA_PUERTA,
  RUTAS_SOLO_MAC, RUTAS_SIEMPRE_LOCAL, NOMBRE, LIMITE_CUERPO, protegerServidoresInternos, leerPaseDeEntrada, PROTOCOLO,
  rutaEstaticoNext, buscarEnOtrasCapas, tipoEstatico,
};

if (require.main === module) {
  principal().catch((e) => {
    console.error("[starseed-arranque] fallo al arrancar:", e && e.stack ? e.stack : e);
    process.exit(1);
  });
}
