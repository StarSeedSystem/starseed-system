// Ejecutor: la única parte con permisos de administrador. Escucha en un socket local al que solo entra el servicio del
// nodo y SOLO sabe hacer esta lista de cosas. Vuelve a comprobar todo lo que recibe: si el servicio público cayera en
// malas manos, desde aquí no se puede montar otra carpeta, elegir otra imagen ni pasar de los topes.
import { execFile } from "node:child_process";
import { chmodSync, chownSync, existsSync, lstatSync, mkdirSync, renameSync, rmSync, statfsSync, unlinkSync } from "node:fs";
import { createServer } from "node:http";
import { promisify } from "node:util";
import { crearDocker, separar } from "./docker.mjs";
import { REDES, asegurarRed } from "./red.mjs";
import { extraerDeTar, nombreSeguro, tarDeArchivo } from "./tar.mjs";

const correr = promisify(execFile);
const ID = /^[a-f0-9]{24}$/;
const USUARIO = 1000;
export const IMAGENES = { neurona: "starseed/neurona:1", web: "caddy:2-alpine" };

export class ErrorPeticion extends Error {}
const exigir = (ok, m) => { if (!ok) throw new ErrorPeticion(m); };

/** PURA. De la petición a la definición del contenedor. Aquí está todo el aislamiento. */
export function definicion(p, op) {
  exigir(ID.test(p.id), "identificador no válido");
  exigir(Object.hasOwn(IMAGENES, p.imagen), "imagen no admitida");
  exigir(Number.isFinite(p.vcpu) && p.vcpu >= 0.1 && p.vcpu <= op.maxVcpu, "procesador fuera de rango");
  exigir(Number.isInteger(p.ramMb) && p.ramMb >= 64 && p.ramMb <= op.maxRamMb, "memoria fuera de rango");
  exigir(p.orden == null || (typeof p.orden === "string" && p.orden.length <= 2000 && !p.orden.includes("\0")), "orden no válida");
  const env = Object.entries(p.entorno ?? {});
  exigir(env.length <= 40 && env.every(([k, v]) => /^[A-Za-z_][A-Za-z0-9_]{0,63}$/.test(k) && typeof v === "string" && v.length <= 4000 && !v.includes("\0")), "variables no válidas");
  const red = REDES[p.internet ? "con" : "sin"].nombre;
  return {
    Image: IMAGENES[p.imagen],
    User: `${USUARIO}:${USUARIO}`,
    Hostname: `starseed-${p.id.slice(0, 8)}`,
    WorkingDir: "/datos",
    Env: ["HOME=/datos", "PORT=8080", "XDG_DATA_HOME=/tmp", "XDG_CONFIG_HOME=/tmp", ...env.map(([k, v]) => `${k}=${v}`)],
    Cmd: p.imagen === "web" ? ["caddy", "file-server", "--root", "/datos", "--listen", ":8080"] : p.orden ? ["/bin/sh", "-lc", p.orden] : ["sleep", "infinity"],
    Entrypoint: null,
    Labels: { "starseed.nodo": "1" },
    HostConfig: {
      Runtime: op.runtime || undefined,
      CgroupParent: op.slice,
      NanoCpus: Math.round(p.vcpu * 1e9),
      Memory: p.ramMb * 1_048_576,
      MemorySwap: p.ramMb * 1_048_576, // sin swap: no puede arrastrar al resto del nodo
      PidsLimit: 256,
      Init: true,
      ReadonlyRootfs: true,
      CapDrop: ["ALL"],
      SecurityOpt: ["no-new-privileges:true"],
      Tmpfs: { "/tmp": "rw,nosuid,nodev,size=64m" },
      Mounts: [{ Type: "bind", Source: `${op.dirVolumenes}/${p.id}`, Target: "/datos", BindOptions: { Propagation: "rprivate" } }],
      Ulimits: [{ Name: "nofile", Soft: 4096, Hard: 4096 }],
      LogConfig: { Type: "json-file", Config: { "max-size": "1m", "max-file": "2" } },
      RestartPolicy: { Name: "on-failure", MaximumRetryCount: 3 },
      NetworkMode: red,
      Dns: ["1.1.1.1", "9.9.9.9"], // el DNS interno de la nube está cerrado para los contenedores
    },
  };
}

export function crearEjecutor(op) {
  const docker = op.docker ?? crearDocker();
  const nombre = (id) => {
    exigir(ID.test(id), "identificador no válido");
    return `ssn-${id}`;
  };
  const volumen = (id) => `${op.dirVolumenes}/${(nombre(id), id)}`;
  const xfs = (orden) => correr("xfs_quota", ["-x", "-c", orden, op.montaje]);

  async function cuota(id, proyecto, discoMb) {
    exigir(Number.isInteger(proyecto) && proyecto > 0 && proyecto < 1e9, "proyecto no válido");
    exigir(Number.isInteger(discoMb) && discoMb >= 16 && discoMb <= op.maxDiscoMb, "disco fuera de rango");
    await xfs(`project -s -p ${volumen(id)} ${proyecto}`);
    await xfs(`limit -p bhard=${discoMb}m ihard=${Math.max(2000, discoMb * 60)} ${proyecto}`);
  }
  const quitar = (id) => docker.pedir("DELETE", `/containers/${nombre(id)}?force=true`).then((r) => r.resume(), (e) => { if (e.estado !== 404) throw e; });

  const acciones = {
    async crear(p) {
      const def = definicion(p, op);
      const dir = volumen(p.id);
      if (!existsSync(dir)) {
        mkdirSync(dir, { mode: 0o700 });
        chownSync(dir, USUARIO, USUARIO);
      }
      await cuota(p.id, p.proyecto, p.discoMb);
      await quitar(p.id);
      await docker.json("POST", `/containers/create?name=${nombre(p.id)}`, { json: def });
      return {};
    },
    async encender({ id }) {
      await docker.pedir("POST", `/containers/${nombre(id)}/start`).then((r) => r.resume());
      return {};
    },
    async parar({ id }) {
      await docker.pedir("POST", `/containers/${nombre(id)}/stop?t=8`, { plazo: 30_000 }).then((r) => r.resume(), (e) => { if (e.estado !== 404) throw e; });
      return {};
    },
    async borrar({ id, proyecto }) {
      await quitar(id);
      const dir = volumen(id);
      // Se aparta con otro nombre antes de borrar: el enlace, si lo fuera, no se sigue.
      if (existsSync(dir) && lstatSync(dir).isDirectory()) {
        const fuera = `${op.dirVolumenes}/.borrar-${id}`;
        renameSync(dir, fuera);
        rmSync(fuera, { recursive: true, force: true });
      }
      if (Number.isInteger(proyecto) && proyecto > 0) await xfs(`limit -p bhard=0 ihard=0 ${proyecto}`).catch(() => {});
      return {};
    },
    async ver({ id }) {
      try {
        const d = await docker.json("GET", `/containers/${nombre(id)}/json`);
        const redes = Object.values(d.NetworkSettings?.Networks ?? {});
        return { existe: true, encendido: d.State.Running, salida: d.State.ExitCode, sinMemoria: d.State.OOMKilled, desde: d.State.StartedAt, ip: redes.map((r) => r.IPAddress).find(Boolean) ?? null };
      } catch (e) {
        if (e.estado === 404) return { existe: false, encendido: false };
        throw e;
      }
    },
    async medir({ id }) {
      const s = await docker.json("GET", `/containers/${nombre(id)}/stats?stream=false&one-shot=true`);
      const redes = Object.values(s.networks ?? {});
      return {
        ramMb: Math.round(((s.memory_stats?.usage ?? 0) - (s.memory_stats?.stats?.inactive_file ?? 0)) / 1_048_576),
        cpuNs: s.cpu_stats?.cpu_usage?.total_usage ?? 0,
        salida: redes.reduce((n, r) => n + (r.tx_bytes ?? 0), 0),
      };
    },
    async disco() {
      const { stdout } = await xfs("report -p -N -b");
      const usos = {};
      for (const l of stdout.split("\n")) {
        const m = /^#(\d+)\s+(\d+)/.exec(l.trim());
        if (m) usos[m[1]] = Math.round(Number(m[2]) / 1024);
      }
      const f = statfsSync(op.montaje);
      return { usos, libreMb: Math.floor((f.bavail * f.bsize) / 1_048_576), totalMb: Math.floor((f.blocks * f.bsize) / 1_048_576) };
    },
    async registros({ id }) {
      const r = await docker.leer(await docker.pedir("GET", `/containers/${nombre(id)}/logs?stdout=1&stderr=1&tail=200`), 262_144);
      return { texto: separar(r.datos) };
    },
    async orden({ id, orden, plazoS = 60, carpeta = "/datos" }) {
      exigir(typeof orden === "string" && orden.length > 0 && orden.length <= 8000 && !orden.includes("\0"), "orden no válida");
      exigir(Number.isInteger(plazoS) && plazoS >= 1 && plazoS <= 600, "plazo fuera de rango");
      exigir(typeof carpeta === "string" && /^\/(datos|tmp)(\/[^\0]*)?$/.test(carpeta) && carpeta.length < 1000, "carpeta no válida");
      // La shell anota su carpeta al salir, para que `cd` valga en la orden siguiente.
      const guion = `cd "$1" 2>/dev/null || cd /datos; trap 'c=$?; printf "\\n\\001%s\\001%s" "$c" "$PWD"' EXIT; eval "$2"`;
      const e = await docker.json("POST", `/containers/${nombre(id)}/exec`, { json: {
        AttachStdout: true, AttachStderr: true, User: `${USUARIO}:${USUARIO}`, Cmd: ["timeout", "-k", "3", String(plazoS), "/bin/sh", "-c", guion, "sh", carpeta, orden],
      } });
      const res = await docker.pedir("POST", `/exec/${e.Id}/start`, { json: { Detach: false, Tty: false }, plazo: (plazoS + 10) * 1000 });
      const { datos, cortado } = await docker.leer(res, 262_144);
      const texto = separar(datos), m = /\n\u0001(\d+)\u0001([^\u0001]*)$/.exec(texto);
      const codigo = m ? Number(m[1]) : cortado ? null : ((await docker.json("GET", `/exec/${e.Id}/json`)).ExitCode ?? null);
      return { texto: m ? texto.slice(0, m.index) : texto, codigo, carpeta: m ? m[2] : carpeta, cortado, agotado: !m && codigo === 124 };
    },
    async leer({ id, ruta }) {
      const { datos, cortado } = await docker.leer(await docker.pedir("GET", `/containers/${nombre(id)}/archive?path=${encodeURIComponent(enDatos(ruta))}`), 68_157_440);
      exigir(!cortado, "el archivo pasa de 64 MB");
      return { base64: extraerDeTar(datos).toString("base64") };
    },
    async escribir({ id, carpeta = "/datos", nombre: archivo, base64 }) {
      exigir(nombreSeguro(archivo), "nombre de archivo no válido");
      const datos = Buffer.from(String(base64), "base64");
      exigir(datos.length <= 67_108_864, "el archivo pasa de 64 MB");
      await docker.pedir("PUT", `/containers/${nombre(id)}/archive?path=${encodeURIComponent(enDatos(carpeta))}`, { cuerpo: tarDeArchivo(archivo, datos, USUARIO), tipo: "application/x-tar" }).then((r) => r.resume());
      return { bytes: datos.length };
    },
    async lista() {
      const c = await docker.json("GET", `/containers/json?all=1&filters=${encodeURIComponent(JSON.stringify({ label: ["starseed.nodo=1"] }))}`);
      return { ids: c.map((x) => (x.Names?.[0] ?? "").replace("/ssn-", "")).filter((x) => ID.test(x)) };
    },
    async red() {
      await asegurarRed(docker);
      return {};
    },
  };
  function enDatos(ruta) {
    exigir(typeof ruta === "string" && /^\/datos(\/|$)/.test(ruta) && !ruta.includes("\0") && !ruta.split("/").includes("..") && ruta.length < 1000, "solo se puede entrar en /datos");
    return ruta;
  }
  return acciones;
}

export function servirEjecutor(op) {
  const acciones = crearEjecutor(op);
  const servidor = createServer(async (req, res) => {
    const responder = (codigo, cuerpo) => {
      res.writeHead(codigo, { "content-type": "application/json" });
      res.end(JSON.stringify(cuerpo));
    };
    try {
      const accion = (req.url ?? "").slice(1);
      if (req.method !== "POST" || !Object.hasOwn(acciones, accion)) return responder(404, { error: "no existe" });
      const t = [];
      let n = 0;
      for await (const d of req) {
        n += d.length;
        if (n > 94_371_840) return responder(413, { error: "demasiado grande" });
        t.push(d);
      }
      responder(200, await acciones[accion](n ? JSON.parse(Buffer.concat(t).toString()) : {}));
    } catch (e) {
      const mia = e instanceof ErrorPeticion;
      if (!mia) process.stderr.write(`${new Date().toISOString()} ${req.url} ${e?.message}\n`);
      responder(mia ? 400 : 500, { error: mia ? e.message : String(e?.message ?? "fallo del ejecutor").slice(0, 200) });
    }
  });
  if (existsSync(op.socket)) unlinkSync(op.socket);
  servidor.listen(op.socket, () => {
    chownSync(op.socket, 0, op.grupo);
    chmodSync(op.socket, 0o660);
  });
  return servidor;
}
