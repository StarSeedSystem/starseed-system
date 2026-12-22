/**
 * Prueba MANUAL con Reticulum oficial (DSM1222G): `node prueba-oficial.mjs [versión…]`. Uso: COMPATIBILIDAD.md.
 * Instala cada versión en una carpeta temporal y la pone de nodo intermedio. Primero cruzan el nodo dos
 * extremos oficiales (el control) y después dos de nuestro motor. Sin el control no se culpa a nadie.
 */
import { execFileSync, spawn } from "node:child_process";
import { randomBytes, randomInt } from "node:crypto";
import { once } from "node:events";
import { realpathSync } from "node:fs";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as pausa } from "node:timers/promises";
import { fileURLToPath, pathToFileURL } from "node:url";

const PLAZO_MS = 60_000;

export function versionesPedidas(args) {
  for (const v of args) if (!/^(\d+(\.\d+){1,3}|ultima)$/.test(v)) throw new Error(`«${v}» no es una versión`);
  return args.length ? args : ["1.5.4", "1.5.7", "1.6.0", "ultima"];
}

export function decidir(control, nuestro) {
  if (nuestro.ok) return control.ok ? "compatible" : "compatible (el control falló)";
  return control.ok ? "incompatible" : "no concluyente";
}

/** Final del registro, sin las carpetas personales. */
export function limpiar(texto, carpetas, lineas = 25) {
  return carpetas.reduce((t, c) => t.replaceAll(c, "…"), texto).trimEnd().split("\n").slice(-lineas).join("\n");
}

/** Configuración de Reticulum. Sin `share_instance = No`, los extremos hablarían entre sí sin pasar por el nodo. */
export function configurar(papel, puerto) {
  const [reenvia, tipo, host, port] = papel === "nodo" ? ["Yes", "Server", "listen_ip", "listen_port"] : ["No", "Client", "target_host", "target_port"];
  return `[reticulum]\nenable_transport = ${reenvia}\nshare_instance = No\n[logging]\nloglevel = 6\n[interfaces]\n[[Prueba]]
type = TCP${tipo}Interface\nenabled = yes\n${host} = 127.0.0.1\n${port} = ${puerto}\n`;
}

/** Un intento con un nodo oficial recién creado. `cruzar` devuelve los saltos o lanza el motivo del fallo. */
async function intentar(python, base, cruzar) {
  const puerto = randomInt(20_000, 60_000), dato = randomBytes(64), vivos = [];
  const abrir = async (modo, ...resto) => {
    const carpeta = await mkdtemp(join(base, `${modo}-`));
    await writeFile(join(carpeta, "config"), configurar(modo, puerto));
    const guion = fileURLToPath(new URL("./extremo-oficial.py", import.meta.url));
    const p = spawn(python, ["-I", "-u", guion, modo, carpeta, ...resto], { stdio: ["ignore", "pipe", "pipe"] });
    const yo = { salida: "", modo, parar: async () => p.exitCode ?? p.signalCode ?? (p.kill("SIGKILL"), once(p, "exit")) };
    for (const s of [p.stdout, p.stderr]) s.setEncoding("utf8").on("data", (d) => (yo.salida += d));
    vivos.push(yo);
    return async (marca) => {
      for (const fin = Date.now() + PLAZO_MS; Date.now() < fin && p.exitCode === null; await pausa(100)) {
        const m = yo.salida.match(new RegExp(`@@${marca} (\\S+)\\n`));
        if (m) return m[1];
      }
      throw new Error(`«${modo}» no llegó a ${marca}`);
    };
  };
  const r = { ok: false, version: "?" };
  try {
    r.version = await (await abrir("nodo"))("VERSION");
    const tope = pausa(3 * PLAZO_MS, null, { ref: false }).then(() => Promise.reject(new Error("se agotó el plazo")));
    r.detalle = `el paquete llega, saltos: ${await Promise.race([cruzar({ puerto, dato, vivos, abrir }), tope])}`;
    r.ok = true;
  } catch (e) {
    r.detalle = e.message;
  }
  await Promise.all(vivos.map((v) => v.parar()));
  return { ...r, registro: vivos.map((v) => `--- ${v.modo} ---\n${limpiar(v.salida, [base, homedir()])}`).join("\n") };
}

async function cruzarOficial({ dato, abrir }) {
  const b = await abrir("recibe");
  const a = await abrir("envia", await b("DESTINO"), dato.toString("hex"));
  const saltos = await a("SALTOS");
  if ((await b("RECIBIDO")) !== dato.toString("hex")) throw new Error("llegó otro contenido");
  return saltos;
}

async function cruzarNuestro({ puerto, dato, vivos }) {
  const { Prns, Tag } = await import("personal-rns");
  const logrado = (que, r) => { if (r.tag !== "Succeeded") throw new Error(`${que}: ${r.data.tag}`); return r.data.data; };
  const extremo = async () => {
    const destinations = [Tag("Single", { name: { appName: "starseed", aspects: ["malla"] }, identity: Tag("HostIdentity"), requestHandlers: [] })];
    const { tag, data } = await Prns.create({ identity: Tag("GenerateEphemeral"), role: "Endpoint", destinations });
    if (tag !== "Ready") throw new Error(`nuestro motor no arrancó: ${tag}`);
    vivos.push({ salida: "(el motor no da registro)", modo: "nuestro motor", parar: () => data.stop() });
    logrado("no conecta con el nodo", await data.attachInterface(Tag("TcpClient", { target: `127.0.0.1:${puerto}`, bitrate: Tag("Auto") })));
    return data;
  };
  const [a, b] = [await extremo(), await extremo()], destino = b.destinationHashes[0];
  let ruta;
  for (const fin = Date.now() + PLAZO_MS; ruta?.tag !== "Succeeded" && Date.now() < fin; await pausa(2000)) {
    logrado("no se anuncia", await b.announce(destino));
    ruta = await a.requestPath(destino);
  }
  const { hops } = logrado("sin ruta", ruta);
  logrado("hay ruta, pero el paquete no llega", await a.sendSinglePacket(destino, dato));
  for await (const e of b.claimEvents().data) if (e.tag === "SingleDelivery" && dato.equals(e.data.plaintext)) return hops;
  throw new Error("el extremo se paró sin entregar el paquete");
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  const versiones = versionesPedidas(process.argv.slice(2)), motor = createRequire(import.meta.url)("personal-rns/package.json").version;
  const base = await mkdtemp(join(realpathSync(tmpdir()), "reticulum-"));
  console.log(`\n### ${new Date().toISOString()} · personal-rns ${motor} · ${process.platform} ${process.arch}\n`);
  for (const v of versiones) try {
    const venv = join(base, v), python = join(venv, "bin", "python");
    execFileSync("python3", ["-I", "-m", "venv", venv], { stdio: "pipe" });
    execFileSync(python, ["-I", "-m", "pip", "install", "--disable-pip-version-check", v === "ultima" ? "rns" : `rns==${v}`], { stdio: "pipe" });
    const control = await intentar(python, base, cruzarOficial), nuestro = await intentar(python, base, cruzarNuestro);
    console.log(`- **${v}** (instalada: ${control.version}) · **${decidir(control, nuestro)}** · control: ${control.detalle} · nuestro motor: ${nuestro.detalle}`);
    for (const r of [control, nuestro]) if (!r.ok) console.log(`\n\`\`\`text\n${r.registro}\n\`\`\``);
  } catch (e) {
    console.log(`- **${v}** · **no se pudo instalar** · ${limpiar(e.message, [base, homedir()], 3)}`);
  }
  await rm(base, { recursive: true, force: true });
}
