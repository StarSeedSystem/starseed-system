// Medidor: convierte uso en Semillas. Regla: primero se aparta, luego se usa, al final se cobra lo medido.
//
// Cada recurso lleva una BOLSA: Semillas apartadas para lo próximo (1 h si está encendido, 24 h si solo ocupa disco).
// Al acercarse a gastarla se cierra por lo medido y se aparta otra. Si no se puede apartar, el recurso se suspende:
// nunca se usa algo que no estaba apartado. Lo que no llega a 0,01 se guarda para la siguiente.
import { ErrorCartera } from "./cartera.mjs";

const HORA = 3_600_000;
const HORAS_MES = 730;
export const TARIFA_INICIAL = { almacenGbMes: 0.9, discoGbMes: 12, vcpuHora: 1.5, ramGbHora: 1, salidaGb: 2, iaMilTokens: 0.2, vpnGb: 2 };
const SERVICIO = { almacen: "almacen", neurona: "neurona-virtual", contenedor: "contenedor", nodo: "nodo-virtual" };
export const servicioDe = (tipo) => SERVICIO[tipo];

const abajo = (n) => Math.floor(n * 100 + 1e-6) / 100;
export const arriba = (n) => Math.max(0.01, Math.ceil(n * 100 - 1e-6) / 100);

/** Semillas por hora de un recurso. Parado solo paga el sitio que ocupa. */
export function porHora(tipo, c, encendido, t) {
  if (tipo === "almacen") return ((c.discoMb / 1024) * t.almacenGbMes) / HORAS_MES;
  const disco = ((c.discoMb / 1024) * t.discoGbMes) / HORAS_MES;
  return disco + (encendido ? c.vcpu * t.vcpuHora + (c.ramMb / 1024) * t.ramGbHora : 0);
}

/** `suspender(id)` solo apaga la máquina: no puede volver a llamar al medidor. */
export function crearMedidor({ estado, cartera, tarifa = () => TARIFA_INICIAL, ahora = () => Date.now(), suspender }) {
  const enMarcha = new Map(); // un recurso, una operación de cartera a la vez
  const enTurno = (id, f) => {
    const p = (enMarcha.get(id) ?? Promise.resolve()).catch(() => {}).then(f);
    enMarcha.set(id, p);
    const fin = () => enMarcha.get(id) === p && enMarcha.delete(id);
    p.then(fin, fin);
    return p;
  };
  const encendido = (r) => r.estado === "encendido";

  /** Suma el uso desde la última vez. `salidaTotal`: bytes que ha sacado el contenedor desde que arrancó. */
  function medir(id, { salidaTotal } = {}) {
    const r = estado.recurso(id);
    if (!r) return;
    const t = tarifa(), ms = Math.max(0, ahora() - r.medido);
    // Suspendido por falta de Semillas no genera deuda: se guarda sin cobrar.
    let suma = r.estado === "sin-semillas" ? 0 : (porHora(r.tipo, r.config, encendido(r), t) * ms) / HORA;
    let vista = r.salida_vista;
    if (Number.isFinite(salidaTotal)) {
      // Al reiniciarse, el contador del contenedor vuelve a cero.
      suma += ((salidaTotal >= vista ? salidaTotal - vista : salidaTotal) / 1e9) * t.salidaGb;
      vista = salidaTotal;
    }
    estado.cambiar(id, { acumulado: r.acumulado + suma, medido: r.medido + ms, salida_vista: vista });
  }

  async function vaciarPorCerrar() {
    for (const f of estado.q("select * from por_cerrar").all()) {
      try {
        await cartera.liquidar(f.reserva, f.gasto);
      } catch (e) {
        if (!(e instanceof ErrorCartera) || !e.definitivo) return; // sin conexión: queda escrito para la próxima
      }
      estado.q("delete from por_cerrar where reserva = ?").run(f.reserva);
    }
  }

  /** Cierra la bolsa por lo medido. Primero se escribe aquí y luego se avisa: un corte entre medias no cobra dos veces. */
  function cerrarBolsa(id) {
    const r = estado.recurso(id);
    if (!r?.bolsa) return;
    const gasto = abajo(Math.min(r.acumulado, r.bolsa_cantidad));
    estado.db.exec("begin");
    estado.q("insert or ignore into por_cerrar values (?, ?)").run(r.bolsa, gasto);
    estado.cambiar(id, { acumulado: r.acumulado - gasto, gastado: r.gastado + gasto, bolsa: null, bolsa_cantidad: null, bolsa_desde: null, bolsa_clave: null });
    estado.db.exec("commit");
  }

  async function apartar(id, encendiendo) {
    let r = estado.recurso(id);
    if (!r.bolsa_clave) {
      const activo = encendiendo || encendido(r);
      const cantidad = arriba(r.acumulado + porHora(r.tipo, r.config, activo, tarifa()) * (activo && r.tipo !== "almacen" ? 1 : 24));
      estado.cambiar(id, { turno: r.turno + 1, bolsa_clave: `${id}:${r.creado}:${r.turno + 1}`, bolsa_cantidad: cantidad });
      r = estado.recurso(id);
    }
    // Con la clave ya escrita, repetir tras un corte aparta lo mismo una sola vez.
    try {
      const reserva = await cartera.reservar(r.cuenta, servicioDe(r.tipo), r.bolsa_cantidad, r.bolsa_clave);
      estado.cambiar(id, { bolsa: reserva, bolsa_desde: ahora() });
    } catch (e) {
      if (e instanceof ErrorCartera && e.definitivo) estado.cambiar(id, { bolsa_clave: null, bolsa_cantidad: null });
      throw e;
    }
  }

  async function revisar(id) {
    const r = estado.recurso(id);
    if (!r || r.estado === "borrando") return;
    if (r.bolsa) {
      const dura = encendido(r) && r.tipo !== "almacen" ? HORA : 24 * HORA;
      if (r.acumulado < r.bolsa_cantidad * 0.9 && ahora() - r.bolsa_desde < dura) return;
      cerrarBolsa(id);
      await vaciarPorCerrar();
    }
    try {
      await apartar(id, false);
      if (r.estado === "sin-semillas") estado.cambiar(id, r.tipo === "almacen" ? { estado: "encendido", motivo: null } : { estado: "parado" });
    } catch (e) {
      const definitivo = e instanceof ErrorCartera && e.definitivo;
      // Sin conexión con la cartera se sigue como mucho lo que valdría una bolsa; después se suspende.
      const fiado = porHora(r.tipo, r.config, encendido(r), tarifa()) * (encendido(r) && r.tipo !== "almacen" ? 1 : 24) + 0.01;
      if ((!definitivo && estado.recurso(id).acumulado <= fiado) || r.estado === "sin-semillas") return;
      const motivo = definitivo ? e.message : "no se pudo hablar con la cartera";
      if (encendido(r) && r.tipo !== "almacen") await suspender(id);
      estado.cambiar(id, { estado: "sin-semillas", motivo });
      estado.anotar(r.cuenta, `«${r.nombre}» se suspendió: ${motivo}.`);
    }
  }

  return {
    medir,
    /** Un gasto que no depende del tiempo, como sacar un archivo a internet. */
    sumar(id, semillas) {
      const r = estado.recurso(id);
      if (r && semillas > 0) estado.cambiar(id, { acumulado: r.acumulado + semillas });
    },
    porCerrar: vaciarPorCerrar,
    /** Aparta para encender (o crear). Lanza si no hay Semillas o pasa de un límite. */
    preparar: (id) => enTurno(id, async () => {
      medir(id);
      cerrarBolsa(id);
      await vaciarPorCerrar();
      await apartar(id, true);
    }),
    /** Al parar: cobra lo usado, devuelve el resto y aparta solo lo del disco. */
    pasarAParado: (id) => enTurno(id, async () => {
      cerrarBolsa(id);
      await vaciarPorCerrar();
      await revisar(id);
    }),
    cerrar: (id) => enTurno(id, async () => {
      medir(id);
      cerrarBolsa(id);
      await vaciarPorCerrar();
    }),
    revisar: (id) => enTurno(id, () => revisar(id)),
    /** Tras un corte: devuelve entero lo que la base tiene apartado y este nodo ya no conoce. */
    async conciliar() {
      await vaciarPorCerrar();
      const mias = new Set(estado.recursos().map((r) => r.bolsa).filter(Boolean));
      let n = 0;
      for (const a of await cartera.abiertas()) {
        if (mias.has(a.reserva) || ahora() - Date.parse(a.creada) < 15 * 60_000) continue;
        await cartera.liquidar(a.reserva, 0);
        n += 1;
      }
      return n;
    },
    /** Un gasto suelto (una pregunta a la IA): aparta el máximo, hace el trabajo y cobra lo medido. */
    async suelto(cuenta, servicio, maximo, clave, trabajo) {
      const tope = arriba(maximo);
      const reserva = await cartera.reservar(cuenta, servicio, tope, clave);
      // Si el nodo muere a mitad, `conciliar` la devuelve entera.
      let gasto = 0;
      try {
        const { gasto: real, ...resto } = await trabajo();
        gasto = Math.min(tope, arriba(real));
        return { ...resto, gasto };
      } finally {
        estado.q("insert or ignore into por_cerrar values (?, ?)").run(reserva, gasto);
        await vaciarPorCerrar();
      }
    },
  };
}
