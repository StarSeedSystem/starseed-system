/**
 * NÚCLEO DEL CIFRADO OPCIONAL · formato «STARSEED-CIFRADO 1» (CIF1224A).
 * ============================================================================
 * Contrato: architecture/cifrado-cerebros-1224.md. Es UN solo formato para las
 * memorias de los cerebros (dentro del OS) y para las carpetas de una capa en
 * un disco (`scripts/cifrar-capa.mjs`). Va en JavaScript puro, sin dependencias
 * ni `node:*`, porque lo cargan el navegador y Node tal cual.
 *
 * · Cada cerebro o capa tiene una llave aleatoria de 256 bits. La llave no se
 *   guarda en claro: viaja envuelta en dos «sobres», uno que abre la contraseña
 *   y otro que abre el código de recuperación.
 * · Los sobres van DENTRO de cada archivo cifrado: una copia suelta en Drive o
 *   en una USB se puede abrir sin StarSeed, con la contraseña y este archivo.
 * · Perder la contraseña Y el código es perder el contenido: no hay otra puerta.
 */

/**
 * @typedef {Uint8Array<ArrayBuffer>} Bytes
 * @typedef {"contrasena" | "recuperacion"} TipoSobre
 * @typedef {{ tipo: TipoSobre, sal: string, vueltas: number, iv: string, datos: string }} Sobre
 * @typedef {{ llave: string, sobres: Sobre[] }} Llavero
 * @typedef {Llavero & { alg: string, iv: string }} CabeceraTexto
 * @typedef {Llavero & { alg: string, sal: string, trozo: number }} CabeceraArchivo
 */

export const MARCA_TEXTO = "STARSEED-CIFRADO 1";
export const MARCA_ARCHIVO = "STARSEED-CIFRADO-ARCHIVO 1";
export const ALGORITMO = "AES-256-GCM";
/** Vueltas de PBKDF2-SHA-256: recomendación de OWASP para derivar de una contraseña. */
export const VUELTAS = 600_000;
/** Límites al LEER: una cabecera manipulada no puede bajar el coste ni colgar el aparato. */
const VUELTAS_MIN = 100_000;
const VUELTAS_MAX = 5_000_000;
export const LARGO_MINIMO = 12;
/** Tamaño de cada trozo al cifrar archivos grandes (1 MiB). */
export const TROZO = 1024 * 1024;
const TROZO_MAX = 16 * 1024 * 1024;
/** Lo que AES-GCM añade a cada trozo. */
export const SELLO = 16;

const codificador = new TextEncoder();
const ALFABETO = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

/** @param {string} texto @returns {Bytes} */
const aBytes = (texto) => /** @type {Bytes} */ (codificador.encode(texto));

/** @param {number} n @returns {Bytes} */
function azar(n) {
  return /** @type {Bytes} */ (crypto.getRandomValues(new Uint8Array(n)));
}

/** @param {Uint8Array} bytes @returns {string} */
export function aBase64(bytes) {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

/** @param {string} texto @returns {Bytes} */
export function deBase64(texto) {
  const s = atob(texto);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

/** ¿Este entorno puede cifrar? (el navegador solo lo permite en páginas seguras). */
export function hayCifrado() {
  return typeof crypto !== "undefined" && !!crypto.subtle && typeof crypto.getRandomValues === "function";
}

/* ── Contraseña y código de recuperación ───────────────────────────────── */

/** Motivo por el que una contraseña no sirve, o null si sirve. @param {string} c @returns {string | null} */
export function problemaContrasena(c) {
  const limpia = String(c ?? "").normalize("NFKC");
  if ([...limpia].length < LARGO_MINIMO) return `Usa al menos ${LARGO_MINIMO} caracteres; una frase de varias palabras es lo más fácil de recordar.`;
  if (new Set(limpia).size < 5) return "Es demasiado repetitiva.";
  return null;
}

/** Código de recuperación: 160 bits al azar en ocho grupos de cuatro. @returns {string} */
export function nuevoCodigo() {
  const letras = Array.from(azar(32), (b) => ALFABETO[b & 31]).join("");
  return /** @type {string[]} */ (letras.match(/.{4}/g)).join("-");
}

/** Acepta minúsculas, espacios y las confusiones típicas (O/0, I/L/1). @param {string} c @returns {string} */
export function normalizarCodigo(c) {
  return String(c ?? "").toUpperCase().replace(/O/g, "0").replace(/[IL]/g, "1").replace(/[^0-9A-Z]/g, "");
}

/** @param {TipoSobre} tipo @param {string} secreto */
const limpiarSecreto = (tipo, secreto) => (tipo === "recuperacion" ? normalizarCodigo(secreto) : String(secreto).normalize("NFKC"));

/** @param {string} secreto @param {Bytes} sal @param {number} vueltas @returns {Promise<CryptoKey>} */
async function derivar(secreto, sal, vueltas) {
  const base = await crypto.subtle.importKey("raw", aBytes(secreto), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", hash: "SHA-256", salt: sal, iterations: vueltas },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

/** @param {string} llave @param {TipoSobre} tipo */
const datosSobre = (llave, tipo) => aBytes(`starseed-cifrado|1|sobre|${llave}|${tipo}`);

/**
 * Envuelve la llave con un secreto.
 * @param {Bytes} bytes @param {string} llave @param {TipoSobre} tipo @param {string} secreto @param {number} [vueltas]
 * @returns {Promise<Sobre>}
 */
export async function hacerSobre(bytes, llave, tipo, secreto, vueltas = VUELTAS) {
  const sal = azar(16);
  const iv = azar(12);
  const clave = await derivar(limpiarSecreto(tipo, secreto), sal, vueltas);
  const datos = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: datosSobre(llave, tipo) }, clave, bytes);
  return { tipo, sal: aBase64(sal), vueltas, iv: aBase64(iv), datos: aBase64(new Uint8Array(datos)) };
}

/** @param {unknown} s @returns {s is Sobre} */
function esSobre(s) {
  if (!s || typeof s !== "object") return false;
  const o = /** @type {Record<string, unknown>} */ (s);
  return (
    (o.tipo === "contrasena" || o.tipo === "recuperacion") &&
    typeof o.sal === "string" && typeof o.iv === "string" && typeof o.datos === "string" &&
    typeof o.vueltas === "number" && Number.isInteger(o.vueltas) && o.vueltas >= VUELTAS_MIN && o.vueltas <= VUELTAS_MAX
  );
}

/** Valida `{ llave, sobres }` venga de donde venga. @param {unknown} x @returns {Llavero | null} */
export function leerLlavero(x) {
  if (!x || typeof x !== "object") return null;
  const o = /** @type {Record<string, unknown>} */ (x);
  if (typeof o.llave !== "string" || !/^[0-9a-f]{32}$/.test(o.llave) || !Array.isArray(o.sobres)) return null;
  // Campos siempre en el mismo orden: Postgres (jsonb) los reordena y así dos llaveros iguales se comparan igual.
  const sobres = o.sobres.filter(esSobre).slice(0, 4).map((s) => ({ tipo: s.tipo, sal: s.sal, vueltas: s.vueltas, iv: s.iv, datos: s.datos }));
  return sobres.length ? { llave: o.llave, sobres } : null;
}

/**
 * Abre la llave con la contraseña o con el código de recuperación.
 * @param {Llavero} llavero @param {string} secreto @returns {Promise<Bytes | null>} null si el secreto no es el suyo.
 */
export async function abrirLlave(llavero, secreto) {
  for (const s of llavero.sobres) {
    if (s.tipo === "recuperacion" && normalizarCodigo(secreto).length !== 32) continue;
    try {
      const clave = await derivar(limpiarSecreto(s.tipo, secreto), deBase64(s.sal), s.vueltas);
      const bytes = await crypto.subtle.decrypt(
        { name: "AES-GCM", iv: deBase64(s.iv), additionalData: datosSobre(llavero.llave, s.tipo) },
        clave,
        deBase64(s.datos),
      );
      if (bytes.byteLength === 32) return new Uint8Array(bytes);
    } catch {
      /* no es el secreto de este sobre */
    }
  }
  return null;
}

/**
 * Llave nueva con sus dos sobres. El código se devuelve UNA vez: no queda guardado.
 * @param {string} contrasena @param {number} [vueltas]
 * @returns {Promise<Llavero & { bytes: Bytes, codigo: string }>}
 */
export async function crearLlave(contrasena, vueltas = VUELTAS) {
  const problema = problemaContrasena(contrasena);
  if (problema) throw new Error(problema);
  const bytes = azar(32);
  const llave = Array.from(azar(16), (b) => b.toString(16).padStart(2, "0")).join("");
  const codigo = nuevoCodigo();
  const sobres = [
    await hacerSobre(bytes, llave, "contrasena", contrasena, vueltas),
    await hacerSobre(bytes, llave, "recuperacion", codigo, vueltas),
  ];
  return { llave, sobres, bytes, codigo };
}

/** @param {Bytes} bytes @returns {Promise<CryptoKey>} Clave NO extraíble: se usa, pero no se puede leer. */
export function importarClave(bytes) {
  return crypto.subtle.importKey("raw", bytes, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
}

/* ── Texto (memorias) ──────────────────────────────────────────────────── */

/** ¿Este texto está cifrado con este formato? @param {unknown} texto @returns {texto is string} */
export function esCifrado(texto) {
  return typeof texto === "string" && texto.startsWith(`${MARCA_TEXTO}\n`) && leerCabecera(texto) !== null;
}

/** @param {string} texto */
function partir(texto) {
  const a = texto.indexOf("\n");
  const b = texto.indexOf("\n", a + 1);
  return a < 0 || b < 0 ? null : { cabecera: texto.slice(a + 1, b), cuerpo: texto.slice(b + 1) };
}

/** Cabecera de un texto cifrado (sin abrirlo), o null. @param {string} texto @returns {CabeceraTexto | null} */
export function leerCabecera(texto) {
  if (typeof texto !== "string" || !texto.startsWith(`${MARCA_TEXTO}\n`)) return null;
  const p = partir(texto);
  if (!p) return null;
  try {
    const c = JSON.parse(p.cabecera);
    const llavero = leerLlavero(c);
    if (!llavero || c.alg !== ALGORITMO || typeof c.iv !== "string") return null;
    return { ...llavero, alg: ALGORITMO, iv: c.iv };
  } catch {
    return null;
  }
}

/** @param {string} llave */
const datosTexto = (llave) => aBytes(`starseed-cifrado|1|texto|${llave}`);

/** @param {CryptoKey} clave @param {Llavero} llavero @param {string} texto @returns {Promise<string>} */
export async function cifrarTexto(clave, llavero, texto) {
  const iv = azar(12);
  const datos = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: datosTexto(llavero.llave) }, clave, aBytes(texto));
  const cabecera = JSON.stringify({ llave: llavero.llave, alg: ALGORITMO, iv: aBase64(iv), sobres: llavero.sobres });
  return `${MARCA_TEXTO}\n${cabecera}\n${aBase64(new Uint8Array(datos))}\n`;
}

/** Lanza si la clave no es la suya o el contenido está dañado. @param {CryptoKey} clave @param {string} texto @returns {Promise<string>} */
export async function descifrarTexto(clave, texto) {
  const c = leerCabecera(texto);
  const p = partir(texto);
  if (!c || !p) throw new Error("No es un texto cifrado de StarSeed.");
  const claro = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: deBase64(c.iv), additionalData: datosTexto(c.llave) },
    clave,
    deBase64(p.cuerpo.trim()),
  );
  return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(claro);
}

/** El mismo texto cifrado con otros sobres (al cambiar la contraseña). @param {string} texto @param {Sobre[]} sobres @returns {string} */
export function conSobres(texto, sobres) {
  const c = leerCabecera(texto);
  const p = partir(texto);
  if (!c || !p) return texto;
  return `${MARCA_TEXTO}\n${JSON.stringify({ llave: c.llave, alg: c.alg, iv: c.iv, sobres })}\n${p.cuerpo}`;
}

/* ── Archivos por trozos (carpetas de una capa) ─────────────────────────── */

/** @param {Bytes} bytes @param {Bytes} sal @param {string} llave @returns {Promise<CryptoKey>} Clave propia de cada archivo. */
export async function claveDeArchivo(bytes, sal, llave) {
  const base = await crypto.subtle.importKey("raw", bytes, "HKDF", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "HKDF", hash: "SHA-256", salt: sal, info: aBytes(`starseed-cifrado|1|archivo|${llave}`) },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

/** Contador del trozo + marca de último: cambiar el orden o cortar el archivo se detecta. @param {number} i @param {boolean} ultimo @returns {Bytes} */
function ivTrozo(i, ultimo) {
  const iv = new Uint8Array(12);
  new DataView(iv.buffer).setUint32(7, i);
  iv[11] = ultimo ? 1 : 0;
  return iv;
}

/** @param {Llavero} llavero @returns {{ cabecera: Bytes, sal: Bytes }} */
export function cabeceraArchivo(llavero) {
  const sal = azar(32);
  const json = JSON.stringify({ llave: llavero.llave, alg: ALGORITMO, sal: aBase64(sal), trozo: TROZO, sobres: llavero.sobres });
  return { cabecera: aBytes(`${MARCA_ARCHIVO}\n${json}\n`), sal };
}

/** Lee la cabecera desde los primeros bytes de un archivo. @param {Uint8Array} inicio @returns {{ cabecera: CabeceraArchivo, largo: number } | null} */
export function leerCabeceraArchivo(inicio) {
  const marca = aBytes(`${MARCA_ARCHIVO}\n`);
  if (inicio.length < marca.length || marca.some((b, i) => inicio[i] !== b)) return null;
  const fin = inicio.indexOf(10, marca.length);
  if (fin < 0) return null;
  try {
    const c = JSON.parse(new TextDecoder().decode(inicio.subarray(marca.length, fin)));
    const llavero = leerLlavero(c);
    if (!llavero || c.alg !== ALGORITMO || typeof c.sal !== "string") return null;
    if (!Number.isInteger(c.trozo) || c.trozo < 1 || c.trozo > TROZO_MAX) return null;
    return { cabecera: { ...llavero, alg: ALGORITMO, sal: c.sal, trozo: c.trozo }, largo: fin + 1 };
  } catch {
    return null;
  }
}

/** @param {CryptoKey} clave @param {Bytes} trozo @param {number} i @param {boolean} ultimo @returns {Promise<Bytes>} */
export async function cifrarTrozo(clave, trozo, i, ultimo) {
  return new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: ivTrozo(i, ultimo) }, clave, trozo));
}

/** @param {CryptoKey} clave @param {Bytes} trozo @param {number} i @param {boolean} ultimo @returns {Promise<Bytes>} */
export async function descifrarTrozo(clave, trozo, i, ultimo) {
  return new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: ivTrozo(i, ultimo) }, clave, trozo));
}
