/**
 * internet-gratuito/vinculo-publico-real — el enlace público sobre la app nativa: red local y Bluetooth (INT1222-B · 2026-12-22).
 * ═══════════════════════════════════════════════════════════════════════════════════════════
 * Contrato: `architecture/internet-gratuito-malla-1222.md` §2.5. La lógica vive en `vinculo-publico` y `bluetooth-publico`;
 * aquí solo se conectan con los comandos que la app ya tiene, así que no pide una versión nueva.
 *
 * Los textos `ig.*` llegan por los dos canales de siempre: sus motores los apartan y llaman a `recibirPublico`.
 */

import { COMANDO_ABRIR_BLE, COMANDO_CERRAR_BLE, COMANDO_ENVIAR_BLE, COMANDO_ESTADO_BLE, EVENTO_CAMBIO_BLE, LIMITES_BLE_DEFECTO, leerEstadoBle, limitesPropiosBle, type EstadoBleNativo } from "@/lib/malla/bluetooth-directo";
import { LIMITES_CANAL_ANTERIOR, PUERTO_CANAL_NATIVO, VIDA_LIGADURA_MS, ipLocal, leerLimites, type LimitesCanal, type VecinoMinimo } from "@/lib/malla/red-local-nativa";
import type { Resultado } from "@/lib/nativa/tipos";
import { blePublico, planBlePublico, type RegistroBlePublico } from "./bluetooth-publico";
import { crearIdentidadEfimera } from "./identidad-efimera";
import { crearVinculoPublico, type CarrilPublico, type TipoCarril, type VinculoPublico } from "./vinculo-publico";

const VUELTA_MS = 12_000;
/** INT1222-L · Sin internet y sin nadie todavía se mira más a menudo, pero solo un rato: después sería batería. */
const VUELTA_SOLA_MS = 3_000;
const VUELTAS_SOLA = 20;
/** Con una llamada por Bluetooth, lo ajeno deja el aire libre: una trama grande por segundo. */
const PAUSA_LLAMADA_MS = 1_000;
const TRAMA_GRANDE = 1_024;

export interface EntornoVinculo {
  llamar<T>(comando: string, args?: Record<string, unknown>): Promise<Resultado<T>>;
  escuchar?(evento: string, cb: (x: unknown) => void): Promise<() => void>;
  /** Esa IP o ese enlace Bluetooth ya es de los míos. */
  esPrivada(tipo: TipoCarril, direccion: string): boolean;
  enLlamada?(): boolean;
  verificar(sobre: unknown): Promise<{ cuerpo: unknown; huella: string } | null>;
  registro?: RegistroBlePublico;
  ahora?(): number;
  dormir?(ms: number): Promise<void>;
}

export interface NecesidadVinculo {
  /** Términos del internet gratuito aceptados. */
  activo(): boolean;
  terminos(): number;
  conInternet(): boolean;
  /** Ya se conoce alguna puerta (mía o ajena). */
  hayPuertas(): boolean;
}

export interface VinculoVivo {
  vinculo: VinculoPublico;
  recibir(tipo: TipoCarril, direccion: string, cuerpo: string): Promise<void>;
  /** Una vuelta: abrir o cerrar Bluetooth y saludar. */
  vuelta(): Promise<void>;
  detener(): void;
}

export function crearVinculoVivo(necesidad: NecesidadVinculo, env: EntornoVinculo): VinculoVivo {
  const ahora = env.ahora ?? (() => Date.now());
  const dormir = env.dormir ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const registro = env.registro ?? blePublico;

  const puertos = new Map<string, number>();
  let limitesRed: LimitesCanal = LIMITES_CANAL_ANTERIOR;
  const red: CarrilPublico = {
    tipo: "nativo",
    async candidatos() {
      const r = await env.llamar<{ vecinos?: VecinoMinimo[]; max_cuerpo?: number }>("malla_local_estado");
      if (!r.ok || !r.valor) return [];
      if (typeof r.valor.max_cuerpo === "number") limitesRed = leerLimites(r.valor);
      const lista = (Array.isArray(r.valor.vecinos) ? r.valor.vecinos : []).filter((v) => v.neurona === null && v.canal !== false && ipLocal(v.ip) === v.ip);
      puertos.clear();
      for (const v of lista) puertos.set(v.ip, v.puerto);
      return lista.map((v) => v.ip);
    },
    esPrivada: (ip) => env.esPrivada("nativo", ip),
    async enviar(ip, json) {
      const r = await env.llamar<{ ms: number }>("malla_local_enviar", { ip, puerto: puertos.get(ip) || PUERTO_CANAL_NATIVO, json });
      return r.ok ? { ok: true, ms: Number(r.valor?.ms) || 0 } : { ok: false, motivo: r.motivo };
    },
    limites: () => limitesRed,
  };

  let estadoBle: EstadoBleNativo | null = null;
  const leerBle = async (): Promise<EstadoBleNativo | null> => {
    const r = await env.llamar<unknown>(COMANDO_ESTADO_BLE);
    estadoBle = r.ok ? leerEstadoBle(r.valor) : null;
    if (estadoBle) registro.podar(estadoBle, ahora());
    return estadoBle;
  };
  const publicosBle = (): string[] => (estadoBle?.enlaces ?? []).filter((e) => registro.esPublico(e)).map((e) => e.id);
  const ble: CarrilPublico = {
    tipo: "ble",
    candidatos: async () => publicosBle(),
    esPrivada: (enlace) => env.esPrivada("ble", enlace) || !!estadoBle?.enlaces.find((e) => e.id === enlace)?.neurona,
    async enviar(enlace, json) {
      if (json.length > TRAMA_GRANDE && env.enLlamada?.()) await dormir(PAUSA_LLAMADA_MS);
      const r = await env.llamar<{ ms: number }>(COMANDO_ENVIAR_BLE, { enlace, json });
      return r.ok ? { ok: true, ms: Number(r.valor?.ms) || 0 } : { ok: false, motivo: r.motivo };
    },
    limites: () => (estadoBle ? limitesPropiosBle(estadoBle) : LIMITES_BLE_DEFECTO),
  };

  const vinculo = crearVinculoPublico({
    ahora,
    dormir,
    activo: necesidad.activo,
    terminos: necesidad.terminos,
    crearIdentidad: () => crearIdentidadEfimera(ahora),
    verificar: env.verificar,
    carriles: [red, ble],
  });

  /** Enlaces Bluetooth por los que ha llegado algo público, y cuándo. */
  const contestan = new Map<string, number>();
  let fracasos = 0;
  let ultimoIntento = -Infinity;
  async function gestionarBle(): Promise<void> {
    const estado = await leerBle();
    if (!estado) return;
    for (const id of [...contestan.keys()]) if (!estado.enlaces.some((e) => e.id === id)) contestan.delete(id);
    const plan = planBlePublico({
      estado,
      registro,
      activo: necesidad.activo(),
      necesita: !necesidad.conInternet() && !necesidad.hayPuertas(),
      contesta: (id) => ahora() - (contestan.get(id) ?? -Infinity) < VIDA_LIGADURA_MS,
      fracasos,
      ultimoIntento,
      ahora: ahora(),
    });
    for (const enlace of plan.cerrar) await env.llamar(COMANDO_CERRAR_BLE, { enlace });
    if (!plan.abrir) return;
    ultimoIntento = ahora();
    fracasos += 1; // hasta que alguien conteste
    registro.abriendo(plan.abrir, ultimoIntento);
    await env.llamar(COMANDO_ABRIR_BLE, { vecino: plan.abrir });
  }

  let ocupado = false;
  let ultima = -Infinity;
  let rapidas = VUELTAS_SOLA;
  async function vuelta(): Promise<void> {
    if (ocupado) return;
    ocupado = true;
    ultima = ahora();
    try {
      // Apagado y sin nada abierto no se toca la radio.
      if (necesidad.activo() || vinculo.miId() || publicosBle().length) await gestionarBle();
      await vinculo.refrescar();
    } catch {
      /* sin ese medio, la malla sigue como siempre */
    } finally {
      ocupado = false;
    }
  }

  const bajas: Array<() => void> = [];
  let vivo = true;
  // Un enlace que se acaba de abrir se saluda ya: el otro aparato espera poco antes de tratarlo como privado.
  const alCambioBle = (x: unknown): void => {
    const e = leerEstadoBle(x);
    if (!e || !necesidad.activo()) return;
    const antes = new Set(publicosBle());
    estadoBle = e;
    if (publicosBle().some((id) => !antes.has(id))) void vinculo.refrescar().catch(() => undefined);
  };
  void env.escuchar?.(EVENTO_CAMBIO_BLE, alCambioBle).then((q) => (vivo ? bajas.push(q) : q())).catch(() => undefined);
  const reloj = setInterval(() => {
    const solo = necesidad.activo() && !necesidad.conInternet() && !vinculo.vecinos().length;
    if (!solo) rapidas = VUELTAS_SOLA;
    if ((solo && rapidas-- > 0) || ahora() - ultima >= VUELTA_MS) void vuelta();
  }, VUELTA_SOLA_MS);
  bajas.push(() => clearInterval(reloj));

  return {
    vinculo,
    vuelta,
    async recibir(tipo, direccion, cuerpo) {
      if (!necesidad.activo()) return;
      if (tipo === "ble" && !ble.esPrivada(direccion)) {
        registro.marcar(direccion);
        contestan.set(direccion, ahora());
        fracasos = 0;
      }
      await vinculo.recibir(tipo, direccion, cuerpo);
    },
    detener() {
      vivo = false;
      for (const b of bajas.splice(0)) b();
      void vinculo.cerrar().catch(() => undefined);
    },
  };
}

let actual: VinculoVivo | null = null;

/** Arranca el enlace público de esta página. Solo tiene sentido en la app nativa: el navegador no abre ni oye estos canales. */
export async function iniciarVinculoPublico(necesidad: NecesidadVinculo): Promise<VinculoVivo> {
  actual?.detener();
  const [{ puenteNativo }, { redLocalNativaActiva }, { bluetoothDirectoActivo }] = await Promise.all([
    import("@/lib/nativa/puente"),
    import("@/lib/malla/red-local-nativa-motor"),
    import("@/lib/malla/bluetooth-directo-motor"),
  ]);
  const p = puenteNativo();
  const v = crearVinculoVivo(necesidad, {
    llamar: (c, a) => p.llamar(c, a),
    escuchar: (e, cb) => p.escuchar(e, cb),
    esPrivada: (tipo, d) =>
      tipo === "ble"
        ? !!bluetoothDirectoActivo()?.instantanea().ligaduras.some((l) => l.enlace === d)
        : !!redLocalNativaActiva()?.instantanea().ligaduras.some((l) => l.ip === d),
    enLlamada: () => bluetoothDirectoActivo()?.enLlamada?.() === true,
    verificar: async (sobre) => {
      const { unwrapSigned } = await import("@/ai/astraura/mesh/mesh-identity");
      const r = await unwrapSigned(sobre);
      return (sobre as { v?: unknown } | null)?.v === 2 && r.verified && r.fp ? { cuerpo: r.body, huella: r.fp } : null;
    },
  });
  const detener = v.detener;
  actual = {
    ...v,
    detener() {
      detener();
      if (actual?.vinculo === v.vinculo) actual = null;
    },
  };
  void actual.vuelta();
  return actual;
}

/** Un texto `ig.*` que llegó por la red local (IP) o por Bluetooth (enlace). */
export async function recibirPublico(tipo: TipoCarril, direccion: string, cuerpo: string): Promise<void> {
  await actual?.recibir(tipo, direccion, cuerpo);
}
