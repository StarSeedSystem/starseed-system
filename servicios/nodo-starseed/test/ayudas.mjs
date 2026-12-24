// Cartera y ejecutor de mentira, con las mismas reglas que los de verdad que importan aquí.
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ErrorCartera } from "../src/cartera.mjs";
import { leerConfig } from "../src/config.mjs";
import { abrirEstado } from "../src/estado.mjs";
import { montar } from "../src/montar.mjs";

export const ANA = "11111111-1111-4111-8111-111111111111", BEA = "22222222-2222-4222-8222-222222222222";
export const id = (n) => String(n).repeat(24).slice(0, 24);

export function carteraDe(saldo = 1000) {
  const c = {
    saldo, tarifaExtra: {}, caida: false, reservas: new Map(), claves: new Map(), n: 0,
    apartado: () => [...c.reservas.values()].filter((r) => r.real === null).reduce((s, r) => s + r.cantidad, 0),
    red() { if (c.caida) throw new ErrorCartera("no se pudo hablar con la cartera", false); },
    async latido() { c.red(); return c.tarifaExtra; },
    async cuenta(cuenta) { c.red(); return { permitida: cuenta === ANA }; },
    async reservar(cuenta, servicio, cantidad, clave) {
      c.red();
      if (c.claves.has(clave)) return c.claves.get(clave);
      if (cantidad > c.saldo + 1e-9) throw new ErrorCartera("no hay Semillas suficientes", true);
      c.saldo -= cantidad;
      const r = `r${++c.n}`;
      c.reservas.set(r, { cantidad, real: null, servicio, creada: new Date(0).toISOString() });
      c.claves.set(clave, r);
      return r;
    },
    async liquidar(r, real) {
      c.red();
      const x = c.reservas.get(r);
      if (x.real !== null) return x.real;
      if (real > x.cantidad + 1e-9) throw new ErrorCartera("más de lo apartado", true);
      x.real = real;
      c.saldo += x.cantidad - real;
      return real;
    },
    async abiertas() { c.red(); return [...c.reservas].filter(([, x]) => x.real === null).map(([reserva, x]) => ({ reserva, creada: x.creada })); },
  };
  return c;
}

export function ejecutorDe(puertoWeb) {
  const e = { vivos: new Set(), creados: new Map(), salida: 0, falla: null, ordenes: [] };
  return Object.assign(e, {
    async crear(p) { if (e.falla === "crear") throw new Error("fallo"); e.creados.set(p.id, p); e.vivos.delete(p.id); },
    async encender({ id }) { if (e.falla === "encender") throw new Error("fallo"); e.vivos.add(id); },
    async parar({ id }) { e.vivos.delete(id); },
    async borrar({ id }) { e.vivos.delete(id); e.creados.delete(id); },
    async ver({ id }) { return { existe: true, encendido: e.vivos.has(id), salida: 0, ip: "127.0.0.1", puerto: puertoWeb }; },
    async medir() { return { ramMb: 10, cpuNs: 1, salida: e.salida }; },
    async orden(p) { e.ordenes.push(p); return { texto: "hola\n", codigo: 0, carpeta: "/datos" }; },
    async registros() { return { texto: "" }; },
  });
}

export function nodoDe({ saldo, env = {}, ram = 5000, fetchIa } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "nodo-"));
  const t = { ahora: 1_800_000_000_000, ram };
  const cartera = carteraDe(saldo), ejecutor = ejecutorDe(), estado = abrirEstado(":memory:");
  const config = leerConfig({ NODO_ID: "prueba", NODO_RAIZ: dir, NODO_HOST_PUBLICO: "nodo.ejemplo.test", ...env });
  const verificador = { verificar: async (x) => (x === "ana" ? { ok: true, cuenta: ANA } : x === "bea" ? { ok: true, cuenta: BEA } : { ok: false, codigo: 401 }) };
  const nodo = montar(config, { estado, cartera, ejecutor, verificador, ahora: () => t.ahora, ram: async () => t.ram, sinCaddy: true, fetchIa });
  return { ...nodo, t, cartera, ejecutor, config, async pasar(min) { for (let i = 0; i < min; i += 1) { t.ahora += 60_000; await nodo.latir(); } } };
}
