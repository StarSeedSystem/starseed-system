/**
 * fraccionado — reparto de un flujo entre varias antenas, FEC, cifrado por capa y reensamblado (RAD1216).
 * ═══════════════════════════════════════════════════════════════════════════════
 * Un flujo se parte en trozos y se reparte entre N pares antena-canal según su capacidad medida.
 *   · Capa pública: el contenido va en claro y el manifiesto lleva su resumen SHA-256 firmado.
 *   · Capa privada: cada trozo se sella de extremo a extremo con AES-256-GCM (`cifrado-archivo.ts`, el mismo sellado
 *     que ya usan los archivos de la malla); quien reenvía solo ve texto cifrado. Los pares cuya antena no permite
 *     cifrar (radioaficionado) quedan fuera de la capa privada.
 *   · FEC opcional: un trozo de paridad XOR por grupo de k trozos, y los miembros de un grupo van SIEMPRE a pares
 *     distintos; así, perder un canal entero pierde como mucho un trozo por grupo y se recupera.
 * La clave de contenido la reparte el que llama con `sellarOferta` (sobres por destinatario); aquí solo se usa.
 * Módulo PURO (Web Crypto inyectado por el entorno; sin red).
 */

import { abrirTrozo, aB64, BYTES_TAG_GCM, deB64, sellarTrozo, type ClaveContenido } from "@/lib/malla/cifrado-archivo";
import type { CapaMalla } from "./tipos";

export interface ParAntenaCanal {
  /** Identificador único del par (p. ej. "lora-1/slot19"). */
  id: string;
  antenaId: string;
  canalId: string;
  /** Capacidad MEDIDA (kbps). 0 o ausente = no se usa. */
  capacidadKbps: number;
  /** false si la antena no permite cifrar (radioaficionado): queda fuera de la capa privada. */
  cifradoPermitido?: boolean;
  /** Pérdida medida 0..1; solo informativa. */
  perdida?: number;
}

export interface OpcionesFraccionado {
  idFlujo: string;
  capa: CapaMalla;
  /** Tamaño de cada trozo de datos en bytes (por defecto 1024). */
  tamTrozo?: number;
  /** FEC: k trozos de datos por cada trozo de paridad; 0 o ausente = sin FEC. */
  fecK?: number;
}

export interface TrozoPlan {
  /** Índice del trozo dentro de su flujo: datos 0…m-1, paridad m…m+g-1. */
  indice: number;
  tipo: "datos" | "paridad";
  grupo: number;
  parId: string;
  /** Bytes del trozo tal como viaja (sellado si la capa es privada). */
  bytes: Uint8Array;
}

export interface Manifiesto {
  version: 1;
  idFlujo: string;
  capa: CapaMalla;
  /** Bytes de contenido (sin sellos). */
  bytesTotales: number;
  tamTrozo: number;
  /** Cantidad de trozos de datos. */
  trozosDatos: number;
  fecK: number;
  /** Longitud en el cable de cada trozo de datos (una más por sello en privada). */
  longitudes: number[];
  /** Pública: SHA-256 del contenido en base64. Privada: ausente (no se filtra nada del contenido). */
  sha256?: string;
  /** Pública: firma del manifiesto en base64. */
  firma?: string;
  /** Pares usados, para que el receptor sepa por dónde esperar cada trozo. */
  asignacion: { indice: number; parId: string }[];
}

export interface PlanFraccionado {
  ok: boolean;
  manifiesto: Manifiesto | null;
  trozos: TrozoPlan[];
  /** Bytes por par. */
  repartoBytes: Record<string, number>;
  /** Fracción ideal por par (según capacidad) y la real tras la regla de pares distintos por grupo. */
  repartoIdeal: Record<string, number>;
  repartoReal: Record<string, number>;
  /** Segundos estimados por par con su capacidad (no es una promesa). */
  segundosPorPar: Record<string, number>;
  avisos: string[];
  error?: string;
}

export interface Firmador {
  firmar(bytes: Uint8Array): Promise<string>;
  verificar(bytes: Uint8Array, firmaB64: string): Promise<boolean>;
}

/** Firmador ECDSA P-256 con SHA-256 sobre un par de claves de Web Crypto. */
export function firmadorEcdsa(par: { privateKey?: CryptoKey; publicKey: CryptoKey }): Firmador {
  const s = globalThis.crypto.subtle;
  return {
    async firmar(bytes) {
      if (!par.privateKey) throw new Error("sin clave privada");
      return aB64(new Uint8Array(await s.sign({ name: "ECDSA", hash: "SHA-256" }, par.privateKey, bytes as BufferSource)));
    },
    async verificar(bytes, firma) {
      const raw = deB64(firma);
      if (!raw) return false;
      try {
        return await s.verify({ name: "ECDSA", hash: "SHA-256" }, par.publicKey, raw as BufferSource, bytes as BufferSource);
      } catch {
        return false;
      }
    },
  };
}

const enc = new TextEncoder();

/** Texto canónico del manifiesto (sin la firma) que se firma y se verifica. */
export function textoFirmable(m: Manifiesto): Uint8Array {
  const { firma: _f, ...resto } = m;
  return enc.encode(JSON.stringify([resto.version, resto.idFlujo, resto.capa, resto.bytesTotales, resto.tamTrozo, resto.trozosDatos, resto.fecK, resto.longitudes, resto.sha256 ?? null, resto.asignacion.map((a) => [a.indice, a.parId])]));
}

async function sha256B64(bytes: Uint8Array): Promise<string> {
  return aB64(new Uint8Array(await globalThis.crypto.subtle.digest("SHA-256", bytes as BufferSource)));
}

function xor(destino: Uint8Array, otro: Uint8Array): void {
  for (let i = 0; i < otro.length; i++) destino[i] ^= otro[i];
}

function fallo(error: string, avisos: string[] = []): PlanFraccionado {
  return { ok: false, manifiesto: null, trozos: [], repartoBytes: {}, repartoIdeal: {}, repartoReal: {}, segundosPorPar: {}, avisos, error };
}

/**
 * Parte `contenido` en trozos y los reparte entre los pares. Devuelve el manifiesto (firmado si es pública) y los trozos.
 * `clave` es obligatoria en la capa privada; `firmador` es obligatorio en la pública.
 */
export async function planificarFraccionado(
  contenido: Uint8Array, pares: readonly ParAntenaCanal[], opts: OpcionesFraccionado,
  creds: { clave?: ClaveContenido | null; firmador?: Firmador | null } = {},
): Promise<PlanFraccionado> {
  const avisos: string[] = [];
  const tam = Math.max(16, Math.floor(opts.tamTrozo ?? 1024));
  const privada = opts.capa === "privada";
  let usables = pares.filter((p) => p.capacidadKbps > 0 && Number.isFinite(p.capacidadKbps));
  if (usables.length < pares.length) avisos.push(`${pares.length - usables.length} par(es) sin capacidad medida no se usan.`);
  if (privada) {
    const sin = usables.filter((p) => p.cifradoPermitido === false);
    if (sin.length) avisos.push(`${sin.map((p) => p.id).join(", ")}: la antena no permite cifrar y queda fuera de la capa privada.`);
    usables = usables.filter((p) => p.cifradoPermitido !== false);
  }
  const ids = new Set<string>();
  for (const p of usables) {
    if (ids.has(p.id)) return fallo(`Par «${p.id}» repetido.`, avisos);
    ids.add(p.id);
  }
  if (usables.length === 0) return fallo("No hay ningún par antena-canal utilizable para esta capa.", avisos);
  if (privada && !creds.clave) return fallo("La capa privada necesita la clave de contenido.", avisos);
  if (!privada && !creds.firmador) return fallo("La capa pública necesita un firmador para firmar el manifiesto.", avisos);
  if (contenido.length === 0) return fallo("No hay nada que enviar.", avisos);

  const m = Math.ceil(contenido.length / tam);
  // Trozos de datos (sellados si es privada)
  const datos: Uint8Array[] = [];
  for (let i = 0; i < m; i++) {
    const claro = contenido.slice(i * tam, (i + 1) * tam);
    if (privada) {
      const sellado = await sellarTrozo(creds.clave as ClaveContenido, opts.idFlujo, i, m, claro.buffer.slice(claro.byteOffset, claro.byteOffset + claro.byteLength) as ArrayBuffer);
      if (!sellado) return fallo(`No se pudo sellar el trozo ${i}.`, avisos);
      datos.push(new Uint8Array(sellado));
    } else datos.push(claro);
  }

  // FEC: k efectivo ≤ pares − 1 para que los miembros del grupo y su paridad vayan a pares distintos
  let k = Math.max(0, Math.floor(opts.fecK ?? 0));
  if (k > 0 && usables.length < 2) { avisos.push("Con un solo par no hay FEC posible: la paridad iría al mismo canal que los datos."); k = 0; }
  if (k > usables.length - 1) { avisos.push(`FEC: k se reduce de ${k} a ${usables.length - 1} (cada grupo necesita pares distintos).`); k = usables.length - 1; }
  const grupos: number[][] = [];
  const paso = k > 0 ? k : 1;
  for (let i = 0; i < m; i += paso) grupos.push(Array.from({ length: Math.min(paso, m - i) }, (_, j) => i + j));

  const trozos: TrozoPlan[] = datos.map((b, i) => ({ indice: i, tipo: "datos" as const, grupo: Math.floor(i / paso), parId: "", bytes: b }));
  if (k > 0) {
    grupos.forEach((g, gi) => {
      const largo = Math.max(...g.map((i) => datos[i].length));
      const p = new Uint8Array(largo);
      for (const i of g) xor(p, datos[i]);
      trozos.push({ indice: m + gi, tipo: "paridad", grupo: gi, parId: "", bytes: p });
    });
  }

  // Reparto por «déficit»: cada trozo va al par con menos bytes por kbps, sin repetir par dentro de un grupo
  const capTotal = usables.reduce((s, p) => s + p.capacidadKbps, 0);
  const acumulado: Record<string, number> = Object.fromEntries(usables.map((p) => [p.id, 0]));
  const cap = Object.fromEntries(usables.map((p) => [p.id, p.capacidadKbps]));
  for (let gi = 0; gi < grupos.length; gi++) {
    const delGrupo = trozos.filter((t) => t.grupo === gi);
    const usados = new Set<string>();
    for (const t of delGrupo) {
      const libres = usables.filter((p) => k === 0 || !usados.has(p.id));
      libres.sort((a, b) => acumulado[a.id] / cap[a.id] - acumulado[b.id] / cap[b.id] || a.id.localeCompare(b.id));
      const elegido = libres[0];
      t.parId = elegido.id;
      usados.add(elegido.id);
      acumulado[elegido.id] += t.bytes.length;
    }
  }
  trozos.sort((a, b) => a.indice - b.indice);

  const totalBytes = Object.values(acumulado).reduce((s, v) => s + v, 0);
  const repartoIdeal = Object.fromEntries(usables.map((p) => [p.id, p.capacidadKbps / capTotal]));
  const repartoReal = Object.fromEntries(usables.map((p) => [p.id, totalBytes ? acumulado[p.id] / totalBytes : 0]));
  if (k > 0) {
    const desvio = Math.max(...usables.map((p) => Math.abs(repartoReal[p.id] - repartoIdeal[p.id])));
    if (desvio > 0.1) avisos.push(`El FEC obliga a repartir cada grupo entre ${k + 1} pares distintos y el reparto se aparta ${Math.round(desvio * 100)} puntos del ideal por capacidad; con un k menor o más pares se acerca.`);
  }
  const segundosPorPar = Object.fromEntries(usables.map((p) => [p.id, Math.round((acumulado[p.id] * 8) / (p.capacidadKbps * 1000) * 100) / 100]));

  const manifiesto: Manifiesto = {
    version: 1, idFlujo: opts.idFlujo, capa: opts.capa, bytesTotales: contenido.length, tamTrozo: tam, trozosDatos: m, fecK: k,
    longitudes: datos.map((d) => d.length), asignacion: trozos.map((t) => ({ indice: t.indice, parId: t.parId })),
  };
  if (!privada) {
    manifiesto.sha256 = await sha256B64(contenido);
    manifiesto.firma = await (creds.firmador as Firmador).firmar(textoFirmable(manifiesto));
  }
  return { ok: true, manifiesto, trozos, repartoBytes: acumulado, repartoIdeal, repartoReal, segundosPorPar, avisos };
}

export interface ResultadoReensamblado {
  ok: boolean;
  contenido: Uint8Array | null;
  faltantes: number[];
  recuperadosPorParidad: number[];
  motivo?: string;
}

/**
 * Reensambla desde los trozos que llegaron (`recibidos`: índice → bytes). Recupera con la paridad lo que falte (uno por
 * grupo), abre los sellos (privada) o comprueba firma y SHA-256 (pública). Cualquier fallo devuelve `ok: false` con motivo.
 */
export async function reensamblar(
  m: Manifiesto, recibidos: ReadonlyMap<number, Uint8Array>,
  creds: { clave?: ClaveContenido | null; firmador?: Firmador | null } = {},
): Promise<ResultadoReensamblado> {
  const privada = m.capa === "privada";
  if (!privada) {
    if (!creds.firmador || !m.firma || !(await creds.firmador.verificar(textoFirmable(m), m.firma))) {
      return { ok: false, contenido: null, faltantes: [], recuperadosPorParidad: [], motivo: "la firma del manifiesto no es válida" };
    }
  } else if (!creds.clave) {
    return { ok: false, contenido: null, faltantes: [], recuperadosPorParidad: [], motivo: "falta la clave de contenido" };
  }
  const k = m.fecK;
  const paso = k > 0 ? k : 1;
  const datos: (Uint8Array | null)[] = Array.from({ length: m.trozosDatos }, (_, i) => {
    const r = recibidos.get(i);
    return r && r.length === m.longitudes[i] ? r : null;
  });
  const recuperados: number[] = [];
  if (k > 0) {
    const grupos = Math.ceil(m.trozosDatos / paso);
    for (let gi = 0; gi < grupos; gi++) {
      const miembros = Array.from({ length: Math.min(paso, m.trozosDatos - gi * paso) }, (_, j) => gi * paso + j);
      const faltan = miembros.filter((i) => datos[i] === null);
      const par = recibidos.get(m.trozosDatos + gi);
      if (faltan.length === 1 && par) {
        const falta = faltan[0];
        const r = new Uint8Array(par);
        for (const i of miembros) if (i !== falta) xor(r, datos[i] as Uint8Array);
        datos[falta] = r.slice(0, m.longitudes[falta]);
        recuperados.push(falta);
      }
    }
  }
  const faltantes = datos.map((d, i) => (d === null ? i : -1)).filter((i) => i >= 0);
  if (faltantes.length) return { ok: false, contenido: null, faltantes, recuperadosPorParidad: recuperados, motivo: `faltan ${faltantes.length} trozo(s) y la paridad no alcanza` };

  const salida = new Uint8Array(m.bytesTotales);
  let pos = 0;
  for (let i = 0; i < m.trozosDatos; i++) {
    let claro: Uint8Array;
    if (privada) {
      const t = datos[i] as Uint8Array;
      if (t.length < BYTES_TAG_GCM) return { ok: false, contenido: null, faltantes: [i], recuperadosPorParidad: recuperados, motivo: `el trozo ${i} es demasiado corto` };
      const ab = await abrirTrozo(creds.clave as ClaveContenido, m.idFlujo, i, m.trozosDatos, t.buffer.slice(t.byteOffset, t.byteOffset + t.byteLength) as ArrayBuffer);
      if (!ab) return { ok: false, contenido: null, faltantes: [i], recuperadosPorParidad: recuperados, motivo: `el trozo ${i} no pasa la comprobación de integridad` };
      claro = new Uint8Array(ab);
    } else claro = datos[i] as Uint8Array;
    if (pos + claro.length > m.bytesTotales) return { ok: false, contenido: null, faltantes: [], recuperadosPorParidad: recuperados, motivo: "los trozos suman más que el total anunciado" };
    salida.set(claro, pos);
    pos += claro.length;
  }
  if (pos !== m.bytesTotales) return { ok: false, contenido: null, faltantes: [], recuperadosPorParidad: recuperados, motivo: "los trozos suman menos que el total anunciado" };
  if (!privada && m.sha256 && (await sha256B64(salida)) !== m.sha256) {
    return { ok: false, contenido: null, faltantes: [], recuperadosPorParidad: recuperados, motivo: "el resumen SHA-256 no coincide con el contenido" };
  }
  return { ok: true, contenido: salida, faltantes: [], recuperadosPorParidad: recuperados };
}

/** Simula la pérdida de uno o más pares: devuelve solo los trozos que habrían llegado. Útil en pruebas y en la interfaz. */
export function trozosQueLlegan(plan: PlanFraccionado, paresPerdidos: readonly string[] = [], indicesPerdidos: readonly number[] = []): Map<number, Uint8Array> {
  const out = new Map<number, Uint8Array>();
  for (const t of plan.trozos) {
    if (paresPerdidos.includes(t.parId) || indicesPerdidos.includes(t.indice)) continue;
    out.set(t.indice, t.bytes);
  }
  return out;
}

/** Pares utilizables a partir de las elecciones del detector y de la capacidad medida de cada antena. */
export function paresDeElecciones(
  elecciones: readonly { antenaId: string; clase: string; canal: { id: string } | null; kbpsUtiles: number | null }[],
  capacidadMedidaKbps: Readonly<Record<string, number>> = {},
): ParAntenaCanal[] {
  const out: ParAntenaCanal[] = [];
  for (const e of elecciones) {
    // BLE no fija canal (salta de frecuencia solo): su «canal» es el salto adaptativo. Las demás sin canal no se usan.
    const canalId = e.canal ? e.canal.id : e.clase === "ble" ? "salto-adaptativo" : null;
    if (canalId === null) continue;
    const cap = capacidadMedidaKbps[e.antenaId] ?? e.kbpsUtiles ?? 0;
    out.push({ id: `${e.antenaId}/${canalId}`, antenaId: e.antenaId, canalId, capacidadKbps: cap, cifradoPermitido: !["hf", "vhf", "uhf"].includes(e.clase) });
  }
  return out;
}
