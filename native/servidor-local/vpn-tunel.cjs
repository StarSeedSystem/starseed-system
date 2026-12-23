/**
 * vpn-tunel.cjs — un túnel WireGuard dentro del servidor local (VPN1223B · 2026-12-23).
 * Contrato: `architecture/vpn-y-malla-1223.md`.
 *
 * El cifrado y la pila TCP/IP van en `vpn-motor.wasm` (fuente en `native/vpn-motor`): el mismo archivo sirve en Mac,
 * Windows, Linux y Android, no crea interfaces de red y no pide permisos. Aquí se le ponen los relojes, el UDP y las
 * conexiones como `Duplex`. Un túnel no toca nada del sistema: solo pasa por él lo que se le pide con `conectar`.
 */
"use strict";

const crypto = require("node:crypto");
const dgram = require("node:dgram");
const dns = require("node:dns");
const { EventEmitter } = require("node:events");
const fs = require("node:fs");
const net = require("node:net");
const path = require("node:path");
const { performance } = require("node:perf_hooks");
const { Duplex } = require("node:stream");

const TROZO = 64 * 1024;
const PLAZO_CONECTAR_MS = 12_000;
const PLAZO_DNS_MS = 8_000;
const TTL_DNS_MS = 60_000;
/** Un paquete de datos sin contenido (keepalive): el otro lado no contesta a esos. */
const TAM_KEEPALIVE = 32;

let modulo = null;
/** El motor se compila una vez y cada túnel es una instancia aparte, con su propia memoria. */
function cargarMotor(archivo = path.join(__dirname, "vpn-motor.wasm")) {
  if (!modulo) modulo = WebAssembly.compile(fs.readFileSync(archivo)).catch((e) => { modulo = null; throw e; });
  return modulo;
}

/** Lo único del sistema que el motor puede ver: la hora y números al azar. */
function entorno(memoria) {
  let ultimo = 0;
  // Nunca hacia atrás: los relojes de TCP y la marca de tiempo de WireGuard lo necesitan.
  const ahora = () => (ultimo = Math.max(ultimo, performance.timeOrigin + performance.now()));
  const vista = () => new DataView(memoria().buffer);
  return {
    random_get: (p, n) => { crypto.randomFillSync(new Uint8Array(memoria().buffer, p, n)); return 0; },
    clock_time_get: (_reloj, _precision, p) => { vista().setBigUint64(p, BigInt(Math.round(ahora() * 1e6)), true); return 0; },
    sched_yield: () => 0,
    environ_get: () => 0,
    environ_sizes_get: (a, b) => { vista().setUint32(a, 0, true); vista().setUint32(b, 0, true); return 0; },
    fd_write: (_fd, iov, n, escritos) => {
      let t = 0;
      for (let i = 0; i < n; i++) t += vista().getUint32(iov + i * 8 + 4, true);
      vista().setUint32(escritos, t, true);
      return 0;
    },
    proc_exit: (c) => { throw new Error("motor: salida " + c); },
  };
}

/** Una dirección como la quiere el motor: 4 o 6 y 16 bytes. */
function direccionEnBytes(ip) {
  const b = Buffer.alloc(17);
  if (net.isIPv4(ip)) {
    b[0] = 4;
    ip.split(".").forEach((x, i) => (b[1 + i] = Number(x)));
    return b;
  }
  if (!net.isIPv6(ip)) throw new Error("direccion-no-valida");
  let s = ip.split("%")[0];
  const v4 = /^(.*:)(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(s);
  if (v4) s = v4[1] + ((+v4[2] << 8) | +v4[3]).toString(16) + ":" + ((+v4[4] << 8) | +v4[5]).toString(16);
  const [a, z] = s.split("::");
  const izq = a ? a.split(":") : [];
  const der = z ? z.split(":") : [];
  const g = s.includes("::") ? [...izq, ...Array(8 - izq.length - der.length).fill("0"), ...der] : izq;
  b[0] = 6;
  g.forEach((x, i) => b.writeUInt16BE(parseInt(x, 16), 1 + i * 2));
  return b;
}
function direccionDeBytes(b) {
  if (b[0] === 4) return { address: [...b.subarray(1, 5)].join("."), family: 4 };
  const g = [];
  for (let i = 0; i < 8; i++) g.push(((b[1 + i * 2] << 8) | b[2 + i * 2]).toString(16));
  return { address: g.join(":").replace(/(^|:)0(:0)+(:|$)/, "::"), family: 6 };
}

const conCodigo = (mensaje, code) => Object.assign(new Error(mensaje), { code });

/**
 * `conf` es lo que devuelve `leerConf` (vpn.cjs). `por`: otro túnel ya encendido por el que sale este (doble salto).
 * Emite `listo` (el otro lado aceptó el saludo) y `muerto` (se le habla y no contesta).
 */
class Tunel extends EventEmitter {
  constructor(conf, { por = null, archivoMotor, plazoMuertoMs = 20_000, resolverPunto } = {}) {
    super();
    this.conf = conf;
    this.por = por;
    this.archivoMotor = archivoMotor;
    this.plazoMuertoMs = plazoMuertoMs;
    this.resolverPunto = resolverPunto || ((h) => dns.promises.lookup(h, { all: false }));
    this.listo = false;
    this.latenciaMs = null;
    this.subidos = 0;
    this.bajados = 0;
    this.ultimoUso = Date.now();
    this.conexiones = new Map();
    this.cacheDns = new Map();
    this.sinRespuestaDesde = 0;
    this.apagado = false;
  }

  async encender() {
    const m = await cargarMotor(this.archivoMotor);
    let ex = null;
    const instancia = await WebAssembly.instantiate(m, { wasi_snapshot_preview1: entorno(() => ex.memory) });
    ex = instancia.exports;
    if (ex._initialize) ex._initialize();
    if (this.apagado) throw new Error("apagado");
    this.m = ex;
    this.zona = ex.reservar(TROZO + 1024);
    this.dir = ex.reservar(256);
    const c = this.conf;
    const mtu = c.mtu || (this.por ? 1340 : 1420);
    const listas = [c.direcciones, c.dns.slice(0, 4)].map((l) => Buffer.concat([Buffer.from([l.length]), ...l.map(direccionEnBytes)]));
    const numeros = Buffer.alloc(4);
    numeros.writeUInt16LE(c.keepalive || 0, 0);
    numeros.writeUInt16LE(mtu, 2);
    const datos = Buffer.concat([
      Buffer.from(c.privada, "base64"), Buffer.from(c.publica, "base64"),
      Buffer.from([c.compartida ? 1 : 0]), c.compartida ? Buffer.from(c.compartida, "base64") : Buffer.alloc(32),
      numeros, ...listas,
    ]);
    this.poner(datos);
    const bien = ex.crear(this.zona, datos.length);
    datos.fill(0);
    if (!bien) throw new Error("perfil-no-valido");
    this.t0 = performance.now();
    await this.buscarPunto();
    await this.abrirCable();
    if (this.apagado) throw new Error("apagado");
    this.reloj = setInterval(() => this.tic(), 250);
    this.reloj.unref();
    this.antes = Date.now();
    this.bombear();
  }

  /** La dirección del servidor. Se vuelve a mirar al perder el contacto: muchos nodos caseros cambian de IP. */
  async buscarPunto() {
    const { host, puerto } = this.conf.punto;
    const ip = net.isIP(host) ? host : (await (this.por ? this.por.resolver(host).then((l) => l[0]) : this.resolverPunto(host))).address;
    this.punto = { ip, puerto };
  }

  abrirCable() {
    if (this.por) {
      this.cable = this.por.canalUdp(this.punto.ip, this.punto.puerto, (b) => this.llega(b));
      return Promise.resolve();
    }
    return new Promise((res, rej) => {
      const s = dgram.createSocket({ type: net.isIPv6(this.punto.ip) ? "udp6" : "udp4" });
      s.on("message", (b, r) => { if (r.port === this.punto.puerto) this.llega(b); });
      s.once("error", rej);
      s.bind(0, () => {
        s.removeListener("error", rej);
        s.on("error", () => undefined); // sin red: lo dirá la falta de respuesta
        try { s.setRecvBufferSize(4 << 20); s.setSendBufferSize(4 << 20); } catch { /* el sistema pone su tope */ }
        s.unref();
        this.cable = { enviar: (b) => s.send(b, this.punto.puerto, this.punto.ip, () => undefined), cerrar: () => s.close() };
        res();
      });
    });
  }

  poner(b) { new Uint8Array(this.m.memory.buffer, this.zona, b.length).set(b); }
  tomar(n) { return Buffer.from(new Uint8Array(this.m.memory.buffer, this.zona, n)); }
  ponerDireccion(b) { new Uint8Array(this.m.memory.buffer, this.dir, b.length).set(b); }

  llega(b) {
    if (this.apagado || b.length > TROZO) return;
    this.bajados += b.length;
    this.sinRespuestaDesde = 0;
    this.poner(b);
    this.m.udp_entra(this.zona, b.length);
    this.pronto();
  }

  /** Junta en una sola vuelta todo lo que llega seguido. */
  pronto() {
    if (this.pedido || this.apagado) return;
    this.pedido = true;
    setImmediate(() => { this.pedido = false; this.bombear(); });
  }

  bombear() {
    if (this.apagado) return;
    let espera = this.m.avanzar();
    let movido = false;
    for (const c of this.conexiones.values()) movido = c.servir() || movido;
    if (movido) espera = this.m.avanzar();
    for (let n; (n = this.m.udp_sale(this.zona, TROZO)); ) {
      this.subidos += n;
      if (n !== TAM_KEEPALIVE && !this.sinRespuestaDesde) this.sinRespuestaDesde = Date.now();
      this.cable.enviar(this.tomar(n));
    }
    if (!this.listo && this.m.ultimo_saludo() >= 0) {
      this.listo = true;
      this.latenciaMs = Math.max(1, Math.round(performance.now() - this.t0));
      this.emit("listo");
    }
    clearTimeout(this.vuelta);
    if (espera === 0) return this.pronto();
    this.vuelta = setTimeout(() => this.bombear(), espera);
    this.vuelta.unref();
  }

  tic() {
    const ahora = Date.now();
    // El aparato durmió: el otro lado ya olvidó la sesión.
    if (ahora - this.antes > 15_000) { this.sinRespuestaDesde = 0; this.m.saludar(); }
    this.antes = ahora;
    this.m.reloj();
    this.bombear();
    if (this.sinRespuestaDesde && ahora - this.sinRespuestaDesde > this.plazoMuertoMs) {
      this.sinRespuestaDesde = 0;
      this.listo = false;
      this.emit("muerto");
    }
  }

  /** Tras un cambio de red: vuelve a buscar el servidor y a saludar, sin cortar lo que hay abierto. */
  async reanudar() {
    if (this.apagado || !this.m) return;
    await this.buscarPunto().catch(() => undefined);
    if (this.apagado) return;
    this.m.saludar();
    this.bombear();
  }

  /** Una conexión TCP por dentro del túnel. */
  conectar(ip, puerto) {
    if (this.apagado) return this.comoSocket(0);
    this.ponerDireccion(direccionEnBytes(ip));
    return this.comoSocket(this.m.tcp_abrir(this.dir, puerto));
  }
  /** Espera UNA conexión del otro lado en ese puerto (hoy lo usan las pruebas: dos túneles uno contra otro). */
  esperar(puerto) { return this.comoSocket(this.m.tcp_escuchar(puerto)); }

  comoSocket(id) {
    const t = this;
    const m = this.m;
    let quiereLeer = false;
    let porEscribir = null; // { b, cb }
    let conectada = false;
    let leido = false;
    let alAcabar = null;
    const dup = new Duplex({
      allowHalfOpen: true,
      highWaterMark: 256 * 1024,
      read() { if (!quiereLeer) { quiereLeer = true; t.pronto(); } },
      write(b, _c, cb) { porEscribir = { b, cb }; t.pronto(); },
      final(cb) { alAcabar = cb; t.pronto(); },
      destroy(e, cb) {
        clearTimeout(plazo);
        if (t.conexiones.delete(id) && !t.apagado) { m.tcp_soltar(id); t.pronto(); }
        cb(e);
      },
    });
    // Lo que `http` y `tls` esperan de un socket.
    for (const f of ["setNoDelay", "setKeepAlive", "ref", "unref"]) dup[f] = () => dup;
    dup.setTimeout = (ms, cb) => {
      clearInterval(dup._ocio);
      if (ms) {
        if (cb) dup.once("timeout", cb);
        dup._ocio = setInterval(() => { if (Date.now() - ultimo > ms) { clearInterval(dup._ocio); dup.emit("timeout"); } }, Math.min(ms, 5_000));
        dup._ocio.unref();
        dup.once("close", () => clearInterval(dup._ocio));
      }
      return dup;
    };
    dup.connecting = true;
    let ultimo = Date.now();
    const plazo = setTimeout(() => dup.destroy(conCodigo("plazo", "ETIMEDOUT")), PLAZO_CONECTAR_MS);
    plazo.unref();
    if (!id) {
      process.nextTick(() => dup.destroy(conCodigo("vpn-caida", "ENETUNREACH")));
      return dup;
    }
    this.ultimoUso = Date.now();
    this.conexiones.set(id, {
      servir() {
        let movido = false;
        const estado = m.tcp_estado(id);
        if (!conectada) {
          if (estado === 0) return false;
          clearTimeout(plazo);
          if (estado === 3) { dup.destroy(conCodigo("rechazada", "ECONNREFUSED")); return true; }
          conectada = true;
          dup.connecting = false;
          dup.emit("connect");
        }
        while (quiereLeer) {
          const n = m.tcp_leer(id, t.zona, TROZO);
          if (!n) break;
          movido = true;
          quiereLeer = dup.push(t.tomar(n));
        }
        while (porEscribir) {
          const p = porEscribir;
          const trozo = p.b.length > TROZO ? p.b.subarray(0, TROZO) : p.b;
          t.poner(trozo);
          const n = m.tcp_escribir(id, t.zona, trozo.length);
          if (n) movido = true;
          if (n < p.b.length) {
            p.b = p.b.subarray(n);
            if (n < trozo.length) break;
            continue;
          }
          porEscribir = null;
          p.cb(); // puede dejar aquí mismo el siguiente trozo
        }
        if (alAcabar && !porEscribir) { m.tcp_acabar(id); const cb = alAcabar; alAcabar = null; cb(); movido = true; }
        if (movido) ultimo = t.ultimoUso = Date.now();
        // El estado se miró antes de leer: si el otro lado ya había terminado, no queda nada por recoger.
        if (estado >= 2 && quiereLeer && !leido) { leido = true; dup.push(null); }
        if (estado === 3 && leido) dup.destroy(porEscribir ? conCodigo("cortada", "ECONNRESET") : undefined);
        return movido;
      },
      cerrar: () => dup.destroy(conCodigo("vpn-caida", "ENETDOWN")),
    });
    this.pronto();
    return dup;
  }

  /** Un canal UDP por dentro del túnel hacia un único destino. */
  canalUdp(ip, puerto, alLlegar) {
    const id = this.m.udp_abrir();
    const destino = direccionEnBytes(ip);
    if (!id) throw new Error("sin-canal");
    this.conexiones.set(id, {
      servir: () => {
        let movido = false;
        for (let n; (n = this.m.udp_leer(id, this.zona, TROZO)); movido = true) alLlegar(this.tomar(n));
        return movido;
      },
    });
    return {
      enviar: (b) => {
        if (this.apagado) return;
        this.ultimoUso = Date.now();
        this.poner(b);
        this.ponerDireccion(destino);
        this.m.udp_enviar(id, this.dir, puerto, this.zona, b.length);
        this.pronto();
      },
      cerrar: () => { if (this.conexiones.delete(id) && !this.apagado) this.m.udp_soltar(id); },
    };
  }

  /** El nombre lo resuelven los DNS del perfil, por dentro del túnel: la red de fuera no ve qué se visita. */
  async resolver(nombre) {
    if (net.isIP(nombre)) return [{ address: nombre, family: net.isIP(nombre) }];
    const c = this.cacheDns.get(nombre);
    if (c && Date.now() - c.t < TTL_DNS_MS) return c.d;
    const tipos = this.conf.direcciones.some((d) => net.isIPv4(d)) ? [4] : [];
    if (this.conf.direcciones.some((d) => net.isIPv6(d))) tipos.push(6);
    // La primera familia que conteste sirve; se prefiere IPv4 si las dos lo hacen.
    let d = [];
    for (const tipo of tipos) if (!d.length) d = await this.preguntar(nombre, tipo);
    if (!d.length) throw conCodigo("no-resuelve", "ENOTFOUND");
    if (this.cacheDns.size >= 256) this.cacheDns.delete(this.cacheDns.keys().next().value);
    this.cacheDns.set(nombre, { t: Date.now(), d });
    return d;
  }
  preguntar(nombre, tipo) {
    return new Promise((res) => {
      const b = Buffer.from(nombre, "latin1");
      this.poner(b);
      const id = this.apagado ? 0 : this.m.dns_preguntar(this.zona, b.length, tipo);
      if (!id) return res([]);
      this.ultimoUso = Date.now();
      const clave = "dns" + id;
      const fin = (d) => { clearTimeout(plazo); this.conexiones.delete(clave); res(d); };
      const plazo = setTimeout(() => { if (!this.apagado) this.m.dns_olvidar(id); fin([]); }, PLAZO_DNS_MS);
      this.conexiones.set(clave, {
        servir: () => {
          const n = this.m.dns_respuesta(id, this.zona);
          if (n < 0) return false;
          const todo = this.tomar(n * 17);
          fin(Array.from({ length: n }, (_, i) => direccionDeBytes(todo.subarray(i * 17, i * 17 + 17))));
          return false;
        },
        cerrar: () => fin([]),
      });
      this.pronto();
    });
  }

  apagar() {
    if (this.apagado) return;
    const abiertas = [...this.conexiones.values()];
    this.listo = false;
    clearInterval(this.reloj);
    clearTimeout(this.vuelta);
    this.apagado = true;
    for (const c of abiertas) c.cerrar && c.cerrar();
    this.conexiones.clear();
    if (this.cable) try { this.cable.cerrar(); } catch { /* ya cerrado */ }
  }
}

module.exports = { Tunel, cargarMotor, direccionEnBytes, direccionDeBytes };
