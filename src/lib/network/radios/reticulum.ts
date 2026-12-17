/**
 * reticulum — configuración de Reticulum (RNS) y exportación a su archivo de config (RAD1216).
 * ═══════════════════════════════════════════════════════════════════════════════
 * Fuentes: manual de Reticulum (reticulum.network/manual/interfaces.html) y `RNS/Reticulum.py` / `RNS/Interfaces/*`.
 * La frase de red (passphrase) nunca se escribe por defecto: se deja un marcador; solo se incluye si se pide.
 * Módulo PURO.
 */

import { REGION_BANDS } from "@/ai/astraura/mesh/antennas";

/** Fuente: manual de Reticulum, apartado «Interfaces». */
export const TIPOS_INTERFAZ_RNS = [
  "AutoInterface", "TCPServerInterface", "TCPClientInterface", "UDPInterface", "I2PInterface", "SerialInterface",
  "KISSInterface", "AX25KISSInterface", "RNodeInterface", "RNodeMultiInterface", "PipeInterface", "BackboneInterface",
] as const;
export type TipoInterfazRns = (typeof TIPOS_INTERFAZ_RNS)[number];

/** Modos de interfaz. Fuente: manual de Reticulum («Interface Modes») y constantes `MODE_*` de `RNS/Interfaces/Interface.py`. */
export const MODOS_INTERFAZ_RNS = ["full", "gateway", "access_point", "roaming", "boundary", "point_to_point"] as const;
export type ModoInterfazRns = (typeof MODOS_INTERFAZ_RNS)[number];

export interface RadioRnode {
  /** Hz. */
  frecuenciaHz: number;
  /** Hz. */
  anchoHz: number;
  /** dBm. */
  potenciaDbm: number;
  /** 5–12. */
  sf: number;
  /** 5–8 (4/5 a 4/8). */
  cr: number;
  /** % de tiempo de aire permitido a largo y corto plazo (airtime_limit_long / _short). */
  limiteAireLargoPct?: number;
  limiteAireCortoPct?: number;
}

export interface InterfazReticulum {
  nombre: string;
  tipo: TipoInterfazRns;
  activa?: boolean;
  modo?: ModoInterfazRns;
  saliente?: boolean;
  /** IFAC: nombre y frase de red (aíslan la red) y tamaño de la firma en BITS (mínimo 8). */
  redNombre?: string;
  redFrase?: string;
  ifacBits?: number;
  /** % del ancho de banda para anuncios (por defecto 2 en Reticulum). */
  topeAnunciosPct?: number;
  anuncioTasaObjetivoSeg?: number;
  anuncioTasaGraciaN?: number;
  anuncioTasaPenalSeg?: number;
  /** Opciones propias de cada tipo, en texto plano. Se validan las conocidas. */
  opciones?: Record<string, string | number | boolean>;
  rnode?: RadioRnode;
}

export interface ConfigReticulum {
  habilitarTransporte: boolean;
  compartirInstancia?: boolean;
  /** 0–7. */
  nivelRegistro?: number;
  interfaces: InterfazReticulum[];
}

export interface ExportReticulum {
  ok: boolean;
  texto: string;
  avisos: string[];
  errores: string[];
}

/** Opciones obligatorias por tipo. Fuente: manual de Reticulum, sección de cada interfaz. */
const OBLIGATORIAS: Partial<Record<TipoInterfazRns, readonly string[]>> = {
  TCPServerInterface: ["listen_ip", "listen_port"],
  TCPClientInterface: ["target_host", "target_port"],
  UDPInterface: ["listen_ip", "listen_port", "forward_ip", "forward_port"],
  SerialInterface: ["port", "speed"],
  KISSInterface: ["port", "speed"],
  AX25KISSInterface: ["port", "speed", "callsign", "ssid"],
  RNodeInterface: ["port"],
  PipeInterface: ["command"],
};

const yesno = (b: boolean): string => (b ? "yes" : "no");

/** Valida una interfaz; devuelve los errores y avisos. */
export function validarInterfazReticulum(i: InterfazReticulum): { errores: string[]; avisos: string[] } {
  const errores: string[] = [];
  const avisos: string[] = [];
  if (!i.nombre.trim() || /[\[\]\n]/.test(i.nombre)) errores.push("El nombre de la interfaz no puede estar vacío ni llevar corchetes.");
  if (!TIPOS_INTERFAZ_RNS.includes(i.tipo)) errores.push(`Tipo de interfaz «${i.tipo}» desconocido.`);
  if (i.modo && !MODOS_INTERFAZ_RNS.includes(i.modo)) errores.push(`Modo «${i.modo}» desconocido.`);
  for (const k of OBLIGATORIAS[i.tipo] ?? []) {
    if (i.opciones?.[k] === undefined || i.opciones[k] === "") errores.push(`${i.nombre}: falta «${k}» (obligatoria en ${i.tipo}).`);
  }
  for (const [k, v] of Object.entries(i.opciones ?? {})) {
    if (/[\n\r]/.test(String(v)) || /[\n\r=]/.test(k)) errores.push(`${i.nombre}: la opción «${k}» tiene caracteres no válidos.`);
  }
  if (i.ifacBits !== undefined && (!Number.isInteger(i.ifacBits) || i.ifacBits < 8)) errores.push(`${i.nombre}: ifac_size son bits y el mínimo es 8.`);
  if ((i.redFrase || i.ifacBits) && !i.redNombre && !i.redFrase) avisos.push(`${i.nombre}: IFAC sin nombre ni frase de red no aísla nada.`);
  if (i.topeAnunciosPct !== undefined && !(i.topeAnunciosPct > 0 && i.topeAnunciosPct <= 100)) errores.push(`${i.nombre}: announce_cap es un porcentaje de 0 a 100.`);
  if (i.tipo === "RNodeInterface") {
    const r = i.rnode;
    if (!r) errores.push(`${i.nombre}: RNodeInterface necesita su radio (frecuencia, ancho, potencia, SF y CR).`);
    else {
      if (!(r.sf >= 5 && r.sf <= 12)) errores.push(`${i.nombre}: spreadingfactor de 5 a 12.`);
      if (!(r.cr >= 5 && r.cr <= 8)) errores.push(`${i.nombre}: codingrate de 5 a 8.`);
      if (!(r.anchoHz >= 7800 && r.anchoHz <= 1625000)) errores.push(`${i.nombre}: bandwidth fuera de 7,8 kHz a 1,625 MHz.`);
      if (!(r.potenciaDbm >= 0)) errores.push(`${i.nombre}: txpower no puede ser negativa.`);
      const mhz = r.frecuenciaHz / 1e6;
      const dentro = Object.values(REGION_BANDS).some((b) => mhz >= b.freqStartMhz && mhz <= b.freqEndMhz);
      if (!dentro) avisos.push(`${i.nombre}: ${mhz} MHz no está en ninguna región de Meshtastic conocida; revisa la normativa.`);
      for (const [k, p] of [["airtime_limit_long", r.limiteAireLargoPct], ["airtime_limit_short", r.limiteAireCortoPct]] as const) {
        if (p !== undefined && !(p > 0 && p <= 100)) errores.push(`${i.nombre}: ${k} es un porcentaje de 0 a 100.`);
      }
    }
  }
  return { errores, avisos };
}

/**
 * Texto de la sección `[reticulum]`, `[logging]` e `[interfaces]` del archivo de configuración.
 * `incluirFrase`: false (defecto) deja el marcador `<PON_AQUI_LA_FRASE_DE_RED>`; la frase real nunca se imprime sin pedirlo.
 */
export function exportarReticulum(c: ConfigReticulum, opts: { incluirFrase?: boolean } = {}): ExportReticulum {
  const errores: string[] = [];
  const avisos: string[] = [];
  const nombres = new Set<string>();
  const lineas: string[] = [
    "[reticulum]",
    `  enable_transport = ${yesno(c.habilitarTransporte)}`,
    `  share_instance = ${yesno(c.compartirInstancia ?? true)}`,
    "",
    "[logging]",
    `  loglevel = ${Number.isInteger(c.nivelRegistro) ? c.nivelRegistro : 4}`,
    "",
    "[interfaces]",
  ];
  if (c.nivelRegistro !== undefined && (!Number.isInteger(c.nivelRegistro) || c.nivelRegistro < 0 || c.nivelRegistro > 7)) {
    errores.push("loglevel: de 0 a 7.");
  }
  if (c.interfaces.length === 0) avisos.push("Sin interfaces: Reticulum no hablará con nadie.");
  for (const i of c.interfaces) {
    const v = validarInterfazReticulum(i);
    errores.push(...v.errores);
    avisos.push(...v.avisos);
    if (nombres.has(i.nombre)) errores.push(`Interfaz «${i.nombre}» repetida.`);
    nombres.add(i.nombre);
    lineas.push("", `  [[${i.nombre}]]`, `    type = ${i.tipo}`, `    enabled = ${yesno(i.activa ?? true)}`);
    if (i.modo) lineas.push(`    mode = ${i.modo}`);
    if (i.saliente !== undefined) lineas.push(`    outgoing = ${yesno(i.saliente)}`);
    if (i.redNombre) lineas.push(`    network_name = ${i.redNombre}`);
    if (i.redFrase) lineas.push(`    passphrase = ${opts.incluirFrase ? i.redFrase : "<PON_AQUI_LA_FRASE_DE_RED>"}`);
    if (i.ifacBits !== undefined) lineas.push(`    ifac_size = ${i.ifacBits}`);
    if (i.topeAnunciosPct !== undefined) lineas.push(`    announce_cap = ${i.topeAnunciosPct}`);
    if (i.anuncioTasaObjetivoSeg !== undefined) lineas.push(`    announce_rate_target = ${i.anuncioTasaObjetivoSeg}`);
    if (i.anuncioTasaGraciaN !== undefined) lineas.push(`    announce_rate_grace = ${i.anuncioTasaGraciaN}`);
    if (i.anuncioTasaPenalSeg !== undefined) lineas.push(`    announce_rate_penalty = ${i.anuncioTasaPenalSeg}`);
    for (const [k, val] of Object.entries(i.opciones ?? {})) lineas.push(`    ${k} = ${typeof val === "boolean" ? yesno(val) : val}`);
    if (i.rnode) {
      const r = i.rnode;
      lineas.push(
        `    frequency = ${Math.round(r.frecuenciaHz)}`, `    bandwidth = ${Math.round(r.anchoHz)}`, `    txpower = ${r.potenciaDbm}`,
        `    spreadingfactor = ${r.sf}`, `    codingrate = ${r.cr}`,
      );
      if (r.limiteAireLargoPct !== undefined) lineas.push(`    airtime_limit_long = ${r.limiteAireLargoPct}`);
      if (r.limiteAireCortoPct !== undefined) lineas.push(`    airtime_limit_short = ${r.limiteAireCortoPct}`);
    }
  }
  return { ok: errores.length === 0, texto: lineas.join("\n") + "\n", avisos, errores };
}
