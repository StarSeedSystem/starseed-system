/**
 * Nodo de relevo Reticulum para los servidores propios (DSM1222F · 2026-12-22).
 * ═══════════════════════════════════════════════════════════════════════════
 * Reenvía paquetes cifrados entre quienes se conectan por WebSocket (navegadores) y por TCP (otros
 * nodos). No tiene destinos propios: no puede leer lo que pasa. Solo escucha en este aparato salvo que
 * se indique otra dirección. Uso: LEEME.md.
 */
import { realpathSync } from "node:fs";
import { chmod, mkdir, rename, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

/** Lee la configuración del entorno. Lanza un error claro si un valor no sirve. */
export function leerConfig(env = process.env) {
  const numero = (nombre, defecto, min, max) => {
    const n = Number(env[nombre] || defecto);
    if (!Number.isInteger(n) || n < min || n > max) throw new Error(`${nombre} debe ser un entero entre ${min} y ${max}`);
    return n;
  };
  const c = {
    direccion: env.STARSEED_RETICULUM_DIRECCION || "127.0.0.1",
    puertoWs: numero("STARSEED_RETICULUM_PUERTO_WS", 4280, 1, 65535),
    puertoTcp: numero("STARSEED_RETICULUM_PUERTO_TCP", 4242, 1, 65535),
    carpeta: env.STARSEED_RETICULUM_CARPETA || join(homedir(), ".starseed", "reticulum"),
    cadaS: numero("STARSEED_RETICULUM_ESTADO_S", 30, 1, 3600),
  };
  if (c.puertoWs === c.puertoTcp) throw new Error("WebSocket y TCP necesitan puertos distintos");
  return c;
}

/**
 * Resumen que se puede enseñar: solo totales por tipo de entrada. Se deja fuera todo lo que señala a
 * alguien: destinos, identidades, direcciones IP, nombres de interfaz y el detalle de los fallos.
 */
export function resumirEstado(foto, vida) {
  const entradas = {};
  for (const i of foto?.interfaces ?? []) {
    const e = (entradas[i.kind ?? "otra"] ??= { total: 0, conectadas: 0 });
    e.total++;
    e.conectadas += i.health === "Connected" ? 1 : 0;
  }
  const r = foto?.runtime;
  return {
    actualizado: new Date().toISOString(), vida,
    segundosEncendido: Math.round((r?.uptimeMillis ?? 0) / 1000),
    entradas,
    rutas: r?.routeCount ?? 0, enlacesEnTransito: r?.transportedLinkCount ?? 0,
    bytesRecibidos: Number(r?.rxBytes ?? 0), bytesEnviados: Number(r?.txBytes ?? 0),
  };
}

/** Hay que leer los avisos aunque no se usen: si se llenan, el motor se para. No se anota ninguno. */
async function vaciar(carril) {
  for await (const _ of carril.data);
}

/** Arranca el nodo. Devuelve cómo pararlo y una promesa que se cumple si el motor cae solo. */
export async function arrancarNodo(config) {
  const { Prns, Tag } = await import("personal-rns");
  await mkdir(config.carpeta, { recursive: true, mode: 0o700 });
  const identidad = join(config.carpeta, "identidad");
  // Si el archivo ya existe con permisos abiertos, se cierran antes de usarlo.
  await chmod(identidad, 0o600).catch((e) => (e.code === "ENOENT" ? null : Promise.reject(e)));
  const { tag, data: nodo } = await Prns.create({ identity: Tag("LoadOrCreate", { path: identidad }), role: "Transport" });
  if (tag !== "Ready") throw new Error(`el motor no arrancó: ${tag} ${nodo?.detail ?? ""}`);
  const estado = join(config.carpeta, "estado.json");
  const anotar = async (vida, foto) => {
    await writeFile(`${estado}.tmp`, `${JSON.stringify(resumirEstado(foto, vida), null, 2)}\n`, { mode: 0o600 });
    await rename(`${estado}.tmp`, estado);
  };
  try {
    await chmod(identidad, 0o600);
    const avisos = [vaciar(nodo.claimEvents()), vaciar(nodo.claimDiagnostics())];
    const entradas = [
      Tag("WebSocketServer", { bind: `${config.direccion}:${config.puertoWs}`, framing: "Auto" }),
      Tag("TcpServer", { bind: `${config.direccion}:${config.puertoTcp}`, bitrate: Tag("Auto") }),
    ];
    for (const entrada of entradas) {
      const r = await nodo.attachInterface(entrada);
      if (r.tag !== "Succeeded") throw new Error(`${entrada.tag} no abrió ${entrada.data.bind}: ${r.data.tag} ${r.data.data?.detail ?? ""}`);
    }
    await anotar("encendido", await nodo.snapshot());
    let pidieronParar = false;
    let anotando = Promise.resolve();
    const reloj = setInterval(() => {
      anotando = nodo.snapshot().then((f) => anotar("encendido", f)).catch((e) => console.error(`No se pudo anotar el estado: ${e.message}`));
    }, config.cadaS * 1000);
    const caida = Promise.allSettled(avisos).then(async () => {
      clearInterval(reloj);
      if (!pidieronParar) await anotando.then(() => anotar("caído", null));
      return !pidieronParar;
    });
    const parar = async () => {
      pidieronParar = true;
      clearInterval(reloj);
      await anotando; // que una anotación a medias no pise el «apagado»
      await nodo.stop();
      await anotar("apagado", null);
    };
    return { parar, caida, estado };
  } catch (e) {
    await nodo.stop();
    throw e;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  try {
    const c = leerConfig();
    const nodo = await arrancarNodo(c);
    console.log(`Nodo de relevo en ${c.direccion}: WebSocket ${c.puertoWs}, TCP ${c.puertoTcp}. Estado: ${nodo.estado}`);
    for (const s of ["SIGINT", "SIGTERM"]) process.once(s, () => void nodo.parar().then(() => process.exit(0)));
    if (await nodo.caida) throw new Error("el motor se paró solo");
  } catch (e) {
    const falta = e.code === "ERR_MODULE_NOT_FOUND" ? " Instala el motor como dice LEEME.md." : "";
    console.error(`Nodo de relevo: ${e.message}.${falta}`);
    process.exit(1);
  }
}
