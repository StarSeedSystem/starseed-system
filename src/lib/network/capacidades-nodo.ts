/**
 * capacidades-nodo.ts — Capacidades de cada nodo en la red mesh.
 * Anuncio, deliberación con BitNet, reflejo con Needle y resumen de red.
 */

import type { MedidaVoz } from "@/lib/aurora/medidas-voz"; // solo el tipo: este módulo sigue puro
import {
  disponibleBytes,
  normalizarOfertaAlmacen,
  ofertaVigente,
  puedeServirOferta,
  type OfertaCapacidadAlmacen,
} from "@/lib/almacenes/oferta";

export type MedioNodo = "navegador" | "mac" | "linux" | "android" | "ios" | "nube";

/** Ámbitos que un nodo puede servir (§7 del contrato de capas). */
export type AmbitoFicha = "propio" | "cuenta" | "publico";

/** Privacidad de la tarea que pregunta por candidatos (§5). */
export type PrivacidadConsulta = "privada" | "ambito" | "publica";

export interface InfoNeedle {
  version: string;
  adaptador?: string | null;
}

export interface InfoBitnet {
  tokPorS: number;
  ctx: number;
  ocupado: boolean;
}

export interface CapacidadesNodo {
  nodoId: string;
  medio: MedioNodo;
  needle: InfoNeedle | null;
  bitnet: InfoBitnet | null;
  jev: boolean;
  ramLibreMb: number;
  cpu: number;
  t: number;
  /** Capas instaladas en el almacén, "id@versión" (§7). Vacío = ninguna medida. */
  capas?: string[];
  /** tok/s MEDIDOS al usar cada capa; null = «sin medir», nunca se inventa. */
  tokS?: Record<string, number> | null;
  /** Batería en % [0-100]; null si el medio no la informa. */
  bateriaPct?: number | null;
  /** Pestaña oculta o proceso en 2.º plano (solo corre el reflejo, §4). */
  enSegundoPlano?: boolean;
  /** Qué ámbitos sirve este nodo (§7). */
  ambitos?: AmbitoFicha[];
  /** (VZF1015Q) Oído y habla MEDIDOS; sin medidas el campo no existe. */
  voz?: VozNodo;
  /** Disco libre en GB medido en el nodo; null/ausente = sin medir. */
  discoLibreGb?: number | null;
  /** Rutas de carpetas de almacenamiento en el nodo; vacío/ausente = sin medir. */
  almacen?: string[];
  /** (ALC1125F) Oferta de capacidad de almacenamiento activa; ausente = apagada. */
  ofertaAlmacen?: OfertaCapacidadAlmacen;
  /** Build de la capa que sirve el servidor local (web_corre). */
  capaBuild?: string;
  /** Versión de la app (interfaz). */
  appVersion?: string;
  /** Rol del aparato para pruebas: "aparato-de-prueba" | "director". */
  rol?: "aparato-de-prueba" | "director";
  /** Slots libres para inferencia local. */
  slotsLibres?: number;
}

/* ---- Radio de malla (firmware Meshtastic) ---- */

export type ViaRadio = "serial" | "ble" | "daemon";

/** Cómo llega ESTE aparato a una radio con firmware Meshtastic, y por qué. */
export interface ViaRadioMalla {
  via: ViaRadio;
  texto: string;
  /** Enseñar la guía de meshtasticd: solo donde sirve (Linux, o un equipo Linux de la red). */
  guia: boolean;
}

/** Cómo instalar el firmware como programa de Linux (meshtasticd). No se copia ni se descarga nada. */
export const MESHTASTICD_GUIA = "https://meshtastic.org/docs/software/linux/installation/";

export function elegirViaRadio(p: { os: string; mobile: boolean; webSerial: boolean; webBluetooth: boolean }): ViaRadioMalla {
  const linux = p.os === "linux";
  if (p.webBluetooth && (p.mobile || !p.webSerial)) {
    return { via: "ble", guia: false, texto: "En este aparato conviene Bluetooth: enciende la radio y elígela en la lista." };
  }
  if (p.webSerial) {
    const placa = linux
      ? " Si es una placa montada en el propio equipo, instala meshtasticd, activa su servidor web y usa «Nodo WiFi / daemon»."
      : "";
    return { via: "serial", guia: linux, texto: `En este aparato conviene USB: conecta la radio con un cable de datos.${placa}` };
  }
  return {
    via: "daemon",
    guia: true,
    texto: linux
      ? "Este navegador no llega a la radio por sí solo: instala meshtasticd (el firmware para Linux), activa su servidor web y escribe abajo su dirección."
      : "Este navegador no llega a la radio por sí solo: escribe abajo la dirección de un nodo con Wi-Fi o de un equipo Linux de tu red con meshtasticd.",
  };
}

/* ---- Voz medida (VZF1015Q · architecture/voz-fusionada-astraura.md §5) ---- */

/** Un oído que este nodo usó de verdad: sale de sus medidas, nunca de la ficha del motor. */
export interface OidoMedido {
  motor: string;
  /** Idiomas de los tramos medidos («es», «en»…). Vacío = ningún idioma medido aún. */
  idiomas: string[];
  /** Mediana de `tiempo-real-oido`, en la misma unidad con que lo anotó quien midió. */
  tiempoReal: number;
  /** true solo si alguna medida se tomó en flujo (con parciales). */
  flujo: boolean;
}

/** Una voz que este nodo usó de verdad (mediana del primer sonido medido, en ms). */
export interface HablaMedida { motor: string; primerSonidoMs: number }

/** Capacidades de voz MEDIDAS de un nodo (la de `FichaDispositivo` y la de `CapacidadesNodo`). */
export interface VozNodo { oido: OidoMedido[]; habla: HablaMedida[] }

/** La medida de `medidas-voz.ts`, más el idioma y el flujo cuando quien mide los conoce. */
export type MedidaVozEntrada = MedidaVoz & { idioma?: string; flujo?: boolean };

/** Una medida más vieja que esto ya no dice nada del motor de hoy (puede estar desinstalado). */
export const VOZ_VIGENCIA_MS = 7 * 24 * 60 * 60 * 1000;
export const VOZ_MEDIDAS_POR_MOTOR = 20; // las más recientes de cada motor entran en la mediana
export const VOZ_MAX_MOTORES = 8; // tope por lista: la ficha viaja en cada latido

const esPositivo = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v > 0;
const esMotor = (v: unknown): v is string => typeof v === "string" && v.trim() !== "" && v.length <= 64;
/** «es-ES» → «es»; lo que no parezca un idioma, fuera. */
const idiomaCorto = (v: unknown): string | null => {
  const base = typeof v === "string" ? v.trim().toLowerCase().split(/[-_]/)[0] : "";
  return /^[a-z]{2,3}$/.test(base) ? base : null;
};
const mediana = (valores: number[]): number => {
  const o = [...valores].sort((a, b) => a - b);
  const m = Math.floor(o.length / 2);
  return o.length % 2 ? o[m] : (o[m - 1] + o[m]) / 2;
};

/** Entradas válidas de una lista (quizá ajena): sin motor o sin número, fuera; cada motor, una vez. */
function entradas<T extends { motor: string }>(lista: unknown, leer: (r: Record<string, unknown>, motor: string) => T | null): T[] {
  const salida: T[] = [];
  for (const e of Array.isArray(lista) ? lista : []) {
    const r = (e && typeof e === "object" ? e : {}) as Record<string, unknown>;
    const motor = r.motor;
    const t = esMotor(motor) && !salida.some((s) => s.motor === motor) ? leer(r, motor) : null;
    if (t) salida.push(t);
  }
  return salida.slice(0, VOZ_MAX_MOTORES);
}

/**
 * Sanea una `voz` (la propia o la que llega de otra neurona). Nunca lanza: lo que no
 * encaja se descarta y, si no queda ningún motor, devuelve undefined (no se anuncia).
 */
export function normalizarVoz(x: unknown): VozNodo | undefined {
  try {
    const o = (x && typeof x === "object" ? x : {}) as { oido?: unknown; habla?: unknown };
    const oido = entradas<OidoMedido>(o.oido, (r, motor) => {
      if (!esPositivo(r.tiempoReal)) return null;
      const idiomas = new Set((Array.isArray(r.idiomas) ? r.idiomas : []).map(idiomaCorto).filter((i): i is string => i !== null));
      return { motor, idiomas: [...idiomas].sort().slice(0, 30), tiempoReal: Number(r.tiempoReal.toPrecision(3)), flujo: r.flujo === true };
    });
    const habla = entradas<HablaMedida>(o.habla, (r, motor) =>
      esPositivo(r.primerSonidoMs) ? { motor, primerSonidoMs: Math.max(1, Math.round(r.primerSonidoMs)) } : null,
    );
    return oido.length > 0 || habla.length > 0 ? { oido, habla } : undefined;
  } catch {
    return undefined;
  }
}

/**
 * vozMedida — de las medidas de `medidas-voz.ts` a la `voz` que anuncia el nodo. Puro y
 * con reloj inyectable. Solo cuenta lo medido en `neurona` dentro de la vigencia: un motor
 * sin medidas no aparece aunque esté configurado, y sin ninguna medida devuelve undefined.
 * El oído sale de `tiempo-real-oido` y la habla de `primer-sonido` (mediana de las últimas).
 */
export function vozMedida(
  medidas: readonly MedidaVozEntrada[] | null | undefined,
  opciones: { neurona?: string; ahora?: number; vigenciaMs?: number } = {},
): VozNodo | undefined {
  try {
    const ahora = opciones.ahora ?? Date.now();
    const vigencia = opciones.vigenciaMs ?? VOZ_VIGENCIA_MS;
    const porMotor = (tipo: MedidaVoz["tipo"]): [string, MedidaVozEntrada[]][] => {
      const grupos = new Map<string, MedidaVozEntrada[]>();
      for (const m of Array.isArray(medidas) ? medidas : []) {
        if (!m || m.tipo !== tipo || !esMotor(m.motor) || !esPositivo(m.valor)) continue;
        if (opciones.neurona !== undefined && m.neurona !== opciones.neurona) continue;
        if (typeof m.timestamp !== "number" || m.timestamp > ahora || ahora - m.timestamp > vigencia) continue;
        grupos.set(m.motor, [...(grupos.get(m.motor) ?? []), m]);
      }
      const ultimas = (l: MedidaVozEntrada[]) => [...l].sort((a, b) => a.timestamp - b.timestamp).slice(-VOZ_MEDIDAS_POR_MOTOR);
      return Array.from(grupos, ([motor, lista]) => [motor, ultimas(lista)]);
    };
    const oido = porMotor("tiempo-real-oido")
      .map(([motor, l]) => ({ motor, idiomas: l.map((m) => m.idioma), tiempoReal: mediana(l.map((m) => m.valor)), flujo: l.some((m) => m.flujo === true) }))
      .sort((a, b) => a.motor.localeCompare(b.motor));
    const habla = porMotor("primer-sonido")
      .map(([motor, l]) => ({ motor, primerSonidoMs: mediana(l.map((m) => m.valor)) }))
      .sort((a, b) => a.primerSonidoMs - b.primerSonidoMs || a.motor.localeCompare(b.motor));
    return normalizarVoz({ oido, habla });
  } catch {
    return undefined;
  }
}

export interface MensajeCapacidades {
  tema: "astraura/capacidades";
  origen: string;
  payload: CapacidadesNodo;
  t: number;
}

export interface ResumenRed {
  nodos: number;
  conNeedle: number;
  conBitnet: number;
  conJev: number;
  /** (ALC1125F) Nodos con una oferta de almacenamiento activa. */
  conAlmacen: number;
  adaptadorMasNuevo: string | null;
}

/** Entrada MEDIDA para construir la ficha; todo lo externo se inyecta (nada de red/disco aquí). */
export interface DatosFichaNodo {
  nodoId: string;
  medio: MedioNodo;
  capas?: string[];
  tokS?: Record<string, number> | null;
  ramLibreMb?: number;
  cpu?: number;
  bateriaPct?: number | null;
  enSegundoPlano?: boolean;
  jev?: boolean;
  /** Si el llamador ya sabe el estado exacto de Needle/BitNet, manda sobre lo derivado de `capas`. */
  needle?: InfoNeedle | null;
  bitnet?: InfoBitnet | null;
  ambitos?: AmbitoFicha[];
  /** Voz medida (`vozMedida`); vacía o ausente → la ficha no la anuncia. */
  voz?: VozNodo;
  /** Disco libre en GB medido en el nodo; null/ausente = sin medir. */
  discoLibreGb?: number | null;
  /** Rutas de carpetas de almacenamiento en el nodo; vacío/ausente = sin medir. */
  almacen?: string[];
  /** (ALC1125F) Oferta de capacidad de almacenamiento activa; ausente = apagada. */
  ofertaAlmacen?: OfertaCapacidadAlmacen;
  /** Build de la capa que sirve el servidor local (web_corre). */
  capaBuild?: string;
  /** Versión de la app (interfaz). */
  appVersion?: string;
  /** Rol del aparato para pruebas: "aparato-de-prueba" | "director". */
  rol?: "aparato-de-prueba" | "director";
  /** Slots libres para inferencia local. */
  slotsLibres?: number;
}

/**
 * Construye la ficha del nodo con datos medidos. Sin dato → null/omitido,
 * nunca un número inventado (§7: «sin medir» si no hay dato).
 */
export function crearFichaNodo(d: DatosFichaNodo): CapacidadesNodo {
  const capas = d.capas ?? [];
  const capaNeedle = capas.find((c) => c.toLowerCase().startsWith("needle"));
  const versionNeedle = capaNeedle?.split("@")[1]?.split("#")[0];
  const tokBitnet = d.tokS?.["bitnet"];
  const voz = normalizarVoz(d.voz);
  const ofertaAlmacen = normalizarOfertaAlmacen(d.ofertaAlmacen);
  return {
    nodoId: d.nodoId,
    medio: d.medio,
    needle: d.needle !== undefined ? d.needle : versionNeedle ? { version: versionNeedle } : null,
    bitnet:
      d.bitnet !== undefined
        ? d.bitnet
        : typeof tokBitnet === "number"
          ? { tokPorS: tokBitnet, ctx: 0, ocupado: false }
          : null,
    jev: d.jev ?? false,
    ramLibreMb: d.ramLibreMb ?? 0,
    cpu: d.cpu ?? 0,
    t: Date.now(),
    capas,
    tokS: d.tokS ?? null,
    bateriaPct: d.bateriaPct ?? null,
    enSegundoPlano: d.enSegundoPlano ?? false,
    ambitos: d.ambitos ?? ["propio"],
    ...(voz ? { voz } : {}),
    ...(d.discoLibreGb !== undefined ? { discoLibreGb: d.discoLibreGb } : {}),
    ...(d.almacen !== undefined ? { almacen: d.almacen } : {}),
    ...(ofertaAlmacen ? { ofertaAlmacen } : {}),
    ...(d.capaBuild !== undefined ? { capaBuild: d.capaBuild } : {}),
    ...(d.appVersion !== undefined ? { appVersion: d.appVersion } : {}),
    ...(d.rol !== undefined ? { rol: d.rol } : {}),
    ...(d.slotsLibres !== undefined ? { slotsLibres: d.slotsLibres } : {}),
  };
}

/** Tope del anuncio comprimido por Meshtastic (§6/§7: ≤ 200 B, nunca pesos). */
export const FICHA_COMPACTA_MAX_BYTES = 200;

function bytesDe(s: string): number {
  return new TextEncoder().encode(s).length;
}

/** Código corto del público de una oferta de almacén: p=privada, g=grupo, m=comunidad, u=pública. */
function codigoAmbitoOferta(ambito: string): string {
  return ambito === "grupo" ? "g" : ambito === "comunidad" ? "m" : ambito === "publica" ? "u" : "p";
}

/**
 * Serializa la ficha a una línea compacta ASCII ≤ 200 bytes para LoRa/Meshtastic.
 * Formato: `v1|id8|med|n<verNeedle>|t<tokBitnet>|r<ramMb>|b<bat>|g<0/1>|a<ambitos>|capas…`
 * La oferta de almacén añade `o<ambito><GB disponibles>` solo si sigue vigente.
 * Si no cabe, recorta la lista de capas por la cola (la base siempre cabe).
 */
export function fichaCompacta(f: CapacidadesNodo, ahoraMs: number = Date.now()): string {
  const ambitos = (f.ambitos ?? [])
    .map((a) => (a === "propio" ? "p" : a === "cuenta" ? "c" : "u"))
    .join("");
  const oferta = f.ofertaAlmacen;
  const ofertaBytes = oferta && ofertaVigente(oferta, ahoraMs) ? disponibleBytes(oferta) : 0;
  const base = [
    "v1",
    f.nodoId.slice(0, 8),
    f.medio.slice(0, 3),
    f.needle ? `n${f.needle.version}` : "n-",
    f.tokS?.["bitnet"] != null ? `t${Math.round(f.tokS["bitnet"])}` : f.bitnet ? `t${Math.round(f.bitnet.tokPorS)}` : "t-",
    `r${Math.round(f.ramLibreMb)}`,
    f.bateriaPct == null ? "b-" : `b${Math.round(f.bateriaPct)}`,
    f.enSegundoPlano ? "g1" : "g0",
    `a${ambitos}`,
    ...(oferta && ofertaBytes > 0
      ? [`o${codigoAmbitoOferta(oferta.ambito)}${Math.max(0, Math.round(ofertaBytes / 1e9))}`]
      : []),
  ].join("|");
  const capas = [...(f.capas ?? [])];
  let salida = base;
  while (capas.length > 0) {
    const intento = `${base}|${capas.join(",")}`;
    if (bytesDe(intento) <= FICHA_COMPACTA_MAX_BYTES) {
      salida = intento;
      break;
    }
    capas.pop();
  }
  return salida;
}

/**
 * Regla de privacidad (§5): lo privado solo va a dispositivos de la cuenta o a
 * servidores propios de la persona; lo demás no restringe el destino.
 */
export function permitePrivacidad(ambitos: AmbitoFicha[] | undefined, privacidad: PrivacidadConsulta): boolean {
  if (privacidad !== "privada") return true;
  const a = ambitos ?? [];
  return a.includes("propio") || a.includes("cuenta");
}

/** Candidatos para una tarea, ya filtrados por privacidad (§7). */
export function filtrarPorPrivacidad(
  nodos: CapacidadesNodo[],
  privacidad: PrivacidadConsulta,
): CapacidadesNodo[] {
  return nodos.filter((n) => permitePrivacidad(n.ambitos, privacidad));
}

export interface OpcionesPublicacionCapacidades {
  /** Mide la ficha actual; null = nada que anunciar ahora. */
  obtenerFicha: () => CapacidadesNodo | null | Promise<CapacidadesNodo | null>;
  /** Envío por la malla (peers WebRTC / `setupConcienciaSync.publicarCapacidades`). */
  publicarMalla: (ficha: CapacidadesNodo) => void;
  /** Envío al servidor de malla propio (recibe la línea compacta). */
  publicarServidorMalla?: (compacta: string) => void;
  /** Por defecto 20 min (§7). */
  intervaloMs?: number;
  /** Inyectable para pruebas; por defecto setInterval/clearInterval. */
  programar?: (cb: () => void, ms: number) => () => void;
}

export interface PublicacionCapacidades {
  /** Publica ya mismo (úsese al arrancar y cuando cambian las capas). */
  ahora: () => Promise<void>;
  /** Detiene el latido periódico. */
  detener: () => void;
}

/**
 * Publica la ficha al arrancar, cada `intervaloMs` (20 min por defecto) y cuando
 * el llamador invoque `ahora()` (p. ej. al cambiar las capas instaladas).
 * Viaja por la malla y el servidor de malla; NUNCA por Supabase en cada latido
 * (presupuesto de Supabase, §7): este módulo no recibe ni conoce Supabase.
 */
export function iniciarPublicacionCapacidades(
  opciones: OpcionesPublicacionCapacidades,
): PublicacionCapacidades {
  const intervalo = opciones.intervaloMs ?? 20 * 60 * 1000;
  const programar =
    opciones.programar ??
    ((cb: () => void, ms: number) => {
      const id = setInterval(cb, ms);
      return () => clearInterval(id);
    });
  let enVuelo = false;
  let cancelada = false;
  const publicar = async () => {
    if (enVuelo || cancelada) return;
    enVuelo = true;
    try {
      const ficha = await opciones.obtenerFicha();
      if (!ficha) return;
      const ahora = Date.now();
      opciones.publicarMalla(ficha);
      opciones.publicarServidorMalla?.(fichaCompacta(ficha, ahora));
    } finally {
      enVuelo = false;
    }
  };
  void publicar();
  const cancelar = programar(() => {
    void publicar();
  }, intervalo);
  return {
    ahora: publicar,
    detener: () => {
      cancelada = true;
      cancelar();
    },
  };
}

export function anunciar(cap: CapacidadesNodo): MensajeCapacidades {
  return {
    tema: "astraura/capacidades",
    origen: cap.nodoId,
    payload: cap,
    t: cap.t,
  };
}

export function elegirDeliberador(nodos: CapacidadesNodo[], ahora: number): CapacidadesNodo | null {
  const candidatos = nodos.filter((n) => {
    if (!n.bitnet || n.bitnet.ocupado) return false;
    const diffMs = ahora - n.t;
    return diffMs >= 0 && diffMs < 60000;
  });

  if (candidatos.length === 0) return null;

  candidatos.sort((a, b) => {
    const diffTok = b.bitnet!.tokPorS - a.bitnet!.tokPorS;
    if (diffTok !== 0) return diffTok;
    const diffCpu = a.cpu - b.cpu;
    if (diffCpu !== 0) return diffCpu;
    return b.ramLibreMb - a.ramLibreMb;
  });

  return candidatos[0];
}

export function elegirReflejo(nodos: CapacidadesNodo[], miNodoId?: string): CapacidadesNodo | null {
  if (miNodoId) {
    const propio = nodos.find((n) => n.nodoId === miNodoId && n.needle !== null);
    if (propio) return propio;
  }

  const conNeedle = nodos.filter((n) => n.needle !== null);
  if (conNeedle.length === 0) return null;

  conNeedle.sort((a, b) => {
    const aNube = a.medio === "nube" ? 1 : 0;
    const bNube = b.medio === "nube" ? 1 : 0;
    if (aNube !== bNube) return aNube - bNube;
    const diffT = b.t - a.t;
    if (diffT !== 0) return diffT;
    return b.ramLibreMb - a.ramLibreMb;
  });

  return conNeedle[0];
}

export {
  NODOS_INFERENCIA_LOCAL_STORAGE,
  nodoConBase,
  resumenDisponibles,
  elegirNodo,
  type NodoInferenciaLocal,
  type OpcionesElegirNodo,
  type OpcionesResumenInferencia,
  type ResumenNodosInferencia,
  type TransporteInferencia,
} from "./inferencia-local";

export function resumenRed(nodos: CapacidadesNodo[], ahoraMs: number = Date.now()): ResumenRed {
  const conNeedle = nodos.filter((n) => n.needle !== null);
  const conBitnet = nodos.filter((n) => n.bitnet !== null);
  const conJev = nodos.filter((n) => n.jev);
  const conAlmacen = nodos.filter((n) => {
    const oferta = n.ofertaAlmacen;
    return !!oferta && puedeServirOferta(oferta, { cuentaId: oferta.cuentaId }, { ahoraMs });
  });

  const conAdaptador = conNeedle.filter(
    (n) => typeof n.needle?.adaptador === "string" && n.needle.adaptador.trim() !== ""
  );

  conAdaptador.sort((a, b) => {
    const vComp = (b.needle?.version || "").localeCompare(a.needle?.version || "", undefined, { numeric: true });
    return vComp !== 0 ? vComp : b.t - a.t;
  });

  return {
    nodos: nodos.length,
    conNeedle: conNeedle.length,
    conBitnet: conBitnet.length,
    conJev: conJev.length,
    conAlmacen: conAlmacen.length,
    adaptadorMasNuevo: conAdaptador.length > 0 ? conAdaptador[0].needle!.adaptador! : null,
  };
}

/* ── Tu teléfono en el computador · NectarLink (REP-offhive-nectarlink) ──
 * Programa aparte (GPL-3.0): StarSeed enlaza su descarga oficial y no lleva código suyo. */

export type SistemaAparato = "macos" | "windows" | "linux" | "android" | "ios" | "otro";

export interface AparatoTelefono {
  id: string;
  nombre: string;
  /** Plataforma tal como la publica la neurona («macOS», «Windows»…). */
  plataforma: string;
  enLinea: boolean;
  /** Nodo sin escritorio: no puede enseñar las ventanas del teléfono. */
  servidor?: boolean;
}

export interface DescargaNectarLink {
  url: string;
  /** Cómo reconocer el archivo en la página oficial, que cambia con cada versión. */
  archivo: string;
  ocupa: string;
  requisito: string;
  aviso: string;
}

export type PlanTelefono =
  | { modo: "aqui"; descarga: DescargaNectarLink; companero: AparatoTelefono | null; texto: string }
  | { modo: "desde-otro"; aparato: AparatoTelefono; texto: string }
  | { modo: "no-disponible"; texto: string };

/** Sistema a partir de la plataforma de la neurona, de `detectOS()` o del texto del navegador. */
export function sistemaAparato(plataforma: string): SistemaAparato {
  const p = (plataforma || "").toLowerCase();
  if (/smart-?tv|tizen|web0s|webos|android ?tv|cros|chrome ?os/.test(p)) return "otro";
  if (p.includes("android")) return "android";
  if (/iphone|ipad|^ios/.test(p)) return "ios";
  if (p.includes("windows")) return "windows";
  if (/mac ?os|macintosh/.test(p)) return "macos";
  return p.includes("linux") ? "linux" : "otro";
}

const PAGINA_NECTARLINK = "https://github.com/offhive/nectarlink/releases/latest";

/** Requisitos de la ficha aprobada; tamaños aproximados de los archivos de la versión 0.1.8. */
const DESCARGAS_NECTARLINK: Record<"macos" | "windows" | "linux" | "android", DescargaNectarLink> = {
  macos: {
    url: PAGINA_NECTARLINK, archivo: "para macOS («.dmg»)", ocupa: "unos 82 MB", requisito: "macOS 14.4 o posterior",
    aviso: "No lleva la firma de Apple: el Mac te avisará la primera vez que lo abras.",
  },
  windows: {
    url: PAGINA_NECTARLINK, archivo: "para Windows («.exe»)", ocupa: "unos 39 MB", requisito: "Windows 10 (2004) o posterior, de 64 bits",
    aviso: "Windows puede mostrar un aviso al abrir el instalador.",
  },
  linux: {
    url: PAGINA_NECTARLINK, archivo: "que corresponda a tu sistema", ocupa: "unos 64 MB",
    requisito: "Ubuntu 24.04, Debian 13, Fedora 40 o posteriores, de 64 bits",
    aviso: "En Flatpak algunas funciones piden permisos extra o no funcionan.",
  },
  android: {
    url: PAGINA_NECTARLINK, archivo: "para Android («.apk»)", ocupa: "unos 64 MB", requisito: "Android 8 o posterior",
    aviso: "Android te pedirá permiso para instalar una app que no viene de su tienda.",
  },
};

/** Elige cómo usar el teléfono desde el computador en ESTE aparato, con los demás aparatos de la cuenta. */
export function planTelefonoEnComputador(aqui: SistemaAparato, otros: readonly AparatoTelefono[]): PlanTelefono {
  const enLineaPrimero = [...otros].sort((a, b) => Number(b.enLinea) - Number(a.enLinea));
  const computador = enLineaPrimero.find((a) => !a.servidor && ["macos", "windows", "linux"].includes(sistemaAparato(a.plataforma))) ?? null;
  const telefono = enLineaPrimero.find((a) => sistemaAparato(a.plataforma) === "android") ?? null;
  if (aqui === "android") {
    return { modo: "aqui", descarga: DESCARGAS_NECTARLINK.android, companero: computador,
      texto: `Instálalo en este teléfono y también en ${computador ? `«${computador.nombre}»` : "tu computador (Mac, Windows o Linux)"}.` };
  }
  if (aqui === "macos" || aqui === "windows" || aqui === "linux") {
    return { modo: "aqui", descarga: DESCARGAS_NECTARLINK[aqui], companero: telefono,
      texto: `Instálalo en este computador y también en ${telefono ? `«${telefono.nombre}»` : "tu teléfono Android"}.` };
  }
  if (computador?.enLinea) {
    return { modo: "desde-otro", aparato: computador,
      texto: `Este aparato no puede ejecutarlo. Ábrelo en «${computador.nombre}» y úsalo desde aquí con el control remoto de StarSeed.` };
  }
  return { modo: "no-disponible",
    texto: computador
      ? `Este aparato no puede ejecutarlo y «${computador.nombre}» no está en línea. Enciéndelo con StarSeed abierto para usarlo desde aquí.`
      : "Este aparato no puede ejecutarlo. Hace falta un teléfono Android y un computador tuyo con Mac, Windows o Linux y StarSeed abierto." };
}
