/**
 * Neurona de prueba SIN app: la lógica real del internet gratuito (servicio, enlace público, firma, túneles y puerta.cjs) en un
 * proceso de Node, con la red local de la app imitada por TCP y UDP de verdad. Un proceso = una neurona = una «cuenta».
 *
 * Con `--app IP,IP` habla con apps StarSeed OS de verdad (su faro y su canal local), como una neurona de otra cuenta. Necesita
 * una dirección propia (`--ip`): la app reconoce a sus vecinas por la IP y contesta siempre al puerto 47071.
 */
import http from "node:http";
import net from "node:net";
import dgram from "node:dgram";
import { createHash, randomBytes } from "node:crypto";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";

const arg = (n: string, d = ""): string => {
  const i = process.argv.indexOf(`--${n}`);
  return i > 0 ? process.argv[i + 1] ?? d : d;
};
const N = Number(arg("n", "1"));
const PAPEL = arg("papel", "puerta");
const SEGUNDOS = Number(arg("segundos", "120"));
const KBPS = Number(arg("kbps", "0"));
const PLAN = arg("plan", "");
/** Para probar en una sola máquina: ms de ida y vuelta que se añaden, y puerto local al que se conecta la puerta en vez de salir. */
const IDA_VUELTA = Number(arg("ida-vuelta", "0"));
const PICOS = Number(arg("picos", "0"));
const SITIO_LOCAL = Number(arg("sitio-local", "0"));
const dormir = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
/** Apps de verdad a las que se presenta. */
const APPS = arg("app").split(",").filter(Boolean);
const MIA = arg("ip");
const PUERTO_APP = 47071;
const PUERTO_FARO_APP = 47070;
const PUERTO_FARO = Number(arg("faro", "47170"));
const GRUPO = "239.255.70.83";
const t0 = Date.now();
const decir = (que: string, x: Record<string, unknown> = {}): void => console.log(JSON.stringify({ s: +((Date.now() - t0) / 1000).toFixed(1), n: N, que, ...x }));

/* ── lo que la página da por hecho ── */
const g = globalThis as unknown as Record<string, unknown>;
const mem = new Map<string, string>();
const almacen = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, String(v)), removeItem: (k: string) => void mem.delete(k), key: (i: number) => [...mem.keys()][i] ?? null, get length() { return mem.size; }, clear: () => mem.clear() };
const ev = new EventTarget();
g.window = globalThis;
Object.defineProperty(globalThis, "localStorage", { value: almacen, configurable: true });
g.addEventListener = ev.addEventListener.bind(ev);
g.removeEventListener = ev.removeEventListener.bind(ev);
g.dispatchEvent = ev.dispatchEvent.bind(ev);
Object.defineProperty(globalThis, "navigator", { value: { onLine: true, userAgent: "node" }, configurable: true });

/* ── red local de la app: SSM1 por TCP con acuse, y faro UDP multicast ── */
const vip = (n: number | string) => `192.168.222.${n}`;
/** Por la IP que ve la lógica: la suya si es una app, `192.168.222.N` si es otra neurona de prueba. */
const vecinos = new Map<string, { ip: string; puerto: number; visto: number }>(APPS.map((ip) => [ip, { ip, puerto: PUERTO_APP, visto: Infinity }]));
const cuenta = { enviados: 0, fallidos: 0, recibidos: 0, bytes: 0, msSuma: 0, cortados: 0, conexiones: 0 };
const trama = (tipo: number, cuerpo: string): Buffer => {
  const b = Buffer.from(cuerpo, "utf8");
  const c = Buffer.alloc(10);
  c.write("SSM1", 0, "latin1");
  c[4] = 1;
  c[5] = tipo;
  c.writeUInt32BE(b.length, 6);
  return Buffer.concat([c, b]);
};
/** Lee las tramas de una conexión de una en una: `null` si se cierra o no llega ninguna en `tope` ms. */
const lector = (s: net.Socket) => {
  let b = Buffer.alloc(0);
  let avisa: () => void = () => undefined;
  s.on("data", (d) => { b = Buffer.concat([b, typeof d === "string" ? Buffer.from(d) : d]); avisa(); });
  s.on("error", () => s.destroy());
  s.on("close", () => avisa());
  return (tope: number): Promise<string | null> =>
    new Promise((ok) => {
      const fin = (x: string | null): void => { clearTimeout(reloj); avisa = () => undefined; ok(x); };
      const reloj = setTimeout(() => fin(null), tope);
      avisa = () => {
        const largo = b.length >= 10 ? 10 + b.readUInt32BE(6) : Infinity;
        if (b.length >= largo) { const t = b.subarray(10, largo).toString("utf8"); b = b.subarray(largo); fin(t); }
        else if (s.destroyed) fin(null);
      };
      avisa();
    });
};
/** Como la app (INT1222-N): la conexión queda abierta para el mensaje siguiente. `--una-por-mensaje` imita a una app anterior. */
const UNA_POR_MENSAJE = process.argv.includes("--una-por-mensaje");
type Conexion = { s: net.Socket; leer: (tope: number) => Promise<string | null>; desde: number };
const libres = new Map<string, Conexion[]>();
let alLlegar: (deVip: string, cuerpo: string) => void = () => undefined;
let atendiendo = 0;
const oyente = net.createServer((s) => {
  s.setNoDelay(true);
  const leer = lector(s);
  const de = (s.remoteAddress ?? "").replace(/^::ffff:/, "");
  void (async () => {
    for (let espera = 3000; ; espera = 20_000) {
      const texto = await leer(espera);
      if (texto === null) break;
      if (atendiendo >= 8) { cuenta.cortados++; break; }
      atendiendo++;
      const { v, j } = APPS.length ? { v: de, j: texto } : (JSON.parse(texto) as { v: number; j: string });
      cuenta.recibidos++;
      s.write(trama(2, UNA_POR_MENSAJE ? '{"ok":true}' : '{"ok":true,"sigue":true}'));
      alLlegar(APPS.length ? de : vip(v), j);
      atendiendo--;
      if (UNA_POR_MENSAJE) return void s.end();
    }
    s.destroy();
  })();
});
async function enviar(ip: string, json: string): Promise<{ ok: boolean; valor?: { ms: number }; motivo?: string }> {
  const v = vecinos.get(ip);
  if (!v) return { ok: false, motivo: "sin vecino" };
  const t = Date.now();
  const clave = `${v.ip}:${v.puerto}`;
  const mal = (motivo: string) => {
    cuenta.fallidos++;
    decir("envio-mal", { a: ip, motivo });
    return { ok: false, motivo };
  };
  const reserva = (libres.get(clave) ?? []).filter((c) => (!c.s.destroyed && !c.s.readableEnded && Date.now() - c.desde < 10_000) || void c.s.destroy());
  let c = reserva.pop();
  libres.set(clave, reserva);
  if (IDA_VUELTA) await dormir(IDA_VUELTA * (1.5 + Math.random() * 0.4) + (Math.random() < PICOS ? IDA_VUELTA * 4 : 0)); // abrir la conexión y que llegue la trama
  if (!c) {
    const s = net.connect({ host: v.ip, port: v.puerto, noDelay: true, ...(APPS.length ? { localAddress: MIA } : {}) });
    c = { s, leer: lector(s), desde: 0 };
    const abierta = await new Promise<boolean>((r) => { const reloj = setTimeout(() => r(false), 2000); s.once("connect", () => (clearTimeout(reloj), r(true))); s.once("close", () => (clearTimeout(reloj), r(false))); });
    if (!abierta) { s.destroy(); return mal("sin conexión"); }
    cuenta.conexiones++;
  }
  c.s.write(trama(1, APPS.length ? json : JSON.stringify({ v: N, j: json })));
  const acuse = await c.leer(3000);
  if (acuse === null) { c.s.destroy(); return mal("sin acuse"); }
  if (IDA_VUELTA) await dormir(IDA_VUELTA / 2);
  if (acuse.includes('"sigue":true') && !UNA_POR_MENSAJE) { c.desde = Date.now(); libres.get(clave)!.push(c); } else c.s.destroy();
  cuenta.enviados++;
  cuenta.bytes += json.length;
  cuenta.msSuma += Date.now() - t;
  return { ok: true, valor: { ms: Date.now() - t } };
}

/** El faro anónimo de `faro.rs` (sin clave de cuenta), solo a las apps de la prueba: el resto de la red no se entera. */
async function anunciarseALasApps(): Promise<void> {
  if (!net.isIPv4(MIA)) throw new Error("--app necesita --ip con una dirección solo para esta neurona");
  const s = dgram.createSocket("udp4");
  await new Promise<void>((r) => s.bind(0, MIA, () => r()));
  const faro = (): void => {
    const b = Buffer.alloc(37);
    b.write("SSF1", 0, "latin1");
    b[4] = 1;
    b.writeUInt32BE(Math.floor(Date.now() / 300_000), 6);
    randomBytes(8).copy(b, 10);
    b.writeUInt16BE(PUERTO_APP, 18);
    b[20] = 1; // escritorio
    for (const ip of APPS) s.send(b, PUERTO_FARO_APP, ip);
  };
  faro();
  setInterval(faro, 8000);
}

async function principal(): Promise<void> {
  const req = createRequire(process.argv[1]);
  const P = req("./puerta.cjs") as { crearPuertaLocal(o?: unknown): { manejar(q: http.IncomingMessage, r: http.ServerResponse): void; parar(): void } };
  const nodo = P.crearPuertaLocal(SITIO_LOCAL ? { lookup: async () => [{ address: "93.184.216.34", family: 4 }], conectar: (_p: number, ip: string, listo: () => void) => Object.defineProperty(net.connect({ host: "127.0.0.1", port: SITIO_LOCAL }, listo), "remoteAddress", { value: ip }) } : undefined);
  const srv = http.createServer((q, r) => nodo.manejar(q, r));
  await new Promise<void>((r) => srv.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${(srv.address() as net.AddressInfo).port}/__starseed/puerta/`;
  await new Promise<void>((r) => APPS.length ? oyente.listen(PUERTO_APP, MIA, r) : oyente.listen(Number(arg("puerto", "0")), "0.0.0.0", r));
  const miPuerto = (oyente.address() as net.AddressInfo).port;

  if (APPS.length) await anunciarseALasApps();
  else {
    const faro = dgram.createSocket({ type: "udp4", reuseAddr: true });
    faro.on("message", (m, r) => {
      try {
        const x = JSON.parse(m.toString()) as { n: number; p: number; ip?: string };
        if (x.n !== N) vecinos.set(vip(x.n), { ip: r.address, puerto: x.p, visto: Date.now() });
      } catch { /* no es mío */ }
    });
    await new Promise<void>((r) => faro.bind(PUERTO_FARO, () => r()));
    faro.addMembership(GRUPO, MIA || undefined);
    if (MIA) faro.setMulticastInterface(MIA);
    faro.setMulticastLoopback(true);
    const anunciar = () => faro.send(JSON.stringify({ n: N, p: miPuerto }), PUERTO_FARO, GRUPO);
    anunciar();
    setInterval(anunciar, 2000);
  }
  // Vecinas que el faro no alcanza (cortafuegos): «2=127.0.0.1:47302,3=192.168.0.15:47301».
  const fijas = arg("fijas").split(",").filter(Boolean).map((x) => /^(\d+)=(.+):(\d+)$/.exec(x)!);
  const fijar = () => fijas.forEach(([, n, ip, p]) => vecinos.set(vip(n), { ip, puerto: Number(p), visto: Date.now() }));
  fijar();
  setInterval(fijar, 2000);

  const { crearVinculoVivo } = await import("@/lib/malla/internet-gratuito/vinculo-publico-real");
  const { activarInternetGratuito, cambiarGratuito, estadoPuerta, iniciarPuertaMalla, lineaInternetGratuito } = await import("@/lib/malla/puerta/servicio");
  const { unwrapSigned } = await import("@/ai/astraura/mesh/mesh-identity");
  activarInternetGratuito(true);
  if (KBPS) cambiarGratuito((x) => ({ ...x, manualKbps: { ...x.manualKbps, wifi: KBPS } }));

  let salida = PAPEL !== "cliente";
  /** La prueba no toca el Wi-Fi del aparato, y en una sola máquina no hay red que diga si tiene límite de datos. */
  const fijo = (accion: string): string | null => (accion === "portal" ? '{"estado":null}' : accion === "conexion" && SITIO_LOCAL ? '{"medida":false}' : null);
  const parar = iniciarPuertaMalla({
    post: ((accion: string, cuerpo?: BodyInit | null, headers?: Record<string, string>, signal?: AbortSignal) => (fijo(accion) ? Promise.resolve(new Response(fijo(accion))) : fetch(base + accion, { method: "POST", body: cuerpo ?? null, headers, signal }))) as never,
    esNativo: true,
    puenteProxy: null,
    yo: `neurona-de-prueba-${N}`,
    transporte: { yo: () => `neurona-de-prueba-${N}`, vecinos: () => [], enviar: async () => false, alRecibir: () => () => undefined },
    // Lo que tarda de verdad, medido como en la app: con un número inventado, el límite vivo (INT1222-X) cree que siempre hay cola.
    sonda: async () => ({ conInternet: salida, latenciaMs: salida ? ((await (await fetch(base + "sonda", { method: "POST", headers: { "content-type": "application/json" }, body: '{"host":"1.1.1.1","port":443}' })).json()) as { ms: number | null }).ms : null }),
    publico: async (nec) => {
      const v = crearVinculoVivo(nec, {
        llamar: (async (c: string, a?: Record<string, unknown>) => {
          if (c === "malla_local_estado") return { ok: true, valor: { max_cuerpo: 262144, limite_mensajes: 900, limite_ventana_ms: 10000, vecinos: [...vecinos].filter(([, x]) => Date.now() - x.visto < 20_000).map(([ip]) => ({ ip, neurona: null, puerto: PUERTO_APP, canal: true })) } };
          if (c === "malla_local_enviar") return enviar(String(a?.ip), String(a?.json));
          return { ok: false, motivo: "sin radio" };
        }) as never,
        esPrivada: () => false,
        verificar: async (sobre) => {
          const r = await unwrapSigned(sobre as never);
          return (sobre as { v?: unknown } | null)?.v === 2 && r.verified && r.fp ? { cuerpo: r.body, huella: r.fp } : null;
        },
      });
      alLlegar = (de, j) => void v.recibir("nativo", de, j);
      v.vinculo.alCambio((q) => decir(`vecina-${q}`, { vecinas: v.vinculo.vecinos().length }));
      void v.vuelta();
      return v;
    },
  });
  decir("arranca", { papel: PAPEL, miPuerto });

  let antes = "";
  setInterval(() => {
    const e = estadoPuerta();
    const l = lineaInternetGratuito(e);
    if (l !== antes) decir("linea", { l });
    antes = l;
  }, 1000);
  process.on("SIGUSR2", () => { salida = !salida; decir("salida", { salida }); });

  /* ── lo que hace el cliente: navegar y descargar por el proxy de su puerta ── */
  const curl = (url: string, tope = 90): Promise<{ codigo: number; bytes: number; ms: number; primero: number; rc: number }> =>
    new Promise((ok) => {
      const p = spawn("curl", ["-sS", "-o", "/dev/null", "--max-time", String(tope), "-x", `http://127.0.0.1:${estadoPuerta().proxyLocal}`, "-w", "%{http_code} %{size_download} %{time_total} %{time_starttransfer}", url]);
      let o = "", err = "";
      p.stdout.on("data", (d) => (o += d));
      p.stderr.on("data", (d) => (err += d));
      p.on("close", (rc) => {
        const [c, b, t, f] = o.split(" ").map(Number);
        if (rc) decir("curl-mal", { rc, err: err.slice(0, 160), url: url.slice(0, 60) });
        ok({ codigo: c, bytes: b, ms: Math.round(t * 1000), primero: Math.round(f * 1000), rc: rc ?? -1 });
      });
    });
  /** INT1222-K · «bajar|URL»: como lo pide la app por dentro (`fetchConPuerta`), que reparte lo grande entre varias neuronas. */
  const bajar = async (url: string): Promise<void> => {
    const { fetchConPuerta } = await import("@/lib/malla/puerta/fetch-puerta");
    const t = Date.now();
    const suma = createHash("sha256");
    let bytes = 0, fallo = "";
    const conexiones = new Map<string, { vecina: string; bytes: number }>();
    const mirar = setInterval(() => estadoPuerta().actividad.forEach((a) => a.rol === "cliente" && conexiones.set(a.id, { vecina: a.vecino, bytes: a.bytes })), 100);
    try {
      const r = await fetchConPuerta(async () => { throw new TypeError("sin internet propio"); })(url);
      const lector = r.body!.getReader();
      for (let x = await lector.read(); !x.done; x = await lector.read()) { bytes += x.value.length; suma.update(x.value); }
    } catch (e) {
      fallo = String((e as Error).message).slice(0, 160);
    }
    clearInterval(mirar);
    const ms = Date.now() - t;
    const reparto: Record<string, number> = {};
    conexiones.forEach((c) => (reparto[c.vecina.slice(-8)] = (reparto[c.vecina.slice(-8)] ?? 0) + c.bytes));
    decir("paso", { tipo: "bajar", bytes, ms, kbps: Math.round((bytes * 8) / ms), sha256: suma.digest("hex").slice(0, 16), conexiones: conexiones.size, reparto, ...(fallo ? { fallo } : {}) });
  };
  if (PLAN) {
    const espera = Number(arg("vecinas", "1"));
    const limite = Math.min(Date.now() + 90_000, t0 + SEGUNDOS * 1000 - 5_000);
    while (Date.now() < limite && !(estadoPuerta().proxyLocal && estadoPuerta().puertas.length >= espera)) await new Promise((r) => setTimeout(r, 200));
    decir("listo", { proxy: !!estadoPuerta().proxyLocal, puertas: estadoPuerta().puertas.length });
    for (const paso of PLAN.split(";")) {
      const [tipo, ...urls] = paso.split("|");
      // «esperar|2» son segundos; «esperar|<hora unix>» espera a esa hora, para que dos clientes empiecen a la vez.
      if (tipo === "esperar") { const n = Number(urls[0]); await dormir(n > 1e9 ? n * 1000 - Date.now() : n * 1000); continue; }
      if (tipo === "bajar") { for (const u of urls) await bajar(u); continue; }
      const t = Date.now();
      const rs = await Promise.all(urls.map((u) => curl(u)));
      const total = rs.reduce((a, r) => a + r.bytes, 0);
      const ms = Date.now() - t;
      decir("paso", { tipo, bien: rs.filter((r) => r.rc === 0 && r.codigo < 400).length, de: rs.length, ms, kbps: Math.round((total * 8) / ms), cada: rs.map((r) => `${r.codigo}/${r.bytes}B/${r.ms}ms/1º${r.primero}`) });
    }
    decir("fin-plan");
  }
  setTimeout(() => {
    decir("cuenta", { ...cuenta, msMedia: Math.round(cuenta.msSuma / Math.max(1, cuenta.enviados)), mb: +(cuenta.bytes / 1e6).toFixed(2), auditoria: estadoPuerta().auditoria.length });
    parar();
    setTimeout(() => process.exit(0), 500);
  }, Math.max(1000, SEGUNDOS * 1000 - (Date.now() - t0)));
}
principal().catch((e) => { decir("fallo", { e: String((e as Error).stack).slice(0, 600) }); process.exit(1); });
