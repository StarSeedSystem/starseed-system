// Recursos: neuronas virtuales, contenedores, nodos virtuales y el almacén de cada cuenta. Aquí se decide si caben,
// se crean, se encienden y se apagan. El dinero lo lleva el medidor; los permisos de administrador, el ejecutor.
import { randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import { ErrorCartera } from "./cartera.mjs";
import { ErrorNodo } from "./error.mjs";
import { porHora, servicioDe } from "./medidor.mjs";

export const ID = /^[a-f0-9]{24}$/;
const MAX_POR_CUENTA = 20;
const TIPOS = ["neurona", "contenedor", "nodo"];
export const PLANTILLAS = ["web", "programa"];
export const ROLES = ["encuentro", "estaciones"];

/** PURA. Valida y completa lo que pide la persona, dentro de lo que ofrece este nodo. */
export function normalizar(tipo, c, oferta) {
  const no = (m) => { throw new ErrorNodo(400, m); };
  const n = (v, defecto, min, max, que) => {
    const x = v === undefined ? defecto : v;
    if (typeof x !== "number" || !Number.isFinite(x) || x < min || x > max) no(`${que}: entre ${min} y ${max}`);
    return x;
  };
  if (c === null || typeof c !== "object" || Array.isArray(c)) no("falta la configuración");
  if (tipo === "almacen") return { discoMb: Math.round(n(c.discoMb, 1024, 100, oferta.discoMb, "espacio en MB")) };
  if (!TIPOS.includes(tipo)) no("tipo desconocido");
  const min = tipo === "neurona" ? 256 : 64;
  const r = {
    vcpu: Math.round(n(c.vcpu, Math.min(0.5, oferta.vcpu), 0.1, oferta.vcpu, "procesador") * 100) / 100,
    ramMb: Math.round(n(c.ramMb, Math.min(tipo === "neurona" ? 512 : 256, oferta.ramMb), min, oferta.ramMb, "memoria en MB")),
    discoMb: Math.round(n(c.discoMb, Math.min(tipo === "neurona" ? 1024 : 256, oferta.discoMb), 50, oferta.discoMb, "disco en MB")),
    apagarMin: Math.round(n(c.apagarMin, tipo === "neurona" ? 60 : 0, 0, 10_080, "minutos hasta apagarse sola")),
    internet: c.internet !== false,
    publico: tipo === "nodo" || (tipo === "contenedor" && c.publico === true),
  };
  if (tipo === "nodo") {
    if (!ROLES.includes(c.rol)) no("elige qué hará el nodo virtual");
    return { ...r, internet: true, rol: c.rol };
  }
  if (c.orden !== undefined && (typeof c.orden !== "string" || c.orden.length > 2000)) no("la orden de arranque es demasiado larga");
  const entorno = Object.entries(c.entorno ?? {});
  if (entorno.length > 30 || !entorno.every(([k, v]) => /^[A-Za-z_][A-Za-z0-9_]{0,63}$/.test(k) && typeof v === "string" && v.length <= 4000)) no("hay una variable no válida");
  if (tipo === "contenedor") {
    if (!PLANTILLAS.includes(c.plantilla)) no("elige una plantilla");
    if (c.plantilla === "programa" && !c.orden?.trim()) no("falta la orden que arranca tu programa");
    r.plantilla = c.plantilla;
  }
  return { ...r, orden: c.orden?.trim() || "", entorno: Object.fromEntries(entorno) };
}

/** PURA. Lo que recibe el ejecutor. */
export function paraEjecutor(r) {
  const c = r.config;
  const base = { id: r.id, proyecto: r.proyecto, vcpu: c.vcpu, ramMb: c.ramMb, discoMb: c.discoMb, internet: c.internet, imagen: "neurona", orden: c.orden || null, entorno: c.entorno ?? {} };
  if (r.tipo === "contenedor" && c.plantilla === "web") return { ...base, imagen: "web", orden: null };
  if (r.tipo !== "nodo") return base;
  return c.rol === "encuentro"
    ? { ...base, orden: "exec node /opt/starseed/nodo-encuentro/servidor.mjs", entorno: { NODO_HOST: "0.0.0.0", NODO_PUERTO: "8080", NODO_MODO: "privado", NODO_NOMBRE: r.nombre, NODO_TOKEN: c.token } }
    : { ...base, orden: "exec node /opt/starseed/estaciones-rele/servidor.mjs", entorno: { HOST: "0.0.0.0", PUERTO: "8080", MAX_CONEXIONES: "500" } };
}

export async function ramDisponible() {
  const m = /MemAvailable:\s+(\d+)/.exec(await readFile("/proc/meminfo", "utf8"));
  return m ? Math.floor(Number(m[1]) / 1024) : 0;
}

export function crearRecursos({ config, estado, cartera, ejecutor, tarifa, crearMedidor, ram = ramDisponible, ahora = () => Date.now(), alPublicar = () => {} }) {
  const parar = (id) => ejecutor.parar({ id });
  const medidor = crearMedidor({ estado, cartera, tarifa, ahora, suspender: parar });
  const turnos = new Map();
  /** Una operación a la vez por clave: evita que dos toques seguidos creen o enciendan lo mismo dos veces. */
  const enTurno = (clave, f) => {
    const p = (turnos.get(clave) ?? Promise.resolve()).catch(() => {}).then(f);
    turnos.set(clave, p);
    const fin = () => turnos.get(clave) === p && turnos.delete(clave);
    p.then(fin, fin);
    return p;
  };
  const traducir = (e) => {
    if (e instanceof ErrorCartera) return new ErrorNodo(e.definitivo ? 402 : 503, e.definitivo ? e.message : "no se pudo hablar con la cartera; prueba en un momento");
    return e;
  };

  const permisos = new Map();
  async function exigirPermiso(cuenta) {
    let p = permisos.get(cuenta);
    if (!p || ahora() - p.t > 60_000) {
      try {
        p = { t: ahora(), ok: (await cartera.cuenta(cuenta)).permitida === true };
      } catch (e) {
        throw traducir(e);
      }
      if (permisos.size > 5000) permisos.clear();
      permisos.set(cuenta, p);
    }
    if (!p.ok) throw new ErrorNodo(403, "tu cuenta no ha autorizado este nodo");
  }

  function mio(cuenta, id) {
    const r = ID.test(id) ? estado.recurso(id) : null;
    if (!r || r.cuenta !== cuenta || r.estado === "borrando") throw new ErrorNodo(404, "no existe");
    return r;
  }

  function ocupado(menos) {
    const s = { vcpu: 0, ramMb: 0, discoMb: 0 };
    for (const r of estado.recursos()) {
      if (r.id === menos) continue;
      s.discoMb += r.config.discoMb;
      if ((r.estado === "encendido" || r.estado === "encendiendo") && r.tipo !== "almacen") {
        s.vcpu += r.config.vcpu;
        s.ramMb += r.config.ramMb;
      }
    }
    return s;
  }
  async function libre() {
    const o = ocupado(), real = Math.max(0, (await ram()) - config.reservaRamMb);
    const queda = (k) => Math.max(0, config.oferta[k] - o[k]);
    return { vcpu: Math.round(queda("vcpu") * 100) / 100, ramMb: Math.min(queda("ramMb"), real), discoMb: queda("discoMb") };
  }
  function cabeDisco(discoMb, menos) {
    const queda = config.oferta.discoMb - ocupado(menos).discoMb;
    if (discoMb > queda) throw new ErrorNodo(409, `en este nodo quedan ${Math.max(0, queda)} MB de disco`);
  }
  async function cabeEncender(r) {
    const o = ocupado(r.id), c = r.config;
    if (o.vcpu + c.vcpu > config.oferta.vcpu + 1e-9) throw new ErrorNodo(409, `en este nodo quedan ${Math.max(0, Math.round((config.oferta.vcpu - o.vcpu) * 100) / 100)} de procesador`);
    if (o.ramMb + c.ramMb > config.oferta.ramMb) throw new ErrorNodo(409, `en este nodo quedan ${Math.max(0, config.oferta.ramMb - o.ramMb)} MB de memoria`);
    if ((await ram()) - c.ramMb < config.reservaRamMb) throw new ErrorNodo(409, "el nodo está usando su memoria ahora mismo; prueba en un rato");
  }

  // --- Encender y parar ---
  const encender = (cuenta, id) => enTurno("nodo", async () => {
    const r = mio(cuenta, id);
    if (r.estado === "encendido") return r;
    await cabeEncender(r);
    estado.cambiar(id, { estado: "encendiendo", motivo: null });
    try {
      await medidor.preparar(id);
      await ejecutor.crear(paraEjecutor(r));
      await ejecutor.encender({ id });
      // Lo que tardó en arrancar no se cobra.
      estado.cambiar(id, { estado: "encendido", medido: ahora(), actividad: ahora(), salida_vista: 0 });
      estado.anotar(cuenta, `«${r.nombre}» se encendió.`);
      alPublicar();
    } catch (e) {
      const motivo = e instanceof ErrorCartera || e instanceof ErrorNodo ? e.message : "no se pudo encender";
      await parar(id).catch(() => {});
      estado.cambiar(id, { estado: e instanceof ErrorCartera && e.definitivo ? "sin-semillas" : "parado", motivo, medido: ahora() });
      throw traducir(e);
    }
    return estado.recurso(id);
  });

  async function apagar(id, motivo = null) {
    const r = estado.recurso(id);
    if (!r || r.estado !== "encendido" || r.tipo === "almacen") return;
    await medirVivo(id);
    await parar(id);
    medidor.medir(id);
    estado.cambiar(id, { estado: "parado", motivo });
    estado.anotar(r.cuenta, `«${r.nombre}» se apagó${motivo ? `: ${motivo}` : ""}.`);
    await medidor.pasarAParado(id);
  }

  async function medirVivo(id) {
    let m = null;
    try {
      m = await ejecutor.medir({ id });
    } catch { /* sin esta lectura se cobra el tiempo y se lee la salida en la próxima */ }
    medidor.medir(id, { salidaTotal: m?.salida });
    return m;
  }

  const vista = (r) => ({
    id: r.id, tipo: r.tipo, nombre: r.nombre, config: { ...r.config, token: undefined }, estado: r.estado, motivo: r.motivo, creado: r.creado, actividad: r.actividad,
    gastado: Math.round((r.gastado + r.acumulado) * 100) / 100,
    porHora: porHora(r.tipo, r.config, true, tarifa()), porHoraParado: porHora(r.tipo, r.config, false, tarifa()),
    web: r.config.publico && r.config.enlace ? `https://${nombreWeb(r)}` : null,
    pase: r.config.token ?? null,
  });
  const dominio = config.host.replace(/^nodo\./, "");
  const nombreWeb = (r) => `${r.config.enlace}.${dominio}`;

  return {
    medidor, exigirPermiso, mio, libre, vista, encender, apagar,
    webs: () => estado.recursos().filter((r) => r.config.publico && r.config.enlace && r.estado === "encendido").map(nombreWeb).sort(),
    deEnlace: (enlace) => estado.recursos().find((r) => r.config.enlace === enlace && r.config.publico && r.estado === "encendido") ?? null,

    crear: (cuenta, id, tipo, nombre, pedido) => enTurno("nodo", async () => {
      if (!ID.test(id)) throw new ErrorNodo(400, "identificador no válido");
      const ya = estado.recurso(id);
      if (ya) return mio(cuenta, id); // el mismo identificador es la misma petición repetida
      if (typeof nombre !== "string" || !nombre.trim() || nombre.length > 60) throw new ErrorNodo(400, "ponle un nombre de hasta 60 letras");
      const c = normalizar(tipo, pedido, config.oferta);
      const suyos = estado.recursosDe(cuenta);
      if (suyos.length >= MAX_POR_CUENTA) throw new ErrorNodo(409, `el máximo son ${MAX_POR_CUENTA} por cuenta`);
      if (tipo === "almacen" && suyos.some((r) => r.tipo === "almacen")) throw new ErrorNodo(409, "ya tienes un almacén en este nodo: cambia su tamaño");
      cabeDisco(c.discoMb);
      if (c.publico) c.enlace = `s${randomBytes(8).toString("hex")}`;
      if (c.rol === "encuentro") c.token = randomBytes(24).toString("base64url");
      const t = ahora();
      const proyecto = (estado.q("select max(proyecto) m from recursos").get().m ?? 1000) + 1;
      estado.q("insert into recursos (id, cuenta, tipo, nombre, config, estado, proyecto, medido, actividad, creado) values (?,?,?,?,?,?,?,?,?,?)")
        .run(id, cuenta, tipo, nombre.trim(), JSON.stringify(c), "parado", proyecto, t, t, t);
      try {
        if (tipo === "almacen") {
          await medidor.preparar(id);
          estado.cambiar(id, { estado: "encendido" });
        } else {
          await medidor.pasarAParado(id);
          const r = estado.recurso(id);
          if (!r.bolsa) throw new ErrorCartera(r.motivo ?? "", r.estado === "sin-semillas");
          await ejecutor.crear(paraEjecutor(estado.recurso(id)));
        }
      } catch (e) {
        // Con un fallo de conexión puede haber quedado algo apartado: la clave sale del mismo identificador y lo recoge `conciliar`.
        await medidor.cerrar(id).catch(() => {});
        estado.q("delete from recursos where id = ?").run(id);
        if (tipo !== "almacen") await ejecutor.borrar({ id, proyecto }).catch(() => {});
        throw traducir(e);
      }
      estado.anotar(cuenta, `Creaste «${nombre.trim()}».`);
      return estado.recurso(id);
    }),

    cambiar: (cuenta, id, { nombre, config: pedido }) => enTurno("nodo", async () => {
      const r = mio(cuenta, id);
      if (nombre !== undefined) {
        if (typeof nombre !== "string" || !nombre.trim() || nombre.length > 60) throw new ErrorNodo(400, "ponle un nombre de hasta 60 letras");
        estado.cambiar(id, { nombre: nombre.trim() });
      }
      if (pedido) {
        const c = normalizar(r.tipo, { ...r.config, ...pedido }, config.oferta);
        if (r.config.token) c.token = r.config.token;
        if (c.publico) c.enlace = r.config.enlace ?? `s${randomBytes(8).toString("hex")}`;
        cabeDisco(c.discoMb, id);
        const otra = JSON.stringify({ ...c, apagarMin: 0 }) !== JSON.stringify({ ...normalizar(r.tipo, r.config, config.oferta), token: r.config.token, enlace: r.config.enlace, apagarMin: 0 });
        if (otra && r.estado === "encendido" && r.tipo !== "almacen") throw new ErrorNodo(409, "apágala antes de cambiar su tamaño");
        if (r.tipo === "almacen" && c.discoMb * 1_048_576 < estado.q("select coalesce(sum(bytes),0) n from archivos where cuenta = ?").get(cuenta).n) throw new ErrorNodo(409, "lo que ya guardas no cabe en ese tamaño");
        medidor.medir(id); // lo anterior, al precio de antes
        estado.cambiar(id, { config: c });
        if (otra && r.tipo !== "almacen") await ejecutor.crear(paraEjecutor(estado.recurso(id)));
        await medidor.pasarAParado(id);
      }
      return estado.recurso(id);
    }),

    borrar: (cuenta, id, borrarArchivos) => enTurno("nodo", async () => {
      const r = mio(cuenta, id);
      await medirVivo(id);
      estado.cambiar(id, { estado: "borrando" });
      if (r.tipo === "almacen") await borrarArchivos(cuenta);
      else await ejecutor.borrar({ id, proyecto: r.proyecto });
      await medidor.cerrar(id);
      estado.q("delete from recursos where id = ?").run(id);
      estado.anotar(cuenta, `Borraste «${r.nombre}».`);
      alPublicar();
    }),

    pararMio: (cuenta, id) => enTurno("nodo", async () => {
      mio(cuenta, id);
      await apagar(id);
      alPublicar();
      return estado.recurso(id);
    }),

    /** Cada minuto: medir, cobrar, apagar lo que nadie usa y proteger la memoria del nodo. */
    async latir() {
      for (const r of estado.recursos()) {
        await enTurno("nodo", async () => {
          const a = estado.recurso(r.id);
          if (!a) return;
          if (a.estado === "borrando" && a.tipo !== "almacen") {
            // Un borrado que se quedó a medias.
            await ejecutor.borrar({ id: a.id, proyecto: a.proyecto });
            await medidor.cerrar(a.id);
            estado.q("delete from recursos where id = ?").run(a.id);
            return;
          }
          if (a.estado === "encendiendo") {
            await parar(a.id);
            estado.cambiar(a.id, { estado: "parado", motivo: "el nodo se reinició mientras se encendía", medido: ahora() });
          } else if (a.estado === "encendido" && a.tipo !== "almacen") {
            const v = await ejecutor.ver({ id: a.id });
            if (!v.encendido) {
              medidor.medir(a.id);
              const motivo = v.sinMemoria ? "se quedó sin memoria" : v.salida ? `terminó con el código ${v.salida}` : "terminó";
              estado.cambiar(a.id, { estado: "parado", motivo });
              estado.anotar(a.cuenta, `«${a.nombre}» se apagó: ${motivo}.`);
            } else {
              await medirVivo(a.id);
              if (a.config.apagarMin && ahora() - a.actividad > a.config.apagarMin * 60_000) await apagar(a.id, `llevaba ${a.config.apagarMin} minutos sin usarse`);
            }
          } else medidor.medir(a.id);
          await medidor.revisar(a.id);
        }).catch((e) => process.stderr.write(`${new Date().toISOString()} latido ${r.id}: ${e.message}\n`));
      }
      if ((await ram()) < config.reservaRamMb / 2) {
        const ultimo = estado.recursos().filter((r) => r.estado === "encendido" && r.tipo !== "almacen").sort((a, b) => a.actividad - b.actividad)[0];
        if (ultimo) await enTurno("nodo", () => apagar(ultimo.id, "el nodo necesitaba su memoria"));
      }
      alPublicar();
    },
    servicio: (r) => servicioDe(r.tipo),
  };
}
