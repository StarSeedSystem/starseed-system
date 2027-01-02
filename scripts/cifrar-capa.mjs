#!/usr/bin/env node
/**
 * Cifra una capa (o cualquier carpeta) de un disco, una USB o un nodo con el
 * mismo formato y las mismas llaves que los cerebros (CIF1224A).
 *
 *   node scripts/cifrar-capa.mjs cifrar    <carpeta> <carpeta-cifrada>
 *   node scripts/cifrar-capa.mjs comprobar <carpeta-cifrada>
 *   node scripts/cifrar-capa.mjs abrir     <carpeta-cifrada> <carpeta-nueva>
 *
 * La contraseña se pide sin mostrarla. Para un servicio: `--variable NOMBRE`
 * (el NOMBRE de una variable de entorno, nunca la contraseña en la orden).
 * Nunca borra ni cambia los originales. Los nombres, tamaños y fechas de los
 * archivos quedan a la vista. Contrato: architecture/cifrado-cerebros-1224.md.
 */
import { constants } from "node:fs";
import { access, lstat, mkdir, open, readFile, readdir, rename, rm, stat, utimes, writeFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import {
  SELLO, TROZO, abrirLlave, cabeceraArchivo, cifrarTrozo, claveDeArchivo, crearLlave, deBase64, descifrarTrozo,
  leerCabeceraArchivo, leerLlavero, problemaContrasena,
} from "../src/lib/cifrado/nucleo.mjs";

export const FICHA = path.join(".starseed", "capa-cifrada.json");
export const SUFIJO = ".cifrado";

class Fallo extends Error {}

const existe = (r) => access(r, constants.F_OK).then(() => true, () => false);

/** Archivos normales de la carpeta (rutas relativas) y lo que se salta: enlaces y especiales. */
async function recorrer(raiz, rel = "", out = { archivos: [], saltados: [] }) {
  for (const e of await readdir(path.join(raiz, rel), { withFileTypes: true })) {
    const r = path.join(rel, e.name);
    if (e.isDirectory()) await recorrer(raiz, r, out);
    else if (e.isFile()) out.archivos.push(r);
    else out.saltados.push(r);
  }
  return out;
}

/** Lee exactamente `n` bytes desde `pos` (o menos si se acaba el archivo). */
async function leer(fd, n, pos) {
  const b = new Uint8Array(n);
  let hechos = 0;
  while (hechos < n) {
    const { bytesRead } = await fd.read(b, hechos, n - hechos, pos + hechos);
    if (bytesRead === 0) break;
    hechos += bytesRead;
  }
  return b.subarray(0, hechos);
}

async function escribirTodo(fd, datos) {
  let hechos = 0;
  while (hechos < datos.length) hechos += (await fd.write(datos, hechos, datos.length - hechos)).bytesWritten;
}

/**
 * Escribe en un temporal y solo al final le pone su nombre: nunca queda un archivo a medias.
 * La fecha va en milisegundos con decimales (`mtimeMs`): un `Date` redondea, y un original guardado en el último medio
 * milisegundo de un segundo quedaba con la fecha del segundo siguiente y se volvía a cifrar cada vez (RON0101A).
 */
async function conTemporal(destino, fechaMs, escribir) {
  await mkdir(path.dirname(destino), { recursive: true });
  const tmp = `${destino}.parte`;
  const fd = await open(tmp, "w", 0o600);
  try {
    await escribir(fd);
    await fd.sync();
    await fd.close();
    await utimes(tmp, fechaMs / 1000, fechaMs / 1000);
    await rename(tmp, destino);
  } catch (e) {
    await fd.close().catch(() => undefined);
    await rm(tmp, { force: true });
    throw e;
  }
}

async function cifrarArchivo(origen, destino, llavero, bytes) {
  const antes = await stat(origen);
  const { cabecera, sal } = cabeceraArchivo(llavero);
  const clave = await claveDeArchivo(bytes, sal, llavero.llave);
  const fd = await open(origen, "r");
  try {
    await conTemporal(destino, antes.mtimeMs, async (salida) => {
      await escribirTodo(salida, cabecera);
      const trozos = Math.max(1, Math.ceil(antes.size / TROZO));
      let leidos = 0;
      for (let i = 0; i < trozos; i++) {
        const t = await leer(fd, Math.min(TROZO, antes.size - i * TROZO), i * TROZO);
        leidos += t.length;
        await escribirTodo(salida, await cifrarTrozo(clave, t, i, i === trozos - 1));
      }
      const despues = await stat(origen);
      if (leidos !== antes.size || despues.size !== antes.size || despues.mtimeMs !== antes.mtimeMs) throw new Fallo("cambió mientras se cifraba");
    });
  } finally {
    await fd.close();
  }
}

/** Abre un archivo cifrado; sin `destino` solo comprueba que está entero. */
async function abrirArchivo(origen, destino, llave, bytes) {
  const info = await stat(origen);
  const fd = await open(origen, "r");
  try {
    const c = leerCabeceraArchivo(await leer(fd, 64 * 1024, 0));
    if (!c) throw new Fallo("no es un archivo cifrado de StarSeed");
    if (c.cabecera.llave !== llave) throw new Fallo("es de otra llave");
    const clave = await claveDeArchivo(bytes, deBase64(c.cabecera.sal), llave);
    const paso = c.cabecera.trozo + SELLO;
    const trozos = Math.ceil((info.size - c.largo) / paso);
    if (trozos < 1) throw new Fallo("está cortado");
    const recorrerTrozos = async (salida) => {
      for (let i = 0; i < trozos; i++) {
        const t = await leer(fd, Math.min(paso, info.size - c.largo - i * paso), c.largo + i * paso);
        let claro;
        try {
          claro = await descifrarTrozo(clave, t, i, i === trozos - 1);
        } catch {
          throw new Fallo("está dañado, cortado o cambiado");
        }
        if (salida) await escribirTodo(salida, claro);
      }
    };
    if (destino) await conTemporal(destino, info.mtimeMs, recorrerTrozos);
    else await recorrerTrozos(null);
  } finally {
    await fd.close();
  }
}

async function leerFicha(carpeta) {
  let ficha;
  try {
    ficha = leerLlavero(JSON.parse(await readFile(path.join(carpeta, FICHA), "utf8")));
  } catch {
    ficha = null;
  }
  return ficha;
}

const dentro = (hijo, padre) => { const r = path.relative(padre, hijo); return !r.startsWith("..") && !path.isAbsolute(r); };

async function carpetasSeparadas(origen, destino) {
  if (!(await stat(origen).catch(() => null))?.isDirectory()) throw new Fallo(`No existe la carpeta ${origen}`);
  if (dentro(destino, origen) || dentro(origen, destino)) throw new Fallo("Las dos carpetas no pueden estar una dentro de la otra.");
  if ((await existe(destino)) && !(await lstat(destino)).isDirectory()) throw new Fallo(`${destino} no es una carpeta.`);
}

async function porCada(rutas, hacer) {
  const fallos = [];
  for (const r of rutas) {
    try {
      await hacer(r);
    } catch (e) {
      fallos.push(`${r}: ${e instanceof Fallo ? e.message : (e.code ?? "error")}`);
    }
  }
  return fallos;
}

/** `opciones.vueltas` existe solo para que las pruebas no tarden. */
export async function cifrarCapa(origen, destino, secreto, opciones = {}) {
  [origen, destino] = [path.resolve(origen), path.resolve(destino)];
  await carpetasSeparadas(origen, destino);
  let llavero = await leerFicha(destino);
  let bytes;
  let codigo = null;
  if (llavero) {
    bytes = await abrirLlave(llavero, secreto);
    if (!bytes) throw new Fallo("La contraseña no es la de esa capa cifrada.");
  } else {
    if ((await existe(destino)) && (await readdir(destino)).length > 0) throw new Fallo("La carpeta de destino no está vacía y no es una capa cifrada.");
    const problema = problemaContrasena(secreto);
    if (problema) throw new Fallo(problema);
    const nueva = await crearLlave(secreto, opciones.vueltas);
    ({ bytes, codigo } = nueva);
    llavero = { llave: nueva.llave, sobres: nueva.sobres };
    await mkdir(path.join(destino, ".starseed"), { recursive: true });
    await writeFile(path.join(destino, FICHA), `${JSON.stringify({ v: 1, tipo: "starseed-capa-cifrada", ...llavero }, null, 2)}\n`, { flag: "wx" });
    await opciones.alCrearCodigo?.(codigo);
  }
  const { archivos, saltados } = await recorrer(origen);
  let hechos = 0;
  let iguales = 0;
  const fallos = await porCada(archivos, async (r) => {
    const de = path.join(origen, r);
    const a = path.join(destino, r + SUFIJO);
    const [s, d] = [await stat(de), await stat(a).catch(() => null)];
    if (d && Math.trunc(d.mtimeMs / 1000) === Math.trunc(s.mtimeMs / 1000) && d.size - s.size === (await sobrecosto(a, s.size))) { iguales++; return; }
    await cifrarArchivo(de, a, llavero, bytes);
    hechos++;
  });
  const vivos = new Set(archivos.map((r) => r + SUFIJO));
  const sobran = (await recorrer(destino)).archivos.filter((r) => r.endsWith(SUFIJO) && !vivos.has(r));
  return { hechos, iguales, saltados, sobran, fallos, codigo };
}

/** Lo que ocupan de más la cabecera y los sellos de un archivo ya cifrado. */
async function sobrecosto(cifrado, tamano) {
  const fd = await open(cifrado, "r");
  try {
    const c = leerCabeceraArchivo(await leer(fd, 64 * 1024, 0));
    return c ? c.largo + Math.max(1, Math.ceil(tamano / c.cabecera.trozo)) * SELLO : -1;
  } finally {
    await fd.close();
  }
}

async function llaveDe(carpeta, secreto) {
  const llavero = await leerFicha(carpeta);
  if (!llavero) throw new Fallo(`${carpeta} no es una capa cifrada (falta ${FICHA}).`);
  const bytes = await abrirLlave(llavero, secreto);
  if (!bytes) throw new Fallo("La contraseña o el código no es correcto.");
  return { llave: llavero.llave, bytes };
}

const cifrados = async (carpeta) => (await recorrer(carpeta)).archivos.filter((r) => r.endsWith(SUFIJO));

export async function comprobarCapa(carpeta, secreto) {
  carpeta = path.resolve(carpeta);
  const { llave, bytes } = await llaveDe(carpeta, secreto);
  const rutas = await cifrados(carpeta);
  const fallos = await porCada(rutas, (r) => abrirArchivo(path.join(carpeta, r), null, llave, bytes));
  return { hechos: rutas.length - fallos.length, fallos };
}

export async function abrirCapa(carpeta, destino, secreto) {
  [carpeta, destino] = [path.resolve(carpeta), path.resolve(destino)];
  await carpetasSeparadas(carpeta, destino);
  const { llave, bytes } = await llaveDe(carpeta, secreto);
  if ((await existe(destino)) && (await readdir(destino)).length > 0) throw new Fallo("La carpeta de destino no está vacía.");
  const rutas = await cifrados(carpeta);
  const fallos = await porCada(rutas, (r) => abrirArchivo(path.join(carpeta, r), path.join(destino, r.slice(0, -SUFIJO.length)), llave, bytes));
  return { hechos: rutas.length - fallos.length, fallos };
}

/* ── Terminal ──────────────────────────────────────────────────────────── */

function pedirOculto(texto) {
  const { stdin, stderr } = process;
  if (!stdin.isTTY) throw new Fallo("Hace falta una terminal para escribir la contraseña, o usa --variable NOMBRE.");
  return new Promise((ok, mal) => {
    let v = "";
    stderr.write(texto);
    stdin.setRawMode(true);
    stdin.setEncoding("utf8");
    stdin.resume();
    const acabar = () => { stdin.setRawMode(false); stdin.pause(); stdin.off("data", oir); stderr.write("\n"); };
    const oir = (d) => {
      for (const ch of d) {
        if (ch === "\r" || ch === "\n") { acabar(); return ok(v); }
        if (ch === "\u0003") { acabar(); return mal(new Fallo("Cancelado.")); }
        if (ch === "\u007f" || ch === "\b") v = [...v].slice(0, -1).join("");
        else if (ch >= " ") v += ch;
      }
    };
    stdin.on("data", oir);
  });
}

async function principal(args) {
  const i = args.indexOf("--variable");
  const variable = i >= 0 ? args.splice(i, 2)[1] : null;
  const [orden, a, b] = args;
  if (!a || !["cifrar", "comprobar", "abrir"].includes(orden) || (orden !== "comprobar" && !b)) {
    throw new Fallo("Uso: cifrar-capa.mjs cifrar <carpeta> <cifrada> · comprobar <cifrada> · abrir <cifrada> <carpeta-nueva>  [--variable NOMBRE]");
  }
  const nueva = orden === "cifrar" && !(await leerFicha(path.resolve(b)));
  // El código se enseña una sola vez: sin nadie delante se perdería (o acabaría en un registro).
  if (nueva && !process.stderr.isTTY) throw new Fallo("La primera vez hazlo en una terminal: hay que apuntar el código de recuperación.");
  let secreto;
  if (variable) {
    secreto = process.env[variable];
    if (!secreto) throw new Fallo(`La variable ${variable} no está puesta.`);
  } else {
    secreto = await pedirOculto(nueva ? "Contraseña nueva (12 caracteres o más): " : "Contraseña o código de recuperación: ");
    if (nueva && secreto !== (await pedirOculto("Repítela: "))) throw new Fallo("No coinciden.");
  }
  const r = orden === "cifrar"
    ? await cifrarCapa(a, b, secreto, {
        alCrearCodigo: (c) => process.stderr.write(`\nCódigo de recuperación (solo se enseña ahora, apúntalo fuera de este disco):\n\n  ${c}\n\nSin la contraseña y sin este código, nadie puede recuperar los archivos.\n\n`),
      })
    : orden === "comprobar" ? await comprobarCapa(a, secreto) : await abrirCapa(a, b, secreto);

  console.log(`${r.hechos} archivo(s) ${{ cifrar: "cifrados", comprobar: "comprobados, enteros", abrir: "abiertos" }[orden]}${r.iguales ? `, ${r.iguales} sin cambios` : ""}.`);
  if (r.saltados?.length) console.log(`Saltados (enlaces o especiales): ${r.saltados.join(", ")}`);
  if (r.sobran?.length) console.log(`Ya no están en el original y siguen en la copia cifrada: ${r.sobran.join(", ")}`);
  for (const f of r.fallos) console.error(`FALLO ${f}`);
  if (orden === "cifrar") console.log("Los originales siguen donde estaban, sin cifrar.");
  return r.fallos.length ? 1 : 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  principal(process.argv.slice(2)).then(
    (rc) => { process.exitCode = rc; },
    (e) => { console.error(e instanceof Fallo ? e.message : e); process.exitCode = 1; },
  );
}
