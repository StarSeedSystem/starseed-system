/**
 * persistencia-ui — lo que la pestaña Router guarda por neurona de las radios por antena (RADUI1216).
 * ═══════════════════════════════════════════════════════════════════════════════
 * Va dentro de `NeuronNetworkConfig.radios` (el mismo almacén que ya usa `router-center`: `getNetworkConfig`/`setNetworkConfig`).
 * `migrarRadios` acepta cualquier cosa que haya en disco (nada, otra versión, datos rotos) y devuelve siempre un valor
 * usable, sin tirar lo que sí se entiende y diciendo qué se ha tocado. Y sincroniza con el inventario de antenas que ya
 * existe (`TelecomAntenna`): cada antena del inventario aparece como una antena de radio con id «inv:<id>».
 * Módulo PURO: sin React, sin red, sin `localStorage`.
 */

import { regionLoraDe, regionWifiDe, claseDeAntenaExistente } from "./perfiles-antena";
import { configPorDefecto, type ConfigAntenaStarSeed, type ConfigRadioStarSeed, type PilaRadio } from "./modelo-starseed";
import type { ResultadoDetector } from "./detector";
import { CAMPOS_AJUSTE, repartoPorUsoDe, type AjusteAntenaUi } from "./manual";
import { CLASES_ANTENA, USOS_DATO, type CapaMalla, type ClaseAntena, type UsoDato } from "./tipos";

export const VERSION_RADIOS = 1 as const;

/** Prioridad de un uso en una antena. «no» = esa antena no sirve para ese uso. */
export type PrioridadUso = "alta" | "normal" | "no";
export const PRIORIDADES_USO: readonly PrioridadUso[] = ["alta", "normal", "no"];

/** De quién es la antena: esta neurona o un router/nodo de la cuenta. */
export interface DuenoAntena {
  tipo: "neurona" | "router";
  /** Id del router en `starseed.routers-malla.v1`; vacío para la neurona. */
  id: string;
  etiqueta: string;
}

export interface RadiosGuardado {
  version: typeof VERSION_RADIOS;
  config: ConfigRadioStarSeed;
  ajustes: Record<string, AjusteAntenaUi>;
  duenos: Record<string, DuenoAntena>;
  prioridades: Record<string, Partial<Record<UsoDato, PrioridadUso>>>;
  /** Detector multiespectro automático: encendido por defecto. */
  detectorActivo: boolean;
  /** Preset elegido en el panel de presets (solo para recordar la elección). */
  presetMeshtastic?: string;
  /**
   * REV1220-1 · La región LoRa la eligió la persona en el selector «Región LoRa» (no salió del país). Una migración nunca
   * la toca. Elegir país la vuelve a poner en `false`.
   */
  regionLoraAMano?: boolean;
  /** REV1220-1 · Versión de la corrección de región LoRa ya aplicada a este guardado (se aplica una sola vez). */
  migracionRegion?: number;
}

/** REV1220-1 · Versión de la corrección de región LoRa por país (SIM1220-D8). Con ella, ya no se vuelve a corregir. */
export const MIGRACION_REGION_LORA = 1 as const;

export const DUENO_NEURONA: DuenoAntena = { tipo: "neurona", id: "", etiqueta: "Esta neurona" };

const REG_WIFI_POR_PAIS: Record<string, "EU" | "US" | "JP"> = { US: "US", CA: "US", MX: "US", JP: "JP" };
const PAISES_UE = new Set("AT BE BG HR CY CZ DK EE FI FR DE GR HU IE IT LV LT LU MT NL PL PT RO SK SI ES SE GB NO CH IS LI".split(" "));

/**
 * SIM1220-D8 · Región LoRa por país (ISO-3166 alpha-2), solo donde hay fuente. Antes AR, CO, CL, PE y BR caían en EU_868
 * (869 MHz), que no es banda libre allí. Fuentes (consultadas el 20-12-2026):
 *  · Meshtastic, «LoRa Region by Country» (meshtastic.org/docs/configuration/region-by-country): AR, CL, CO → ANZ;
 *    BR → ANZ o BR_902; CA y US → US; JP → JP; Europa (CEPT) → EU_868.
 *  · LoRa Alliance RP002-1.0.3 «Regional Parameters», tabla por país: PE 915–928 MHz → AU915-928 (Meshtastic no lista
 *    Perú).
 *  · The Things Network, «Frequency Plans by Country»: AR, BR, CL → AU915-928; MX, CA, US → US902-928.
 *  · ANZ = 915–928 MHz: cabe dentro de la banda libre de los cinco (y dentro de 902–928 en Colombia, que TTN da como
 *    US902-928). BR_902 (902–907,5) no está en `REGION_BANDS`; ANZ es la opción de Meshtastic para Brasil que sí está.
 * Las potencias y el ciclo legales son los de `REGION_BANDS` para la región, no un estudio por país.
 */
const REGION_LORA_POR_PAIS: Record<string, string> = {
  US: "US", CA: "US", MX: "US", JP: "JP",
  AR: "ANZ", BR: "ANZ", CL: "ANZ", CO: "ANZ", PE: "ANZ",
  // REV1220-2: Meshtastic (misma página, 20-12-2026): Australia → ANZ; Nueva Zelanda → ANZ o NZ_865 (no está en REGION_BANDS).
  AU: "ANZ", NZ: "ANZ",
};

/** Países cuyo defecto en eb15c835 era US o JP, nunca EU_868: un EU_868 guardado allí lo eligió la persona. */
const DEFECTO_ANTIGUO_NO_EU = new Set(["US", "CA", "MX", "JP"]);
/** ¿Pudo ser EU_868 el defecto antiguo (eb15c835) de este país? Lo fue de todo país salvo US, CA, MX y JP. */
function defectoAntiguoEu868(pais: string | undefined): boolean {
  return !DEFECTO_ANTIGUO_NO_EU.has((pais ?? "").trim().toUpperCase());
}

/** Región LoRa cuando no se sabe cuál es la legal: ninguna. Con «UNSET» no hay canales y no se transmite por LoRa. */
export const REGION_LORA_SIN_PAIS = "UNSET";

/**
 * Región por defecto a partir del país de la neurona (ISO-3166 alpha-2). Sin país, o con un país sin región conocida:
 * `regionLora: "UNSET"` y `conocida: false` (no se transmite por LoRa hasta elegir país o región a mano). Antes caía en
 * EU_868, que fuera de Europa puede ser una banda ilegal.
 */
export function regionesPorPais(pais: string | undefined): { regionLora: string; regionWifi: "EU" | "US" | "JP"; conocida: boolean } {
  const p = (pais ?? "").trim().toUpperCase();
  const regionWifi = REG_WIFI_POR_PAIS[p] ?? "EU";
  if (PAISES_UE.has(p)) return { regionLora: "EU_868", regionWifi: "EU", conocida: true };
  const regionLora = REGION_LORA_POR_PAIS[p];
  if (regionLora) return { regionLora, regionWifi, conocida: true };
  return { regionLora: REGION_LORA_SIN_PAIS, regionWifi, conocida: false };
}

/** Países que el selector ofrece (ISO-3166 alpha-2). Un código guardado que no esté aquí se conserva y se muestra tal cual. */
export const PAISES_RADIO: readonly { codigo: string; nombre: string }[] = [
  { codigo: "MX", nombre: "México" }, { codigo: "US", nombre: "Estados Unidos" }, { codigo: "CA", nombre: "Canadá" },
  { codigo: "ES", nombre: "España" }, { codigo: "FR", nombre: "Francia" }, { codigo: "DE", nombre: "Alemania" },
  { codigo: "IT", nombre: "Italia" }, { codigo: "PT", nombre: "Portugal" }, { codigo: "GB", nombre: "Reino Unido" },
  { codigo: "JP", nombre: "Japón" }, { codigo: "AR", nombre: "Argentina" }, { codigo: "CO", nombre: "Colombia" },
  { codigo: "CL", nombre: "Chile" }, { codigo: "PE", nombre: "Perú" }, { codigo: "BR", nombre: "Brasil" },
  { codigo: "AU", nombre: "Australia" }, { codigo: "NZ", nombre: "Nueva Zelanda" },
];

const ZONA_PAIS: Record<string, string> = {
  "america/mexico_city": "MX", "america/cancun": "MX", "america/monterrey": "MX", "america/merida": "MX", "america/tijuana": "MX",
  "america/chihuahua": "MX", "america/hermosillo": "MX", "america/mazatlan": "MX", "america/matamoros": "MX", "america/ciudad_juarez": "MX",
  "america/new_york": "US", "america/chicago": "US", "america/denver": "US", "america/los_angeles": "US", "america/phoenix": "US",
  "america/toronto": "CA", "america/vancouver": "CA", "america/edmonton": "CA", "america/argentina/buenos_aires": "AR",
  "america/bogota": "CO", "america/santiago": "CL", "america/lima": "PE", "america/sao_paulo": "BR", "europe/madrid": "ES",
  "europe/paris": "FR", "europe/berlin": "DE", "europe/rome": "IT", "europe/lisbon": "PT", "europe/london": "GB", "asia/tokyo": "JP",
  "australia/sydney": "AU", "australia/melbourne": "AU", "australia/brisbane": "AU", "australia/perth": "AU", "australia/adelaide": "AU",
  "australia/hobart": "AU", "australia/darwin": "AU", "pacific/auckland": "NZ",
};

/**
 * País (ISO-3166 alpha-2) deducido de la zona horaria y, si no basta, de la región del idioma del aparato («es-MX» → MX).
 * Zona e idioma desconocidos: `undefined` («sin país»), nunca una suposición.
 */
export function paisDelAparato(zona?: string, idioma?: string): string | undefined {
  const porZona = ZONA_PAIS[(zona ?? "").trim().toLowerCase()];
  if (porZona) return porZona;
  const r = /^[a-z]{2,3}[-_]([A-Za-z]{2})$/.exec((idioma ?? "").trim());
  return r ? r[1].toUpperCase() : undefined;
}

export interface AntenaInventario { id: string; kind: string; label: string; band?: string; neuronId?: string }

/** Una antena del inventario → antena de radio (id «inv:<id>»); null si su tipo no es una clase que se sepa configurar. */
export function antenaDeInventario(a: AntenaInventario): ConfigAntenaStarSeed | null {
  const clase = claseDeAntenaExistente(a.kind, a.band);
  if (!clase) return null;
  return { id: `inv:${a.id}`, clase, etiqueta: a.label };
}

const esObjeto = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);
const esClase = (x: unknown): x is ClaseAntena => typeof x === "string" && (CLASES_ANTENA as readonly string[]).includes(x);
const esUso = (x: unknown): x is UsoDato => typeof x === "string" && (USOS_DATO as readonly string[]).includes(x);

function limpiarAntena(x: unknown, notas: string[]): ConfigAntenaStarSeed | null {
  if (!esObjeto(x) || typeof x.id !== "string" || !x.id.trim() || !esClase(x.clase)) {
    notas.push("Se descartó una antena guardada que no se entendía.");
    return null;
  }
  const a: ConfigAntenaStarSeed = { id: x.id, clase: x.clase, etiqueta: typeof x.etiqueta === "string" && x.etiqueta.trim() ? x.etiqueta : x.id };
  if (typeof x.region === "string") a.region = x.region;
  if (typeof x.automatico === "boolean") a.automatico = x.automatico;
  if (x.pila === "starseed" || x.pila === "meshtastic" || x.pila === "reticulum") a.pila = x.pila as PilaRadio;
  if (Array.isArray(x.usos)) a.usos = x.usos.filter(esUso);
  if (Array.isArray(x.capas)) a.capas = x.capas.filter((c): c is CapaMalla => c === "publica" || c === "privada");
  if (esObjeto(x.capacidades)) a.capacidades = x.capacidades as ConfigAntenaStarSeed["capacidades"];
  if (esObjeto(x.meshtastic)) a.meshtastic = x.meshtastic as ConfigAntenaStarSeed["meshtastic"];
  if (esObjeto(x.reticulum)) {
    // La frase de red nunca se guarda en el navegador: si venía de una versión anterior, se tira.
    const { redFrase: _frase, ...resto } = x.reticulum as Record<string, unknown>;
    if (_frase !== undefined) notas.push(`Antena «${a.etiqueta}»: se quitó una frase de red guardada en claro.`);
    a.reticulum = resto as ConfigAntenaStarSeed["reticulum"];
  }
  return a;
}

function limpiarAjuste(x: unknown): AjusteAntenaUi {
  if (!esObjeto(x)) return {};
  const out: Record<string, unknown> = {};
  for (const k of CAMPOS_AJUSTE) {
    const v = x[k];
    if (v === undefined) continue;
    if (k === "loraPersonalizado") { if (esObjeto(v) && Number.isFinite(v.sf) && Number.isFinite(v.cr)) out[k] = { sf: Number(v.sf), cr: Number(v.cr) }; }
    else if (k === "canalId" || k === "presetLora" || k === "phyBle" || k === "estandarWifi" || k === "modulacionId") { if (typeof v === "string" && v) out[k] = v; }
    else if (typeof v === "number" && Number.isFinite(v)) out[k] = v;
  }
  return out as AjusteAntenaUi;
}

export interface EntradaMigracion {
  neuronaId: string;
  pais?: string;
  inventario?: readonly AntenaInventario[];
}

export interface ResultadoMigracion { valor: RadiosGuardado; notas: string[]; cambio: boolean }

/**
 * Devuelve siempre un `RadiosGuardado` válido. `bruto` puede ser undefined (neurona sin nada guardado), una versión
 * distinta o datos rotos: se conserva lo que se entiende y se anota lo demás. Las antenas del inventario se añaden y
 * las «inv:*» cuyo registro ya no existe se quitan; las que el usuario añadió a mano nunca se tocan.
 */
export function migrarRadios(bruto: unknown, e: EntradaMigracion): ResultadoMigracion {
  const notas: string[] = [];
  const reg = regionesPorPais(e.pais);
  const base: RadiosGuardado = {
    version: VERSION_RADIOS, config: configPorDefecto(e.neuronaId, reg.regionLora, reg.regionWifi), ajustes: {}, duenos: {}, prioridades: {}, detectorActivo: true,
    migracionRegion: MIGRACION_REGION_LORA,
  };
  let v = base;
  let hayBruto = false;
  let marcaNueva = false;
  if (bruto !== undefined && bruto !== null) {
    hayBruto = true;
    if (!esObjeto(bruto)) notas.push("La configuración de radios guardada estaba rota: se empezó de cero.");
    else if (bruto.version !== VERSION_RADIOS) notas.push(`La configuración de radios guardada era de otra versión (${String(bruto.version)}): se empezó de cero sin tocar tus antenas.`);
    else if (!esObjeto(bruto.config)) notas.push("La configuración de radios guardada no tenía datos: se empezó de cero.");
    else {
      const c = bruto.config;
      const antenas: ConfigAntenaStarSeed[] = [];
      const vistos = new Set<string>();
      for (const x of Array.isArray(c.antenas) ? c.antenas : []) {
        const a = limpiarAntena(x, notas);
        if (a && !vistos.has(a.id)) { vistos.add(a.id); antenas.push(a); }
      }
      let regionLora = typeof c.regionLora === "string" && regionLoraDe(c.regionLora) ? c.regionLora : reg.regionLora;
      const regionWifi = typeof c.regionWifi === "string" ? regionWifiDe(c.regionWifi) ?? reg.regionWifi : reg.regionWifi;
      const sinTx = regionLora === REGION_LORA_SIN_PAIS ? " (ninguna: no se transmite por LoRa hasta que elijas país o región)" : "";
      if (typeof c.regionLora === "string" && c.regionLora !== REGION_LORA_SIN_PAIS && !regionLoraDe(c.regionLora)) {
        notas.push(`La región LoRa «${c.regionLora}» ya no existe: se usa ${regionLora}${sinTx}.`);
      }
      // SIM1220-D8 + REV1220-1: EU_868 era el defecto antiguo (eb15c835) de todo país fuera de US/CA/MX/JP. Si el país
      // de la neurona tiene ahora otra región conocida y ese EU_868 pudo ser ese defecto, se corrige UNA sola vez
      // (marca `migracionRegion`). Nunca se toca: lo marcado «a mano», un guardado ya migrado, ni EU_868 en US/CA/MX/JP
      // (allí el defecto antiguo nunca fue EU_868, así que lo eligió la persona, p. ej. porque está en Europa).
      const regionAMano = bruto.regionLoraAMano === true;
      const yaMigrado = typeof bruto.migracionRegion === "number" && bruto.migracionRegion >= MIGRACION_REGION_LORA;
      if (!regionAMano && !yaMigrado) {
        if (regionLora === "EU_868" && reg.conocida && reg.regionLora !== "EU_868" && defectoAntiguoEu868(e.pais)) {
          notas.push(`La región LoRa EU 868 (869 MHz) no es la de tu país: se cambió a ${reg.regionLora}. Si la elegiste tú, vuelve a elegirla y no se tocará más.`);
          regionLora = reg.regionLora;
        }
        marcaNueva = true;
      }
      const ids = new Set(antenas.map((a) => a.id));
      const ajustes: Record<string, AjusteAntenaUi> = {};
      if (esObjeto(bruto.ajustes)) for (const [id, aj] of Object.entries(bruto.ajustes)) if (ids.has(id)) ajustes[id] = limpiarAjuste(aj);
      const duenos: Record<string, DuenoAntena> = {};
      if (esObjeto(bruto.duenos)) {
        for (const [id, d] of Object.entries(bruto.duenos)) {
          if (ids.has(id) && esObjeto(d) && (d.tipo === "neurona" || d.tipo === "router") && typeof d.etiqueta === "string") duenos[id] = { tipo: d.tipo, id: typeof d.id === "string" ? d.id : "", etiqueta: d.etiqueta };
        }
      }
      const prioridades: RadiosGuardado["prioridades"] = {};
      if (esObjeto(bruto.prioridades)) {
        for (const [id, p] of Object.entries(bruto.prioridades)) {
          if (!ids.has(id) || !esObjeto(p)) continue;
          const o: Partial<Record<UsoDato, PrioridadUso>> = {};
          for (const u of USOS_DATO) if (PRIORIDADES_USO.includes(p[u] as PrioridadUso)) o[u] = p[u] as PrioridadUso;
          prioridades[id] = o;
        }
      }
      v = {
        version: VERSION_RADIOS,
        config: {
          version: 1, neuronaId: e.neuronaId, automatico: c.automatico !== false, regionLora, regionWifi,
          indicativo: typeof c.indicativo === "string" ? c.indicativo : null, antenas,
          habilitarTransporteReticulum: c.habilitarTransporteReticulum === true,
        },
        ajustes, duenos, prioridades,
        detectorActivo: bruto.detectorActivo !== false,
        presetMeshtastic: typeof bruto.presetMeshtastic === "string" ? bruto.presetMeshtastic : undefined,
        ...(bruto.regionLoraAMano === true ? { regionLoraAMano: true } : {}),
        migracionRegion: MIGRACION_REGION_LORA,
      };
    }
  }
  // Inventario: se añaden las nuevas y se quitan las «inv:*» que ya no están
  const inv = e.inventario ?? [];
  const delInv = new Map<string, ConfigAntenaStarSeed>();
  for (const a of inv) { const x = antenaDeInventario(a); if (x) delInv.set(x.id, x); }
  const antenas = v.config.antenas.filter((a) => !a.id.startsWith("inv:") || delInv.has(a.id));
  let cambio = antenas.length !== v.config.antenas.length;
  for (const [id, a] of delInv) {
    const ya = antenas.find((x) => x.id === id);
    if (ya) { if (ya.etiqueta !== a.etiqueta) { ya.etiqueta = a.etiqueta; cambio = true; } continue; }
    antenas.push(a);
    cambio = true;
  }
  const ids = new Set(antenas.map((a) => a.id));
  const limpiar = <T,>(m: Record<string, T>): Record<string, T> => Object.fromEntries(Object.entries(m).filter(([id]) => ids.has(id)));
  v = { ...v, config: { ...v.config, antenas }, ajustes: limpiar(v.ajustes), duenos: limpiar(v.duenos), prioridades: limpiar(v.prioridades) };
  if (hayBruto && (notas.length || marcaNueva)) cambio = true;
  return { valor: v, notas, cambio };
}

/**
 * Aplica «no usar» por antena y uso: el veredicto pasa a «no-apta» con el motivo a la vista y el reparto se recalcula.
 * (No se hace dándole al detector una lista de usos vacía: vacía significa «todos».)
 */
export function aplicarPrioridades(r: ResultadoDetector, prioridades: RadiosGuardado["prioridades"]): ResultadoDetector {
  const elecciones = r.elecciones.map((e) => {
    const p = prioridades[e.antenaId];
    if (!p) return e;
    return {
      ...e,
      usos: e.usos.map((u) => (p[u.uso] === "no" ? { ...u, aptitud: "no-apta" as const, motivo: "la dejaste fuera de este uso" } : u)),
    };
  });
  return { ...r, elecciones, repartoPorUso: repartoPorUsoDe(elecciones) };
}

/**
 * Ordena el reparto por uso respetando la prioridad «alta» del usuario: primero las antenas marcadas «alta» para ese
 * uso (entre ellas, el orden del detector) y luego las demás. No cambia qué antenas sirven, solo el orden.
 */
export function ordenarRepartoPorPrioridad<T extends { antenaId: string }>(
  uso: UsoDato, reparto: readonly T[], prioridades: RadiosGuardado["prioridades"],
): T[] {
  const altas = reparto.filter((r) => prioridades[r.antenaId]?.[uso] === "alta");
  const resto = reparto.filter((r) => prioridades[r.antenaId]?.[uso] !== "alta");
  return [...altas, ...resto];
}
