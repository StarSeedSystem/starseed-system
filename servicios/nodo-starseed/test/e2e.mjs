// Prueba de punta a punta EN un nodo real, con Docker de verdad y una cartera local de mentira (no toca la base).
//   sudo node e2e.mjs      Se corre en la máquina del nodo, con el ejecutor ya instalado. Deja todo como estaba.
import assert from "node:assert/strict";
import { execFile, execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { crearClienteEjecutor } from "../src/ejecutor.mjs";
import { ANA, carteraDe } from "./ayudas.mjs";
import { leerConfig } from "../src/config.mjs";
import { abrirEstado } from "../src/estado.mjs";
import { montar } from "../src/montar.mjs";

const dir = mkdtempSync(join(tmpdir(), "nodo-e2e-"));
const cartera = carteraDe(1000), estado = abrirEstado(`${dir}/nodo.sqlite`);
// Un número de proyecto propio, para no tocar los de nadie.
estado.q("insert into recursos (id,cuenta,tipo,nombre,config,estado,proyecto,medido,actividad,creado) values (?,?,?,?,?,?,?,?,?,?)").run("f".repeat(24), "-", "almacen", "-", JSON.stringify({ discoMb: 0 }), "encendido", 900_000_000, Date.now(), Date.now(), Date.now());
const config = { ...leerConfig({ NODO_ID: "e2e", NODO_RAIZ: dir, NODO_HOST_PUBLICO: "nodo.e2e.test", NODO_IA_URL: process.env.IA || "", NODO_IA_MODELOS: "starseed/ligero" }), socketEjecutor: "/run/starseed-nodo/ejecutor.sock" };
const ejecutor = crearClienteEjecutor(config.socketEjecutor);
const n = montar(config, { cartera, estado, ejecutor, sinCaddy: true, verificador: { verificar: async (t) => (t === "ana" ? { ok: true, cuenta: ANA } : { ok: false, codigo: 401 }) } });
await new Promise((r) => n.servidor.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${n.servidor.address().port}`;
const pedir = async (m, ruta, datos, crudo) => {
  const r = await fetch(base + ruta, { method: m, headers: { authorization: "Bearer ana" }, body: datos === undefined ? undefined : crudo ? datos : JSON.stringify(datos) });
  const c = m === "GET" && ruta.includes("/archivo?") && r.ok ? Buffer.from(await r.arrayBuffer()) : await r.json();
  if (!r.ok) throw new Error(`${m} ${ruta}: ${r.status} ${c.error}`);
  return c;
};
const nuevos = [];
const crear = async (tipo, nombre, conf) => {
  const id = randomBytes(12).toString("hex");
  nuevos.push(id);
  await pedir("POST", "/v1/recursos", { id, tipo, nombre, config: conf });
  return id;
};
// Nunca `execFileSync` contra este mismo proceso: el servidor no podría contestar.
const curl = (...a) => new Promise((r) => execFile("curl", ["-sS", ...a], (_, stdout) => r(stdout)));
let fallos = 0;
const prueba = async (que, f) => {
  const t = Date.now();
  try {
    const d = await f();
    console.log(`bien  ${que}${d ? ` · ${d}` : ""} (${Date.now() - t} ms)`);
  } catch (e) {
    fallos += 1;
    console.log(`MAL   ${que}: ${e.message.split("\n").slice(0, 6).join(" ")}`);
  }
};

let a, b;
const orden = (id, o, plazoS = 30, carpeta) => pedir("POST", `/v1/recursos/${id}/orden`, { orden: o, plazoS, carpeta });
const cerrado = async (id, donde, puerto) => {
  const r = await orden(id, `python3 - <<'X'\nimport socket\ntry:\n s=socket.create_connection(("${donde}",${puerto}),4); print("ABIERTO")\nexcept OSError: print("cerrado")\nX`);
  assert.equal(r.texto.trim(), "cerrado", `${donde}:${puerto} → ${r.texto}`);
};
try {
  await prueba("crear y encender una neurona", async () => {
    a = await crear("neurona", "Prueba A", { vcpu: 0.4, ramMb: 256, discoMb: 100 });
    await pedir("POST", `/v1/recursos/${a}/encender`);
  });
  await prueba("consola: orden, código y carpeta", async () => {
    const r = await orden(a, "mkdir -p x && cd x && pwd && id -u && exit 3");
    assert.deepEqual([r.texto.trim(), r.codigo, r.carpeta], ["/datos/x\n1000", 3, "/datos/x"]);
    assert.equal((await orden(a, "pwd", 5, r.carpeta)).texto.trim(), "/datos/x");
    assert.equal((await orden(a, "sleep 20", 1)).agotado, true);
    return (await orden(a, "python3 --version; node --version; git --version")).texto.trim().replaceAll("\n", ", ");
  });
  await prueba("archivos: subir, leer y conservar tras apagar", async () => {
    const datos = randomBytes(300_000);
    await pedir("PUT", `/v1/recursos/${a}/archivo?ruta=/datos/x/foto%20ñ.bin`, datos, true);
    await pedir("POST", `/v1/recursos/${a}/parar`);
    assert.deepEqual(await pedir("GET", `/v1/recursos/${a}/archivo?ruta=/datos/x/foto%20ñ.bin`), datos);
    await pedir("POST", `/v1/recursos/${a}/encender`);
    assert.equal((await orden(a, "stat -c %s,%u 'x/foto ñ.bin'")).texto.trim(), "300000,1000");
  });
  await prueba("el disco tiene tope", async () => assert.match((await orden(a, "head -c 200M /dev/zero > lleno; ls -l lleno | cut -d' ' -f5; rm lleno", 60)).texto, /No space|quota/i));
  await prueba("la memoria tiene tope", async () => assert.notEqual((await orden(a, "python3 -c 'x=bytearray(700*1024*1024); print(len(x))'")).codigo, 0));
  await prueba("los procesos tienen tope", async () => {
    const r = await orden(a, "for i in $(seq 1 400); do sleep 3 & done; wait", 15);
    assert.match(r.texto, /fork/i);
    await new Promise((f) => setTimeout(f, 6000)); // que terminen los de esta prueba
    assert.ok(Number((await orden(a, "ls -d /proc/[0-9]* | wc -l")).texto) < 20);
  });
  await prueba("sin permisos y sin Docker a la vista", async () => {
    assert.match((await orden(a, "grep CapEff /proc/self/status")).texto, /0000000000000000/);
    assert.match((await orden(a, "touch /etc/x; ls /var/run/docker.sock; grep NoNewPrivs /proc/self/status")).texto, /Read-only[\s\S]*No such file[\s\S]*NoNewPrivs:\s+1/);
  });
  await prueba("sale a internet (nombre y https)", async () => assert.equal((await orden(a, "curl -sS -o /dev/null -w '%{http_code}' https://example.com")).texto.trim(), "200"));
  await prueba("no llega al nodo, a su red ni a los datos de la nube", async () => {
    const puerta = "10.77.0.1", propia = execFileSync("hostname", ["-I"]).toString().split(" ")[0];
    for (const [d, p] of [["169.254.169.254", 80], [puerta, 22], [puerta, 80], [propia, 22], [propia, 443], ["10.84.0.1", 53], ["1.1.1.1", 25], ["smtp.gmail.com", 587]]) await cerrado(a, d, p);
  });
  await prueba("dos contenedores no se ven, y «sin internet» no sale", async () => {
    b = await crear("contenedor", "Prueba B", { plantilla: "programa", vcpu: 0.2, ramMb: 128, discoMb: 50, publico: true, internet: false, orden: "echo '<h1>hola</h1>' > index.html; exec python3 -m http.server $PORT" });
    await pedir("POST", `/v1/recursos/${b}/encender`);
    const { ip } = await ejecutor.ver({ id: b });
    await cerrado(a, ip, 8080);
    await cerrado(b, "1.1.1.1", 443);
  });
  await prueba("web publicada", async () => {
    const { web } = await pedir("GET", `/v1/recursos/${b}`);
    await new Promise((r) => setTimeout(r, 2500));
    assert.match(await curl("-H", `Host: ${new URL(web).host}`, `${base}/`), /hola/);
  });
  await prueba("nodo virtual: relé de estaciones con WebSocket", async () => {
    const c = await crear("nodo", "Prueba C", { rol: "estaciones", vcpu: 0.2, ramMb: 128, discoMb: 50 });
    await pedir("POST", `/v1/recursos/${c}/encender`);
    const { web } = await pedir("GET", `/v1/recursos/${c}`);
    await new Promise((r) => setTimeout(r, 4000));
    // curl se queda con la conexión abierta hasta su tope: lo que importa es la cabecera que recibió.
    const t = await curl("-i", "--max-time", "3", "--http1.1", "-H", `Host: ${new URL(web).host}`, "-H", "Connection: Upgrade", "-H", "Upgrade: websocket", "-H", "Sec-WebSocket-Version: 13", "-H", "Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==", `${base}/ws?tema=x`);
    assert.match(t, /101 Switching/);
  });
  await prueba("nodo virtual: encuentro con su pase", async () => {
    const c = await crear("nodo", "Prueba D", { rol: "encuentro", vcpu: 0.2, ramMb: 128, discoMb: 50 });
    await pedir("POST", `/v1/recursos/${c}/encender`);
    const v = await pedir("GET", `/v1/recursos/${c}`);
    assert.equal(v.pase.length, 32);
    await new Promise((r) => setTimeout(r, 3000));
    assert.match((await pedir("GET", `/v1/recursos/${c}/registros`)).texto, /./);
  });
  await prueba("el medidor cobra lo usado", async () => {
    await n.latir();
    const { recursos } = await pedir("GET", "/v1/mio");
    const s = recursos.reduce((x, r) => x + r.gastado, 0);
    assert.ok(s > 0 && s < 1, String(s));
  });
  if (config.ia.url) await prueba("IA del nodo", async () => {
    const r = await pedir("POST", "/v1/ia", { modelo: "starseed/ligero", mensajes: [{ role: "user", content: "Di solo: hola" }], maximo: 20 });
    return `«${r.texto.trim().slice(0, 40)}», ${r.tokens} tokens, ${r.gasto} Semillas`;
  });
} finally {
  await prueba("borrar todo y devolver lo apartado", async () => {
    for (const id of nuevos) await pedir("DELETE", `/v1/recursos/${id}`).catch((e) => { if (!/404/.test(e.message)) throw e; });
    for (const id of nuevos) assert.ok(!existsSync(`/var/lib/starseed/nodo-starseed/disco/volumenes/${id}`));
    assert.ok(cartera.apartado() < 0.02);
    return `gastado ${Math.round((1000 - cartera.saldo) * 100) / 100} Semillas de prueba`;
  });
  n.servidor.close();
  n.servidor.closeAllConnections();
  estado.cerrar();
  rmSync(dir, { recursive: true, force: true });
}
process.exit(fallos ? 1 : 0);
