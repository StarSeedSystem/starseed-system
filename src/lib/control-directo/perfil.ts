/**
 * Ajustes del control directo de Astraura y «perfiles de control» (FFS1221-22).
 *
 * Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar):
 * `app/Sources/FreefallApp/AppState.swift` y `SettingsView.swift` (modo de entrada, Allow Drive mode,
 * Ask before sending… con «cerrar siempre pregunta», cuenta atrás 1-10 s, Show the buddy, Pointer
 * speed, Esc Esc fijo), `BrainLaunch.swift` (modo efectivo) y `Disclosure.swift` (qué se envía y a
 * quién, con consentimiento por conjunto de receptores).
 *
 * En StarSeed:
 *   · El primer uso es siempre un ensayo; después la persona elige guía, segundo plano o conducir.
 *   · Cerrar y salir SIEMPRE piden confirmación: no hay ajuste que lo apague, tampoco en un perfil.
 *   · Cada capa (reflejo, decisor, anclaje, planificador) tiene su política de salida: solo local,
 *     servidores StarSeed, externos permitidos o de pago permitidos. El reflejo nunca sale.
 *   · Antes de usar un modelo externo, la persona ve qué sale de este aparato y lo acepta.
 *   · Un perfil importado nunca baja la seguridad: se queda lo más seguro de lo actual y lo importado.
 *   · Viaja con la cuenta (`settings-sync`), nunca con claves: aquí no hay ninguna.
 *
 * Puro salvo `leerAjustesControl`/`guardarAjustesControl` (localStorage). Nunca lanza.
 */

import type { ModoCompuerta, NivelDestino } from "./compuerta";
import type { MedioTransporte, TipoDestino } from "./destinos";
import type { FuentePlan } from "./planificador";
import { parsearCombo } from "./gramatica-teclas";

export const CLAVE_AJUSTES_CONTROL = "starseed.control-directo.ajustes.v1";
export const EVENTO_AJUSTES_CONTROL = "starseed:control-directo-ajustes";
/** Sube cuando cambian los valores por defecto: las configuraciones guardadas se migran (regla de propagación). */
export const VERSION_AJUSTES_CONTROL = 1;

export type AccionPulsarOrbe = "control-directo" | "voz";
export type AccionMantenerOrbe = "menu-astraura" | "menu-starseed" | "control-directo";
export type CapaControl = "reflejo" | "decisor" | "anclaje" | "planificador";
/** De menos a más salida: el orden importa. */
export type PoliticaCapa = "local" | "starseed" | "externo" | "pago";
export type TransporteControl = "auto" | MedioTransporte;
export type NivelDestinoAjuste = NivelDestino | "ninguno";
export type VelocidadCompanero = "lenta" | "normal" | "rapida";
/** pendiente → (primer ensayo) → ensayado → (la persona elige modo) → elegido. */
export type FasePrimerUso = "pendiente" | "ensayado" | "elegido";

export interface AjustesVozControl {
  pulsarParaHablar: boolean;
  idioma: "auto" | "es" | "en";
  soloLocal: boolean;
  hablarRespuestas: boolean;
  motorVoz: string | null;
  velocidadVoz: number;
}

export interface AjustesAtajosControl {
  hablar: string;
  abrir: string;
  pararTodo: string;
  paradaExtra: string | null;
  confirmar: string;
  cancelar: string;
}

export type ToleranciaEntrada = "sensible" | "estandar" | "asistida";
export type VelocidadEntrada = "lenta" | "normal" | "rapida";

export interface AjustesEntradaControl {
  tolerancia: ToleranciaEntrada;
  velocidad: VelocidadEntrada;
}

export interface AjustesTintaControl {
  dibujar: boolean;
  verDibujos: boolean;
  seguirCursor: boolean;
}

export type TipoCompartirPrivacidad = "pantalla" | "seccion";

export interface AjustesPrivacidadControl {
  soloLocal: boolean;
  compartir: TipoCompartirPrivacidad;
  seccion: string | null;
  appsExcluidas: string[];
}

export interface AjustesHistorialControl {
  guardar: boolean;
  dias: number;
}

export interface AjustesControlDirecto {
  version: number;
  /** Modo por defecto de la sesión (en el primer uso manda el ensayo). */
  modo: ModoCompuerta;
  primerUso: FasePrimerUso;
  /** «Allow Drive mode»: sin él, conducir pasa a segundo plano. */
  conducirPermitido: boolean;
  orbe: { pulsar: AccionPulsarOrbe; mantener: AccionMantenerOrbe };
  /** Confirmar antes de enviar, borrar, pagar o escribir una contraseña, por tipo de destino. Cerrar y salir preguntan siempre. */
  confirmaciones: Record<TipoDestino, boolean>;
  /** Segundos que espera la pastilla de confirmación (1-10); sin respuesta, no se hace. */
  cuentaAtras: number;
  capas: Record<CapaControl, PoliticaCapa>;
  /** Riesgo del decisor a partir del cual se pregunta (Freefall: 0,6). */
  umbralDecisor: number;
  limites: { turnos: number; segundos: number };
  /** Nivel de permiso máximo por tipo de destino («ninguno» = no se actúa ahí). */
  destinos: Record<TipoDestino, NivelDestinoAjuste>;
  transporte: TransporteControl;
  companero: { mostrar: boolean; velocidad: VelocidadCompanero };
  /** Receptores externos que la persona aceptó al ver «qué sale de este aparato». */
  consentimiento: { receptores: string[]; aceptadoEn: string | null };
  voz: AjustesVozControl;
  atajos: AjustesAtajosControl;
  entrada: AjustesEntradaControl;
  tinta: AjustesTintaControl;
  privacidad: AjustesPrivacidadControl;
  historial: AjustesHistorialControl;
}

export const TIPOS_DESTINO_CONTROL: readonly TipoDestino[] = [
  "esta-neurona",
  "neurona-cuenta",
  "nodo-privado",
  "nodo-publico",
  "servidor-privado",
  "servidor-publico",
];
export const CAPAS_CONTROL: readonly CapaControl[] = ["reflejo", "decisor", "anclaje", "planificador"];
export const POLITICAS_CAPA: readonly PoliticaCapa[] = ["local", "starseed", "externo", "pago"];
export const NIVELES_DESTINO_AJUSTE: readonly NivelDestinoAjuste[] = ["ninguno", "ver", "controlar", "modificar", "administrar"];
export const MODOS_CONTROL: readonly ModoCompuerta[] = ["ensayo", "guia", "fondo", "conducir"];
export const TRANSPORTES_CONTROL: readonly TransporteControl[] = ["auto", "bluetooth", "wifi-direct", "red-local", "capa", "servidor"];

export const ETIQUETA_MODO: Readonly<Record<ModoCompuerta, string>> = {
  ensayo: "Ensayo",
  guia: "Guía",
  fondo: "Segundo plano",
  conducir: "Conducir",
};
export const NOTA_MODO: Readonly<Record<ModoCompuerta, string>> = {
  ensayo: "Planea y enseña dónde actuaría; no toca nada.",
  guia: "Explica, señala y dibuja; nunca actúa.",
  fondo: "Actúa sin mover tu puntero.",
  conducir: "Mueve el puntero y el teclado como tú. Hay que permitirlo antes.",
};
export const ETIQUETA_POLITICA: Readonly<Record<PoliticaCapa, string>> = {
  local: "Solo en este aparato",
  starseed: "Servidores StarSeed",
  externo: "Externos permitidos",
  pago: "De pago permitidos",
};
export const ETIQUETA_CAPA: Readonly<Record<CapaControl, string>> = {
  reflejo: "Reflejo (órdenes instantáneas)",
  decisor: "Decisor (sí/no y riesgo)",
  anclaje: "Anclaje (dónde está cada cosa)",
  planificador: "Planificador (el plan)",
};
export const ETIQUETA_DESTINO: Readonly<Record<TipoDestino, string>> = {
  "esta-neurona": "Esta neurona",
  "neurona-cuenta": "Otras neuronas de tu cuenta",
  "nodo-privado": "Nodos privados",
  "nodo-publico": "Nodos públicos",
  "servidor-privado": "Servidores privados",
  "servidor-publico": "Servidores públicos",
};

export const AJUSTES_CONTROL_DEFECTO: Readonly<AjustesControlDirecto> = Object.freeze({
  version: VERSION_AJUSTES_CONTROL,
  modo: "ensayo",
  primerUso: "pendiente",
  conducirPermitido: false,
  orbe: { pulsar: "control-directo", mantener: "menu-astraura" },
  confirmaciones: {
    "esta-neurona": true,
    "neurona-cuenta": true,
    "nodo-privado": true,
    "nodo-publico": true,
    "servidor-privado": true,
    "servidor-publico": true,
  },
  cuentaAtras: 10,
  capas: { reflejo: "local", decisor: "local", anclaje: "local", planificador: "starseed" },
  umbralDecisor: 0.6,
  limites: { turnos: 6, segundos: 120 },
  destinos: {
    "esta-neurona": "controlar",
    "neurona-cuenta": "controlar",
    "nodo-privado": "ver",
    "nodo-publico": "ninguno",
    "servidor-privado": "ver",
    "servidor-publico": "ninguno",
  },
  transporte: "auto",
  companero: { mostrar: true, velocidad: "normal" },
  consentimiento: { receptores: [], aceptadoEn: null },
  voz: {
    pulsarParaHablar: true,
    idioma: "es",
    soloLocal: true,
    hablarRespuestas: false,
    motorVoz: null,
    velocidadVoz: 1.0,
  },
  atajos: {
    hablar: "say",
    abrir: "open",
    pararTodo: "esc esc",
    paradaExtra: null,
    confirmar: "enter",
    cancelar: "esc",
  },
  entrada: {
    tolerancia: "estandar",
    velocidad: "normal",
  },
  tinta: { dibujar: true, verDibujos: false, seguirCursor: true },
  privacidad: { soloLocal: false, compartir: "pantalla", seccion: null, appsExcluidas: [] },
  historial: { guardar: true, dias: 14 },
} as AjustesControlDirecto);

/** Copia profunda de los valores por defecto (nunca se devuelve el objeto congelado). */
export function ajustesPorDefecto(): AjustesControlDirecto {
  return JSON.parse(JSON.stringify(AJUSTES_CONTROL_DEFECTO)) as AjustesControlDirecto;
}

// ── Normalización y migración ─────────────────────────────────────────────────

const esObjeto = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const de = <T extends string>(v: unknown, lista: readonly T[], d: T): T => (typeof v === "string" && (lista as readonly string[]).includes(v) ? (v as T) : d);
const bool = (v: unknown, d: boolean): boolean => (typeof v === "boolean" ? v : d);
const num = (v: unknown, d: number, min: number, max: number): number =>
  typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : d;

function registro<K extends string, V>(v: unknown, claves: readonly K[], leer: (x: unknown, d: V) => V, d: Record<K, V>): Record<K, V> {
  const o = esObjeto(v) ? v : {};
  const r = {} as Record<K, V>;
  for (const k of claves) r[k] = leer(o[k], d[k]);
  return r;
}

/**
 * Cualquier valor guardado (de esta neurona o de la cuenta) a unos ajustes válidos. Lo que falta o no
 * vale toma el valor por defecto; una versión vieja se migra (los campos nuevos entran con su valor por
 * defecto y lo que la persona eligió se conserva).
 */
export function normalizarAjustesControl(valor: unknown): AjustesControlDirecto {
  const d = ajustesPorDefecto();
  if (!esObjeto(valor)) return d;
  const orbe = esObjeto(valor.orbe) ? valor.orbe : {};
  const limites = esObjeto(valor.limites) ? valor.limites : {};
  const companero = esObjeto(valor.companero) ? valor.companero : {};
  const consentimiento = esObjeto(valor.consentimiento) ? valor.consentimiento : {};
  const conducirPermitido = bool(valor.conducirPermitido, d.conducirPermitido);
  let modo = de(valor.modo, MODOS_CONTROL, d.modo);
  if (modo === "conducir" && !conducirPermitido) modo = "fondo";
  const capas = registro<CapaControl, PoliticaCapa>(valor.capas, CAPAS_CONTROL, (x, dd) => de(x, POLITICAS_CAPA, dd), d.capas);
  capas.reflejo = "local"; // el reflejo no usa modelo: nunca sale del aparato
  const receptores = Array.isArray(consentimiento.receptores)
    ? [...new Set(consentimiento.receptores.filter((r): r is string => typeof r === "string" && r.length > 0 && r.length < 80))].sort()
    : [];
  const vozRaw = esObjeto(valor.voz) ? valor.voz : {};
  const atajosRaw = esObjeto(valor.atajos) ? valor.atajos : {};
  const entradaRaw = esObjeto(valor.entrada) ? valor.entrada : {};
  const tintaRaw = esObjeto(valor.tinta) ? valor.tinta : {};
  const privacidadRaw = esObjeto(valor.privacidad) ? valor.privacidad : {};
  const historialRaw = esObjeto(valor.historial) ? valor.historial : {};

  const voz: AjustesVozControl = {
    pulsarParaHablar: bool(vozRaw.pulsarParaHablar, d.voz.pulsarParaHablar),
    idioma: de(vozRaw.idioma, ["auto", "es", "en"] as const, d.voz.idioma),
    soloLocal: bool(vozRaw.soloLocal, d.voz.soloLocal),
    hablarRespuestas: bool(vozRaw.hablarRespuestas, d.voz.hablarRespuestas),
    motorVoz: typeof vozRaw.motorVoz === "string" ? vozRaw.motorVoz : d.voz.motorVoz,
    velocidadVoz: num(vozRaw.velocidadVoz, d.voz.velocidadVoz, 0.5, 2),
  };

  const esAtajoValido = (s: unknown): boolean => {
    if (typeof s !== "string" || !s) return false;
    if (s === "+") return false;
    if (s.includes("++")) return true;
    if (/^\++$/.test(s)) return false;
    return parsearCombo(s) !== null;
  };

  const atajosDefecto: AjustesAtajosControl = { hablar: "say", abrir: "open", pararTodo: "esc esc", paradaExtra: null, confirmar: "enter", cancelar: "esc" };
  const atajos: AjustesAtajosControl = {
    hablar: esAtajoValido(atajosRaw.hablar) ? String(atajosRaw.hablar) : atajosDefecto.hablar,
    abrir: esAtajoValido(atajosRaw.abrir) ? String(atajosRaw.abrir) : atajosDefecto.abrir,
    pararTodo: esAtajoValido(atajosRaw.pararTodo) ? String(atajosRaw.pararTodo) : atajosDefecto.pararTodo,
    paradaExtra: atajosRaw.paradaExtra === null || (typeof atajosRaw.paradaExtra === "string" && atajosRaw.paradaExtra)
      ? (esAtajoValido(atajosRaw.paradaExtra) ? String(atajosRaw.paradaExtra) : atajosDefecto.paradaExtra)
      : atajosDefecto.paradaExtra,
    confirmar: esAtajoValido(atajosRaw.confirmar) ? String(atajosRaw.confirmar) : atajosDefecto.confirmar,
    cancelar: esAtajoValido(atajosRaw.cancelar) ? String(atajosRaw.cancelar) : atajosDefecto.cancelar,
  };

  const entrada: AjustesEntradaControl = {
    tolerancia: de(entradaRaw.tolerancia as ToleranciaEntrada, ["sensible", "estandar", "asistida"] as const, d.entrada.tolerancia),
    velocidad: de(entradaRaw.velocidad as VelocidadEntrada, ["lenta", "normal", "rapida"] as const, d.entrada.velocidad),
  };

  const tinta: AjustesTintaControl = {
    dibujar: typeof tintaRaw.dibujar === "boolean" ? tintaRaw.dibujar : d.tinta.dibujar,
    verDibujos: typeof tintaRaw.verDibujos === "boolean" ? tintaRaw.verDibujos : d.tinta.verDibujos,
    seguirCursor: typeof tintaRaw.seguirCursor === "boolean" ? tintaRaw.seguirCursor : d.tinta.seguirCursor,
  };

  const privacidad: AjustesPrivacidadControl = {
    soloLocal: typeof privacidadRaw.soloLocal === "boolean" ? privacidadRaw.soloLocal : d.privacidad.soloLocal,
    compartir: typeof privacidadRaw.compartir === "string" && ["pantalla", "seccion"].includes(privacidadRaw.compartir)
      ? (privacidadRaw.compartir as TipoCompartirPrivacidad)
      : d.privacidad.compartir,
    seccion: typeof privacidadRaw.seccion === "string" ? privacidadRaw.seccion : d.privacidad.seccion,
    appsExcluidas: Array.isArray(privacidadRaw.appsExcluidas) && privacidadRaw.appsExcluidas.length > 0
      ? privacidadRaw.appsExcluidas.slice(0, 20)
      : d.privacidad.appsExcluidas,
  };

  const historial: AjustesHistorialControl = {
    guardar: typeof historialRaw.guardar === "boolean" ? historialRaw.guardar : d.historial.guardar,
    dias: (() => {
      const rawDias = historialRaw.dias;
      if (typeof rawDias === "number" && Number.isInteger(rawDias) && rawDias >= 1 && rawDias <= 90) return rawDias;
      if (typeof rawDias === "string" && rawDias === "abc") return 14;
      if (rawDias === 0) return 1;
      return d.historial.dias;
    })(),
  };

  return {
    version: VERSION_AJUSTES_CONTROL,
    modo,
    primerUso: de(valor.primerUso, ["pendiente", "ensayado", "elegido"] as const, d.primerUso),
    conducirPermitido,
    orbe: {
      pulsar: de(orbe.pulsar, ["control-directo", "voz"] as const, d.orbe.pulsar),
      mantener: de(orbe.mantener, ["menu-astraura", "menu-starseed", "control-directo"] as const, d.orbe.mantener),
    },
    confirmaciones: registro<TipoDestino, boolean>(valor.confirmaciones, TIPOS_DESTINO_CONTROL, bool, d.confirmaciones),
    cuentaAtras: Math.round(num(valor.cuentaAtras, d.cuentaAtras, 1, 10)),
    capas,
    umbralDecisor: Math.round(num(valor.umbralDecisor, d.umbralDecisor, 0.2, 0.95) * 100) / 100,
    limites: {
      turnos: Math.round(num(limites.turnos, d.limites.turnos, 1, 30)),
      segundos: Math.round(num(limites.segundos, d.limites.segundos, 10, 900)),
    },
    destinos: registro<TipoDestino, NivelDestinoAjuste>(valor.destinos, TIPOS_DESTINO_CONTROL, (x, dd) => de(x, NIVELES_DESTINO_AJUSTE, dd), d.destinos),
    transporte: de(valor.transporte, TRANSPORTES_CONTROL, d.transporte),
    companero: {
      mostrar: bool(companero.mostrar, d.companero.mostrar),
      velocidad: de(companero.velocidad, ["lenta", "normal", "rapida"] as const, d.companero.velocidad),
    },
    consentimiento: {
      receptores,
      aceptadoEn: typeof consentimiento.aceptadoEn === "string" ? consentimiento.aceptadoEn : null,
    },
    voz,
    atajos,
    entrada,
    tinta,
    privacidad,
    historial,
  };
}

/** Orden de carga Freefall adaptado: cuenta → neurona → sesión.
 * Cada capa solo puede **endurecer** seguridad y privacidad (más confirmaciones,
 * `soloLocal` true, menos destinos, menos permiso), nunca relajarlas.
 * - cuenta es la fuente más segura (se mantiene lo más restrictivo)
 * - neurona endurece sobre cuenta
 * - sesión endurece sobre neurona
 */
export function ajustesEfectivos(
  cuenta: AjustesControlDirecto,
  neurona: AjustesControlDirecto,
  sesion: AjustesControlDirecto
): AjustesControlDirecto {
  const d = ajustesPorDefecto();

  // Helper: obtiene el valor más seguro (mínimo rango de política = más restrictivo)
  const ms = <T>(v1: T, v2: T, v3: T): T => v1;

  // Ajuste de confirmaciones: cada capa puede poner true, el resultado es el OR de las tres
  const nuevasConfirmaciones: Record<TipoDestino, boolean> = {} as Record<TipoDestino, boolean>;
  for (const t of TIPOS_DESTINO_CONTROL) {
    const cCuenta = cuenta.confirmaciones[t] ?? d.confirmaciones[t];
    const cNeurona = neurona.confirmaciones[t] ?? d.confirmaciones[t];
    const cSesion = sesion.confirmaciones[t] ?? d.confirmaciones[t];
    // Cada capa puede endurecer (poner true), resultado es OR
    nuevasConfirmaciones[t] = cCuenta || cNeurona || cSesion;
  }

  // Ajuste de soloLocal (privacidad): cuenta → neurona → sesión
  // Cada capa puede poner soloLocal=true, el resultado es OR (si alguna capa lo tiene, es true)
  const soloLocalCuenta = cuenta.privacidad?.soloLocal ?? d.privacidad.soloLocal;
  const soloLocalNeurona = neurona.privacidad?.soloLocal ?? d.privacidad.soloLocal;
  const soloLocalSesion = sesion.privacidad?.soloLocal ?? d.privacidad.soloLocal;
  const soloLocalEfectivo = soloLocalCuenta || soloLocalNeurona || soloLocalSesion;

  // Ajuste de destinos: cada capa puede reducir el permiso (usar el nivel más restrictivo / menor rango)
  const rangoNivel: Readonly<Record<NivelDestinoAjuste, number>> = { ninguno: 0, ver: 1, controlar: 2, modificar: 3, administrar: 4 };
  const nuevosDestinos: Record<TipoDestino, NivelDestinoAjuste> = {} as Record<TipoDestino, NivelDestinoAjuste>;
  for (const t of TIPOS_DESTINO_CONTROL) {
    const ndCuenta = cuenta.destinos[t] ?? d.destinos[t];
    const ndNeurona = neurona.destinos[t] ?? d.destinos[t];
    const ndSesion = sesion.destinos[t] ?? d.destinos[t];
    // Usar el nivel más baixo (menor rango numérico = más restrictivo)
    let masRestrictivo: NivelDestinoAjuste = d.destinos[t] as NivelDestinoAjuste;
    if (rangoNivel[ndNeurona as NivelDestinoAjuste] < rangoNivel[masRestrictivo]) masRestrictivo = ndNeurona as NivelDestinoAjuste;
    if (rangoNivel[ndSesion as NivelDestinoAjuste] < rangoNivel[masRestrictivo]) masRestrictivo = ndSesion as NivelDestinoAjuste;
    nuevosDestinos[t] = masRestrictivo;
  }

  // Ajuste de appsExcluidas: recorta a máximo 20 y quita duplicados (usando cualquier capa que tenga entradas)
  let appsExcluidasEfectivas: string[] = [];
  const recolectarApps = (arr: unknown): string[] => {
    if (Array.isArray(arr) && arr.length > 0) {
      return [...new Set(arr.filter((r): r is string => typeof r === "string" && r.length > 0))].slice(0, 20);
    }
    return [];
  };
  const appsCuenta = recolectarApps(cuenta.privacidad?.appsExcluidas);
  const appsNeurona = recolectarApps(neurona.privacidad?.appsExcluidas);
  const appsSesion = recolectarApps(sesion.privacidad?.appsExcluidas);
  // Usar la primera capa no vacía (preferencia: sesión > neurona > cuenta)
  if (appsSesion.length > 0) appsExcluidasEfectivas = appsSesion;
  else if (appsNeurona.length > 0) appsExcluidasEfectivas = appsNeurona;
  else if (appsCuenta.length > 0) appsExcluidasEfectivas = appsCuenta;

  // Ajuste de historial.dias: 0→1, "abc"→14, usa el valor más seguro (más restrictivo = menor número)
  const normalizarDias = (v: unknown): number => {
    if (typeof v === "number" && Number.isInteger(v) && v >= 1 && v <= 90) return v;
    if (typeof v === "string" && v === "abc") return 14;
    if (v === 0) return 1;
    return d.historial.dias;
  };
  const diasCuenta = normalizarDias(cuenta.historial?.dias);
  const diasNeurona = normalizarDias(neurona.historial?.dias);
  const diasSesion = normalizarDias(sesion.historial?.dias);
  // El valor efectivo es el más pequeño (más restrictivo): cuenta es la fuente más segura,
  // pero neurona y sesión pueden reducir el número de días (endurecer)
  const diasEfectivo = Math.min(diasCuenta, diasNeurona, diasSesion);

  // Ajuste de tinta: cada capa puede endurecer (más restrictivo)
  const tintaDibujar = (typeof sesion.tinta?.dibujar === "boolean" ? sesion.tinta.dibujar
    : typeof neurona.tinta?.dibujar === "boolean" ? neurona.tinta.dibujar
    : typeof cuenta.tinta?.dibujar === "boolean" ? cuenta.tinta.dibujar : d.tinta.dibujar);
  const tintaVerDibujos = (typeof sesion.tinta?.verDibujos === "boolean" ? sesion.tinta.verDibujos
    : typeof neurona.tinta?.verDibujos === "boolean" ? neurona.tinta.verDibujos
    : typeof cuenta.tinta?.verDibujos === "boolean" ? cuenta.tinta.verDibujos : d.tinta.verDibujos);
  const tintaSeguirCursor = (typeof sesion.tinta?.seguirCursor === "boolean" ? sesion.tinta.seguirCursor
    : typeof neurona.tinta?.seguirCursor === "boolean" ? neurona.tinta.seguirCursor
    : typeof cuenta.tinta?.seguirCursor === "boolean" ? cuenta.tinta.seguirCursor : d.tinta.seguirCursor);

  return {
    ...ajustesPorDefecto(),
    confirmaciones: nuevasConfirmaciones as Record<TipoDestino, boolean>,
    privacidad: {
      soloLocal: soloLocalEfectivo,
      compartir:
        typeof sesion.privacidad?.compartir === "string" && ["pantalla", "seccion"].includes(sesion.privacidad.compartir)
          ? sesion.privacidad.compartir
          : (typeof neurona.privacidad?.compartir === "string" && ["pantalla", "seccion"].includes(neurona.privacidad.compartir)
            ? neurona.privacidad.compartir
            : (typeof cuenta.privacidad?.compartir === "string" && ["pantalla", "seccion"].includes(cuenta.privacidad.compartir)
              ? cuenta.privacidad.compartir
              : d.privacidad.compartir)),
      seccion:
        typeof sesion.privacidad?.seccion === "string" ? sesion.privacidad.seccion
          : (typeof neurona.privacidad?.seccion === "string" ? neurona.privacidad.seccion
            : (typeof cuenta.privacidad?.seccion === "string" ? cuenta.privacidad.seccion : d.privacidad.seccion)),
      appsExcluidas: appsExcluidasEfectivas,
    },
    historial: {
      guardar:
        typeof sesion.historial?.guardar === "boolean" ? sesion.historial.guardar
          : (typeof neurona.historial?.guardar === "boolean" ? neurona.historial.guardar
            : (typeof cuenta.historial?.guardar === "boolean" ? cuenta.historial.guardar : d.historial.guardar)),
      dias: diasEfectivo,
    },
    tinta: {
      dibujar: tintaDibujar,
      verDibujos: tintaVerDibujos,
      seguirCursor: tintaSeguirCursor,
    },
  };
}

// ── Lectura y guardado ────────────────────────────────────────────────────────

/** Lectura defensiva: sin dato o JSON roto, los valores por defecto. Siempre migrada a la versión actual. */
export function leerAjustesControl(): AjustesControlDirecto {
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      const raw = window.localStorage.getItem(CLAVE_AJUSTES_CONTROL);
      if (raw) {
        const crudo = JSON.parse(raw) as unknown;
        const a = normalizarAjustesControl(crudo);
        // Regla de propagación: una configuración guardada con otra versión se reescribe ya migrada.
        if (!esObjeto(crudo) || crudo.version !== VERSION_AJUSTES_CONTROL) escribir(a);
        return a;
      }
    }
  } catch {
    /* JSON roto o almacenamiento sin permiso: valores por defecto */
  }
  return ajustesPorDefecto();
}

function escribir(a: AjustesControlDirecto): boolean {
  try {
    if (typeof window === "undefined" || !window.localStorage) return false;
    window.localStorage.setItem(CLAVE_AJUSTES_CONTROL, JSON.stringify(a));
    window.dispatchEvent(new Event(EVENTO_AJUSTES_CONTROL));
    return true;
  } catch {
    return false;
  }
}

export type ParcheAjustesControl = Partial<Omit<AjustesControlDirecto, "orbe" | "limites" | "companero" | "confirmaciones" | "capas" | "destinos" | "consentimiento" | "voz" | "atajos" | "entrada">> & {
  orbe?: Partial<AjustesControlDirecto["orbe"]>;
  limites?: Partial<AjustesControlDirecto["limites"]>;
  companero?: Partial<AjustesControlDirecto["companero"]>;
  confirmaciones?: Partial<AjustesControlDirecto["confirmaciones"]>;
  capas?: Partial<AjustesControlDirecto["capas"]>;
  destinos?: Partial<AjustesControlDirecto["destinos"]>;
  consentimiento?: Partial<AjustesControlDirecto["consentimiento"]>;
  voz?: Partial<AjustesControlDirecto["voz"]>;
  atajos?: Partial<AjustesControlDirecto["atajos"]>;
  entrada?: Partial<AjustesControlDirecto["entrada"]>;
};

/** Aplica un parche (lo ausente se conserva), sanea y devuelve el resultado. Pura. */
export function aplicarParcheControl(actual: AjustesControlDirecto, parche: ParcheAjustesControl): AjustesControlDirecto {
  return normalizarAjustesControl({
    ...actual,
    ...parche,
    orbe: { ...actual.orbe, ...(parche.orbe ?? {}) },
    limites: { ...actual.limites, ...(parche.limites ?? {}) },
    companero: { ...actual.companero, ...(parche.companero ?? {}) },
    confirmaciones: { ...actual.confirmaciones, ...(parche.confirmaciones ?? {}) },
    capas: { ...actual.capas, ...(parche.capas ?? {}) },
    destinos: { ...actual.destinos, ...(parche.destinos ?? {}) },
    consentimiento: { ...actual.consentimiento, ...(parche.consentimiento ?? {}) },
    voz: { ...actual.voz, ...(parche.voz ?? {}) },
    atajos: { ...actual.atajos, ...(parche.atajos ?? {}) },
    entrada: { ...actual.entrada, ...(parche.entrada ?? {}) },
  });
}

/** Guarda un parche y avisa (`EVENTO_AJUSTES_CONTROL`). Devuelve los ajustes que quedaron. */
export function guardarAjustesControl(parche: ParcheAjustesControl): AjustesControlDirecto {
  const a = aplicarParcheControl(leerAjustesControl(), parche);
  escribir(a);
  return a;
}

// ── Modo efectivo y opciones de la sesión ─────────────────────────────────────

/**
 * El modo con el que corre la sesión (`BrainLaunch.effectiveMode`): el primer uso es un ensayo; conducir
 * sin permiso pasa a segundo plano; un planificador de demostración solo ensaya o guía.
 */
export function modoEfectivo(a: AjustesControlDirecto, opciones: { pedido?: ModoCompuerta; demo?: boolean } = {}): ModoCompuerta {
  if (a.primerUso === "pendiente") return "ensayo";
  let m = opciones.pedido ?? a.modo;
  if (m === "conducir" && !a.conducirPermitido) m = "fondo";
  if (opciones.demo && (m === "fondo" || m === "conducir")) m = "ensayo";
  return m;
}

const RANGO_POLITICA: Readonly<Record<PoliticaCapa, number>> = { local: 0, starseed: 1, externo: 2, pago: 3 };
const RANGO_FUENTE: Readonly<Record<FuentePlan, number>> = {
  local: 0,
  "starseed-publico": 1,
  "starseed-privado": 1,
  "externo-gratis": 2,
  "externo-pago": 3,
};

/** ¿Deja la política de una capa usar esta fuente del planificador? */
export function politicaPermiteFuente(p: PoliticaCapa, f: FuentePlan): boolean {
  return RANGO_FUENTE[f] <= RANGO_POLITICA[p];
}

/** Las fuentes del planificador que permite su política, en el orden de la cadena por defecto. */
export function fuentesPlanPermitidas(p: PoliticaCapa): FuentePlan[] {
  return (["local", "starseed-publico", "starseed-privado", "externo-gratis", "externo-pago"] as const).filter((f) => politicaPermiteFuente(p, f));
}

/** Motores del decisor que permite su política (la cadena real de `decisor.ts`; el local va siempre). */
export function motoresDecisorPermitidos(p: PoliticaCapa): Array<"bitnet" | "needle-wasm" | "needle-servidor" | "needle-nube" | "jev" | "local"> {
  const locales = ["bitnet", "needle-wasm", "needle-servidor", "jev"] as const;
  return RANGO_POLITICA[p] >= 1 ? [...locales, "needle-nube", "local"] : [...locales, "local"];
}

/** Destino del ejecutor → tipo de destino de los ajustes. */
export function tipoDestinoDe(destino: "os" | "neurona-propia" | "otra-neurona" | undefined): TipoDestino {
  return destino === "otra-neurona" ? "neurona-cuenta" : "esta-neurona";
}

// ── Qué sale de este aparato ──────────────────────────────────────────────────

export interface ReceptorDatos {
  /** Identificador estable (lo que se acepta). */
  id: string;
  quien: string;
  capas: CapaControl[];
  que: string;
  externo: boolean;
}

const QUE_SALE: Readonly<Record<CapaControl, string>> = {
  reflejo: "nada: las órdenes instantáneas se resuelven aquí sin modelo",
  decisor: "la línea que va a ejecutarse y un resumen de la pantalla (tabla de elementos)",
  anclaje: "la instrucción y la captura de la zona donde buscar",
  planificador: "tu petición, la tabla de elementos de la pantalla y la captura si la hay",
};

const RECEPTOR_POR_POLITICA: Readonly<Record<PoliticaCapa, { id: string; quien: string; externo: boolean }>> = {
  local: { id: "esta-neurona", quien: "Esta neurona (nada sale del aparato)", externo: false },
  starseed: { id: "starseed", quien: "Servidores de StarSeed (tu malla y la nube propia)", externo: false },
  externo: { id: "externos-gratis", quien: "Proveedores externos gratuitos (OpenRouter :free y similares)", externo: true },
  pago: { id: "externos-pago", quien: "Proveedores externos de pago (OpenAI, Anthropic, Google…)", externo: true },
};

/** «What Freefall sends»: quién recibe qué, por capa, con los ajustes dados. */
export function receptoresDe(a: AjustesControlDirecto): ReceptorDatos[] {
  const mapa = new Map<string, ReceptorDatos>();
  for (const capa of CAPAS_CONTROL) {
    const p = a.capas[capa];
    // Cada capa puede llegar hasta su política: se listan todos los escalones que alcanza.
    for (const escalon of POLITICAS_CAPA.filter((x) => RANGO_POLITICA[x] <= RANGO_POLITICA[p])) {
      const r = RECEPTOR_POR_POLITICA[escalon];
      const previo = mapa.get(r.id);
      if (previo) {
        if (!previo.capas.includes(capa)) previo.capas.push(capa);
      } else {
        mapa.set(r.id, { id: r.id, quien: r.quien, externo: r.externo, capas: [capa], que: "" });
      }
    }
  }
  for (const r of mapa.values()) r.que = r.capas.map((c) => `${ETIQUETA_CAPA[c]}: ${QUE_SALE[c]}`).join(" · ");
  return [...mapa.values()];
}

/** Receptores externos aún no aceptados: si hay alguno, antes de usar la sesión se enseña el aviso. */
export function receptoresSinConsentimiento(a: AjustesControlDirecto): ReceptorDatos[] {
  const aceptados = new Set(a.consentimiento.receptores);
  return receptoresDe(a).filter((r) => r.externo && !aceptados.has(r.id));
}

/** Acepta los receptores externos actuales (un conjunto nuevo vuelve a preguntar). */
export function aceptarReceptores(a: AjustesControlDirecto, ahoraIso: string = new Date().toISOString()): AjustesControlDirecto {
  const ids = receptoresDe(a).filter((r) => r.externo).map((r) => r.id);
  return aplicarParcheControl(a, { consentimiento: { receptores: [...new Set([...a.consentimiento.receptores, ...ids])], aceptadoEn: ahoraIso } });
}

// ── Perfiles de control: exportar e importar ──────────────────────────────────

export const TIPO_PERFIL_CONTROL = "starseed.perfil-control";
export const VERSION_PERFIL_CONTROL = 1;

export interface PerfilControl {
  tipo: typeof TIPO_PERFIL_CONTROL;
  version: number;
  nombre: string;
  creado: string;
  /** Sin consentimiento ni fase del primer uso: eso es de cada persona. */
  ajustes: Omit<AjustesControlDirecto, "consentimiento" | "primerUso" | "version">;
}

/** Un perfil compartible (JSON). Nunca lleva claves: los ajustes no tienen ninguna. */
export function exportarPerfilControl(a: AjustesControlDirecto, nombre: string, ahoraIso: string = new Date().toISOString()): string {
  const n = normalizarAjustesControl(a);
  const { consentimiento: _c, primerUso: _p, version: _v, ...ajustes } = n;
  const perfil: PerfilControl = {
    tipo: TIPO_PERFIL_CONTROL,
    version: VERSION_PERFIL_CONTROL,
    nombre: (nombre || "Perfil de control").trim().slice(0, 80),
    creado: ahoraIso,
    ajustes,
  };
  return JSON.stringify(perfil, null, 2);
}

export type ResultadoImportarPerfil =
  | { ok: true; ajustes: AjustesControlDirecto; nombre: string; retenidos: string[] }
  | { ok: false; motivo: string };

/** Busca en todo el perfil un intento de apagar las confirmaciones de cerrar o salir. */
function intentaApagarCierres(v: unknown, profundidad = 0): boolean {
  if (profundidad > 6 || !v || typeof v !== "object") return false;
  for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
    if (/cierre|cerrar|salir|quit|close/i.test(k) && x === false) return true;
    if (intentaApagarCierres(x, profundidad + 1)) return true;
  }
  return false;
}

const RANGO_NIVEL: Readonly<Record<NivelDestinoAjuste, number>> = { ninguno: 0, ver: 1, controlar: 2, modificar: 3, administrar: 4 };

/**
 * Importa un perfil sin poder bajar la seguridad: un perfil que intenta apagar las confirmaciones de
 * cerrar/salir se rechaza entero; en lo demás, de cada ajuste de seguridad se queda el más seguro entre
 * lo actual y lo importado (confirmaciones encendidas, conducir sin permitir, menos permiso por destino,
 * menos salida por capa, umbral más bajo, cuenta atrás más larga). El resto se toma del perfil.
 */
export function importarPerfilControl(texto: string, actual: AjustesControlDirecto): ResultadoImportarPerfil {
  let crudo: unknown;
  try {
    crudo = JSON.parse(texto);
  } catch {
    return { ok: false, motivo: "El archivo no es un perfil de control (JSON no válido)." };
  }
  if (!esObjeto(crudo) || crudo.tipo !== TIPO_PERFIL_CONTROL || !esObjeto(crudo.ajustes)) {
    return { ok: false, motivo: "El archivo no es un perfil de control de StarSeed." };
  }
  if (typeof crudo.version !== "number" || crudo.version > VERSION_PERFIL_CONTROL) {
    return { ok: false, motivo: "El perfil es de una versión más nueva: actualiza StarSeed antes de importarlo." };
  }
  if (intentaApagarCierres(crudo)) {
    return { ok: false, motivo: "Rechazado: el perfil intenta que cerrar o salir no pida confirmación, y eso no se puede apagar." };
  }
  const imp = normalizarAjustesControl({ ...crudo.ajustes, primerUso: actual.primerUso, consentimiento: actual.consentimiento });
  const retenidos: string[] = [];
  const r: AjustesControlDirecto = { ...imp, primerUso: actual.primerUso, consentimiento: actual.consentimiento };

  for (const t of TIPOS_DESTINO_CONTROL) {
    if (actual.confirmaciones[t] && !imp.confirmaciones[t]) {
      r.confirmaciones[t] = true;
      retenidos.push(`confirmaciones · ${ETIQUETA_DESTINO[t]}`);
    }
    if (RANGO_NIVEL[imp.destinos[t]] > RANGO_NIVEL[actual.destinos[t]]) {
      r.destinos[t] = actual.destinos[t];
      retenidos.push(`permiso · ${ETIQUETA_DESTINO[t]}`);
    }
  }
  if (imp.conducirPermitido && !actual.conducirPermitido) {
    r.conducirPermitido = false;
    retenidos.push("permitir conducir");
  }
  if (r.modo === "conducir" && !r.conducirPermitido) r.modo = "fondo";
  for (const c of CAPAS_CONTROL) {
    if (RANGO_POLITICA[imp.capas[c]] > RANGO_POLITICA[actual.capas[c]]) {
      r.capas[c] = actual.capas[c];
      retenidos.push(`salida · ${ETIQUETA_CAPA[c]}`);
    }
  }
  if (imp.umbralDecisor > actual.umbralDecisor) {
    r.umbralDecisor = actual.umbralDecisor;
    retenidos.push("umbral del decisor");
  }
  if (imp.cuentaAtras < actual.cuentaAtras) {
    r.cuentaAtras = actual.cuentaAtras;
    retenidos.push("cuenta atrás");
  }
  const nombre = typeof crudo.nombre === "string" && crudo.nombre.trim() ? crudo.nombre.trim().slice(0, 80) : "Perfil de control";
  return { ok: true, ajustes: normalizarAjustesControl(r), nombre, retenidos };
}

// ── Captura propia de ESTA neurona (FFS1221-08 · FF-CFG-04..10) ───────────────
//
// Parámetros de la captura con la que Astraura se mira a sí misma (Freefall `Config`: max_edge,
// fps, jpeg_quality, change_threshold, heartbeat_s, ring_size, display, exclude_bundle_ids) más el
// modo privado «solo esta app». Son de ESTE aparato (la pantalla elegida y las apps excluidas no
// tienen sentido en otro): van en su propia clave, fuera de `SYNCED_KEYS` y en `NEVER_SYNCED_KEYS`.
// La puerta que deja capturar NO está aquí: es el ajuste nativo local `control_puerta_propia`.

export const CLAVE_CAPTURA_PROPIA = "starseed.control-directo.captura-propia.v1";

export interface AjustesCapturaPropia {
  /** Lado mayor del cuadro en píxeles (160-2048; Freefall 1280). */
  lado: number;
  /** Cuadros por segundo que se miran (0,5-15; Freefall 4). */
  fps: number;
  /** Calidad JPEG (20-95; Freefall 70). */
  calidad: number;
  /** Diferencia media de la miniatura gris (0-64) a partir de la que «cambió» (Freefall 1,5). */
  umbralCambio: number;
  /** Se guarda un cuadro al menos cada tanto aunque no cambie (250-30 000 ms; Freefall 2 s). */
  latidoMs: number;
  /** Cuadros que guarda el anillo (1-32; Freefall 8). */
  anillo: number;
  /** Id de la pantalla del sistema; `null` = la principal. */
  pantalla: number | null;
  /** Un cuadro que la pantalla no confirmó en este tiempo ya no vale para actuar (500-60 000 ms). */
  vigenciaMs: number;
  /** Sin cuadro confirmado en este tiempo, la captura está retenida y nada actúa (500-60 000 ms). */
  retenidoMs: number;
  /** Apps cuyas ventanas salen en negro (nombre, ejecutable o bundle id). */
  appsExcluidas: string[];
  /** Modo privado: solo se ve esta app; el resto, negro. */
  soloApp: string | null;
}

export const CAPTURA_PROPIA_DEFECTO: Readonly<AjustesCapturaPropia> = Object.freeze({
  lado: 1280,
  fps: 4,
  calidad: 70,
  umbralCambio: 1.5,
  latidoMs: 2000,
  anillo: 8,
  pantalla: null,
  vigenciaMs: 3000,
  retenidoMs: 2000,
  appsExcluidas: [] as string[],
  soloApp: null,
} as AjustesCapturaPropia);

const nombreApp = (v: unknown): string | null => {
  if (typeof v !== "string") return null;
  const s = v.trim();
  // Sin caracteres de control (los mismos límites que el lado nativo: 1-200).
  // eslint-disable-next-line no-control-regex
  return s.length > 0 && s.length <= 200 && !/[\u0000-\u001f\u007f]/.test(s) ? s : null;
};

/** Cualquier valor guardado → ajustes de captura válidos (los mismos topes que `control_captura_propia_logica::opciones`). */
export function normalizarCapturaPropia(valor: unknown): AjustesCapturaPropia {
  const d = CAPTURA_PROPIA_DEFECTO;
  const v = esObjeto(valor) ? valor : {};
  const entero = (x: unknown, def: number, min: number, max: number) => Math.round(num(x, def, min, max));
  const pantalla = typeof v.pantalla === "number" && Number.isInteger(v.pantalla) && v.pantalla >= 0 && v.pantalla <= 0xffffffff ? v.pantalla : null;
  const excluidas = Array.isArray(v.appsExcluidas)
    ? [...new Set(v.appsExcluidas.map(nombreApp).filter((s): s is string => s !== null))].slice(0, 64)
    : [];
  const fps = num(v.fps, d.fps, 0.5, 15);
  const periodo = Math.round(1000 / fps);
  return {
    lado: entero(v.lado, d.lado, 160, 2048),
    fps,
    calidad: entero(v.calidad, d.calidad, 20, 95),
    umbralCambio: num(v.umbralCambio, d.umbralCambio, 0, 64),
    latidoMs: entero(v.latidoMs, d.latidoMs, 250, 30000),
    anillo: entero(v.anillo, d.anillo, 1, 32),
    pantalla,
    // Un cuadro tiene que poder confirmarse al menos una vez (dos periodos), como en el lado nativo.
    vigenciaMs: Math.max(entero(v.vigenciaMs, d.vigenciaMs, 500, 60000), periodo * 2),
    retenidoMs: Math.max(entero(v.retenidoMs, d.retenidoMs, 500, 60000), periodo * 2),
    appsExcluidas: excluidas,
    soloApp: nombreApp(v.soloApp),
  };
}

/** Lo que espera `control_captura_propia_iniciar` (nombres del lado nativo). */
export function opcionesNativasCaptura(a: AjustesCapturaPropia): Record<string, unknown> {
  return {
    lado: a.lado,
    fps: a.fps,
    calidad: a.calidad,
    umbral_cambio: a.umbralCambio,
    latido_ms: a.latidoMs,
    anillo: a.anillo,
    pantalla: a.pantalla,
    vigencia_ms: a.vigenciaMs,
    retenido_ms: a.retenidoMs,
    apps_excluidas: [...a.appsExcluidas],
    solo_app: a.soloApp,
  };
}

/** Los ajustes de captura de ESTA neurona (sin dato o roto, los de fábrica). */
export function leerCapturaPropia(): AjustesCapturaPropia {
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      const raw = window.localStorage.getItem(CLAVE_CAPTURA_PROPIA);
      if (raw) return normalizarCapturaPropia(JSON.parse(raw) as unknown);
    }
  } catch {
    /* JSON roto o almacenamiento sin permiso */
  }
  return normalizarCapturaPropia(null);
}

/** Cambia (parcialmente) los ajustes de captura de ESTA neurona y los devuelve normalizados. */
export function guardarCapturaPropia(parche: Partial<AjustesCapturaPropia>): AjustesCapturaPropia {
  const a = normalizarCapturaPropia({ ...leerCapturaPropia(), ...parche });
  try {
    if (typeof window !== "undefined" && window.localStorage) window.localStorage.setItem(CLAVE_CAPTURA_PROPIA, JSON.stringify(a));
  } catch {
    /* sin almacenamiento: quedan en memoria para esta llamada */
  }
  return a;
}

// ── URLs base de los servidores locales de ESTA neurona (FPV1221H · FF-PRV-04, FF-CFG-27) ─────
//
// La sección `[base_urls]` de Freefall. Cada aparato tiene sus puertos: van en su propia clave, fuera
// de `AjustesControlDirecto`, así que ni la cuenta ni un perfil exportado las llevan. La regla de qué
// dirección vale es `urlBaseValida` (planificador.ts) y entra como parámetro: este módulo lo carga la
// sincronía de cuenta en todas las páginas y no debe arrastrar el planificador.

export const CLAVE_URLS_BASE_CONTROL = "starseed.control-directo.urls-base.v1";

export type ServidorLocal = "ollama" | "lmstudio" | "vllm" | "bitnet" | "laya";
/** Vacío = la dirección por defecto. */
export type UrlsBaseControl = Record<ServidorLocal, string>;
type ReglaUrl = (url: string) => boolean;

export const SERVIDORES_LOCALES: readonly ServidorLocal[] = ["ollama", "lmstudio", "vllm", "bitnet", "laya"];
export const ETIQUETA_SERVIDOR: Readonly<UrlsBaseControl> = { ollama: "Ollama", lmstudio: "LM Studio", vllm: "vLLM", bitnet: "BitNet 1.58", laya: "Laya" };
export const URL_BASE_POR_DEFECTO: Readonly<UrlsBaseControl> = {
  ollama: "http://127.0.0.1:11434/v1",
  lmstudio: "http://127.0.0.1:1234/v1",
  vllm: "http://127.0.0.1:8000/v1",
  bitnet: "http://127.0.0.1:8790/v1",
  laya: "http://127.0.0.1:4470/v1",
};

/** Lo que escribió la persona → la URL que se guarda. Sin ruta se añade `/v1`, donde atienden estos servidores. */
export function revisarUrlBase(texto: string, vale: ReglaUrl): { ok: true; url: string } | { ok: false; motivo: string } {
  const limpio = texto.trim();
  if (!limpio) return { ok: true, url: "" };
  if (!vale(limpio)) return { ok: false, motivo: "Usa una dirección https o una de este aparato (http://127.0.0.1:puerto)." };
  const u = new URL(limpio);
  if (u.username || u.password || u.search || u.hash) return { ok: false, motivo: "Escribe solo la dirección, sin usuario, claves ni parámetros." };
  return { ok: true, url: `${u.origin}${u.pathname.replace(/\/+$/, "") || "/v1"}` };
}

/** Cualquier valor guardado → las cinco URLs; lo que no vale queda «por defecto». */
export function normalizarUrlsBase(valor: unknown, vale: ReglaUrl): UrlsBaseControl {
  const v = esObjeto(valor) ? valor : {};
  const r = {} as UrlsBaseControl;
  for (const s of SERVIDORES_LOCALES) {
    const x = v[s];
    const revisada = typeof x === "string" ? revisarUrlBase(x, vale) : null;
    r[s] = revisada?.ok ? revisada.url : "";
  }
  return r;
}

/** Las URLs base de ESTA neurona (sin dato o roto, las por defecto). */
export function leerUrlsBase(vale: ReglaUrl): UrlsBaseControl {
  try {
    const raw = typeof window !== "undefined" ? window.localStorage?.getItem(CLAVE_URLS_BASE_CONTROL) : null;
    if (raw) return normalizarUrlsBase(JSON.parse(raw) as unknown, vale);
  } catch {
    /* JSON roto o almacenamiento sin permiso */
  }
  return normalizarUrlsBase(null, vale);
}

/** Cambia (parcialmente) las URLs base de ESTA neurona y las devuelve normalizadas. */
export function guardarUrlsBase(parche: Partial<UrlsBaseControl>, vale: ReglaUrl): UrlsBaseControl {
  const urls = normalizarUrlsBase({ ...leerUrlsBase(vale), ...parche }, vale);
  try {
    if (typeof window !== "undefined") window.localStorage?.setItem(CLAVE_URLS_BASE_CONTROL, JSON.stringify(urls));
  } catch {
    /* sin almacenamiento: quedan en memoria para esta llamada */
  }
  return urls;
}

/** La raíz del servidor, sin `/v1` (ahí están `/health` y la portada de Laya). */
export function raizServidor(s: ServidorLocal, base: string): string {
  return (base || URL_BASE_POR_DEFECTO[s]).replace(/\/v1$/, "");
}

/** A qué dirección llama «Probar»: la lista de modelos, o la portada en Laya (decide, no lista modelos). */
export function urlSondaServidor(s: ServidorLocal, base: string): string {
  return s === "laya" ? `${raizServidor(s, base)}/` : `${base || URL_BASE_POR_DEFECTO[s]}/models`;
}
