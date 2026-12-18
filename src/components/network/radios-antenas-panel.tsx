"use client";

/**
 * RadiosAntenasPanel — configuración de radios por antena en la pestaña Router de Señales (RADUI1216).
 * Todo en «Automático» por defecto: el detector multiespectro mira las lecturas REALES del espectro de este aparato y
 * elige canal, modulación, ancho y potencia de cada antena, diciendo por qué. Cada menú se puede fijar a mano sin
 * límite y cada antena vuelve a automático con un botón. Combina los ajustes de Meshtastic y de Reticulum.
 * Persistencia por neurona en `getNetworkConfig(id).radios` (migrada con `migrarRadios`, sin romper lo guardado).
 * Honestidad: lo que no se mide se rotula «nominal»; la simulación solo existe si la activas tú y queda rotulada.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { REGION_BANDS } from "@/ai/astraura/mesh/antennas";
import { NEURON_ANTENNAS_EVENT, getNetworkConfig, listAntennas, setNetworkConfig } from "@/lib/network/neuron-network";
import {
  CLASES_ANTENA, DUENO_NEURONA, ETIQUETA_CLASE, ETIQUETA_USO, USOS_DATO, aplicarPrioridades, migrarRadios, ordenarRepartoPorPrioridad, resolverConManuales,
  type AjusteAntenaUi, type ClaseAntena, type ConfigAntenaStarSeed, type ConfigRadioStarSeed, type DuenoAntena, type LecturaEspectro, type PrioridadUso,
  type RadiosGuardado, type UsoDato,
} from "@/lib/network/radios";
import { deducirPaisDesdeZona, regionesPorPais } from "@/lib/network/radios";
import { PAISES_UE } from "@/lib/network/radios/persistencia-ui";
import { AntenaTarjeta } from "./radios/antena-tarjeta";
import { Espectrograma } from "./radios/espectrograma";
import { Fraccionado } from "./radios/fraccionado";
import { PresetsRadios } from "./radios/presets";
import { fKbps } from "./radios/formato";
import type { UsarLecturasEspectro } from "./radios/tipos-ui";
import { useLecturasEspectro } from "./use-lecturas-espectro";

const LISTA_ROUTERS = "starseed.routers-malla.v1";
const TODOS = "__todos";
const selectCls = "mt-1 w-full cursor-pointer rounded-md border border-white/10 bg-black/40 px-2 py-1.5 text-sm text-white";
const inputCls = "mt-1 w-full rounded-md border border-white/10 bg-black/40 px-2 py-1.5 text-sm text-white";

interface RouterBasico { id: string; etiqueta: string }

function leerRouters(): RouterBasico[] {
  try {
    const bruto = window.localStorage.getItem(LISTA_ROUTERS);
    if (!bruto) return [];
    const v = JSON.parse(bruto) as unknown;
    if (!Array.isArray(v)) return [];
    return v
      .filter((r): r is { id: string; fabricante?: string; modelo?: string } => !!r && typeof r === "object" && typeof (r as { id?: unknown }).id === "string")
      .map((r) => ({ id: r.id, etiqueta: [r.fabricante, r.modelo].filter(Boolean).join(" ") || r.id }));
  } catch {
    return [];
  }
}

function inventarioPropio(neuronaId: string) {
  try {
    return listAntennas().filter((a) => !a.neuronId || a.neuronId === neuronaId);
  } catch {
    return [];
  }
}

let contador = 0;
const nuevoId = () => `man:${Date.now().toString(36)}${(contador++).toString(36)}`;

const PAISES_VALIDOS = ["MX", "US", "CA", "JP", "ES", "FR", "DE", "IT", "GB", "AU", "BR", "AR", "CN", "KR", "SA", "EG", "ZA", "NG", "NZ", "AE"] as const;
type PaisValido = (typeof PAISES_VALIDOS)[number];
const PAIS_DEFAULT = "ES" as const;

interface Props {
  neuronId: string;
  /** Lector de lecturas reales del espectro; se puede inyectar en pruebas para no tocar red ni Supabase. */
  useLecturas?: UsarLecturasEspectro;
}

function obtenerPaisDeducido(country: string | undefined): string {
  if (country) return country;
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const pais = deducirPaisDesdeZona(tz, navigator?.language?.slice(0, 2) as string | undefined);
    return pais ?? PAIS_DEFAULT;
  } catch {
    return PAIS_DEFAULT;
  }
}

export function RadiosAntenasPanel({ neuronId, useLecturas = useLecturasEspectro }: Props) {
  const lecturas = useLecturas();
  const [g, setG] = useState<RadiosGuardado | null>(null);
  const [notas, setNotas] = useState<string[]>([]);
  const [routers, setRouters] = useState<RouterBasico[]>([]);
  const [filtro, setFiltro] = useState(TODOS);
  const [paisSeleccionado, setPaisSeleccionado] = useState<string>("");
  const [sim, setSim] = useState<{ lecturas: LecturaEspectro[]; t: number } | null>(null);
  const [nuevo, setNuevo] = useState<{ clase: ClaseAntena; etiqueta: string; dueno: string }>({ clase: "lora-subghz", etiqueta: "", dueno: "" });
  const [avisoGuardado, setAvisoGuardado] = useState<string | null>(null);
  const ref = useRef<RadiosGuardado | null>(null);

  const guardar = useCallback((sig: RadiosGuardado) => {
    ref.current = sig;
    setG(sig);
    try {
      setNetworkConfig(neuronId, { radios: sig });
      // `setNetworkConfig` se traga los fallos de almacenamiento: se relee para saber si de verdad quedó guardado.
      if (JSON.stringify(getNetworkConfig(neuronId).radios) !== JSON.stringify(sig)) throw new Error("no guardado");
      setAvisoGuardado(null);
    } catch {
      setAvisoGuardado("No se pudo guardar en este aparato: los cambios valen mientras no cierres la pestaña.");
    }
  }, [neuronId]);

  const cargar = useCallback(() => {
    try {
      const cfg = getNetworkConfig(neuronId);
      const r = migrarRadios(ref.current ?? cfg.radios, { neuronaId: neuronId, pais: cfg.country, inventario: inventarioPropio(neuronId) });
      ref.current = r.valor;
      setG(r.valor);
      setNotas(r.notas);
      if (r.cambio) {
        try { setNetworkConfig(neuronId, { radios: r.valor }); } catch { /* sin almacenamiento */ }
      }
      const pais = obtenerPaisDeducido(cfg.country);
      setPaisSeleccionado(pais);
    } catch {
      const r = migrarRadios(undefined, { neuronaId: neuronId });
      ref.current = r.valor;
      setG(r.valor);
      const pais = obtenerPaisDeducido(undefined);
      setPaisSeleccionado(pais);
    }
    setRouters(leerRouters());
  }, [neuronId]);

  useEffect(() => {
    cargar();
    const alCambiarInventario = () => cargar();
    window.addEventListener(NEURON_ANTENNAS_EVENT, alCambiarInventario);
    return () => window.removeEventListener(NEURON_ANTENNAS_EVENT, alCambiarInventario);
  }, [cargar]);

  const cambiarSim = useCallback((l: LecturaEspectro[] | null) => setSim(l ? { lecturas: l, t: Date.now() } : null), []);

  // Los capas por defecto se escriben explícitas (si no, la exportación asumiría solo «pública»)
  const config: ConfigRadioStarSeed | null = useMemo(() => {
    if (!g) return null;
    return {
      ...g.config,
      antenas: g.config.antenas.map((a) => (a.capas ? a : { ...a, capas: a.clase === "hf" || a.clase === "vhf" || a.clase === "uhf" ? ["publica" as const] : ["publica" as const, "privada" as const] })),
    };
  }, [g]);

  const resultado = useMemo(() => {
    if (!g || !config) return null;
    const delEspectro = sim ? sim.lecturas : lecturas.lecturas;
    const ahora = sim ? sim.t : lecturas.ahora;
    const r = resolverConManuales(config, g.ajustes, delEspectro, ahora, { permitirSimuladas: !!sim, usarLecturas: g.detectorActivo });
    return aplicarPrioridades(r, g.prioridades);
  }, [g, config, sim, lecturas.lecturas, lecturas.ahora]);

  if (!g || !config || !resultado) {
    return <div className="rounded-xl border border-white/10 bg-white/5 p-3 text-[12px] text-white/50" data-testid="radios-cargando">Cargando la configuración de radios…</div>;
  }

  const modificar = (f: (v: RadiosGuardado) => RadiosGuardado) => guardar(f(ref.current ?? g));
  const modificarConfig = (cambios: Partial<ConfigRadioStarSeed>) => modificar((v) => ({ ...v, config: { ...v.config, ...cambios } }));
  const alAjuste = (id: string, aj: AjusteAntenaUi | null) =>
    modificar((v) => {
      const ajustes = { ...v.ajustes };
      if (aj === null) delete ajustes[id]; else ajustes[id] = aj;
      return { ...v, ajustes };
    });
  const alAntena = (id: string, cambios: Partial<ConfigAntenaStarSeed>) =>
    modificar((v) => ({ ...v, config: { ...v.config, antenas: v.config.antenas.map((a) => (a.id === id ? { ...a, ...cambios } : a)) } }));
  const alPrioridad = (id: string, uso: UsoDato, p: PrioridadUso) =>
    modificar((v) => {
      const previa = { ...(v.prioridades[id] ?? {}) };
      if (p === "normal") delete previa[uso]; else previa[uso] = p;
      const prioridades = { ...v.prioridades };
      if (Object.keys(previa).length) prioridades[id] = previa; else delete prioridades[id];
      return { ...v, prioridades };
    });
  const alQuitar = (id: string) =>
    modificar((v) => {
      const sin = <T,>(m: Record<string, T>): Record<string, T> => Object.fromEntries(Object.entries(m).filter(([k]) => k !== id));
      return { ...v, config: { ...v.config, antenas: v.config.antenas.filter((a) => a.id !== id) }, ajustes: sin(v.ajustes), duenos: sin(v.duenos), prioridades: sin(v.prioridades) };
    });
  const aplicarPreset = (clave: string) =>
    modificar((v) => {
      const ajustes = { ...v.ajustes };
      for (const a of v.config.antenas) {
        if (a.clase !== "lora-subghz") continue;
        const { loraPersonalizado: _l, anchoKhz: _a, ...resto } = ajustes[a.id] ?? {};
        ajustes[a.id] = { ...resto, presetLora: clave };
      }
      return { ...v, ajustes, presetMeshtastic: clave };
    });
  const todoAutomatico = () => modificar((v) => ({ ...v, ajustes: {}, config: { ...v.config, automatico: true } }));

  const añadir = () => {
    const dueno: DuenoAntena = nuevo.dueno && routers.some((r) => r.id === nuevo.dueno)
      ? { tipo: "router", id: nuevo.dueno, etiqueta: routers.find((r) => r.id === nuevo.dueno)!.etiqueta }
      : DUENO_NEURONA;
    const id = nuevoId();
    const antena: ConfigAntenaStarSeed = {
      id, clase: nuevo.clase, etiqueta: nuevo.etiqueta.trim() || ETIQUETA_CLASE[nuevo.clase],
      capas: nuevo.clase === "hf" || nuevo.clase === "vhf" || nuevo.clase === "uhf" ? ["publica"] : ["publica", "privada"],
    };
    modificar((v) => ({ ...v, config: { ...v.config, antenas: [...v.config.antenas, antena] }, duenos: { ...v.duenos, [id]: dueno } }));
    setNuevo((n) => ({ ...n, etiqueta: "" }));
  };

  const duenoDe = (id: string): DuenoAntena => g.duenos[id] ?? DUENO_NEURONA;
  const visibles = g.config.antenas.filter((a) => {
    if (filtro === TODOS) return true;
    const d = duenoDe(a.id);
    return filtro === "" ? d.tipo === "neurona" : d.id === filtro;
  });
  const bandaInicial = g.config.antenas.some((a) => a.clase === "lora-subghz") ? "lora" : g.config.antenas.some((a) => a.clase === "wifi-5g") ? "wifi-5g" : "wifi-2g4";
  const hayHam = g.config.antenas.some((a) => a.clase === "hf" || a.clase === "vhf" || a.clase === "uhf");
  const eleccionDe = (id: string) => resultado.elecciones.find((e) => e.antenaId === id);

  return (
    <div className="space-y-3" data-testid="radios-antenas-panel">
      <div className="rounded-xl border border-white/10 bg-white/5 p-3">
        <div className="text-[11px] uppercase tracking-widest text-white/45">Radios por antena</div>
        <p className="mt-1 text-[12px] text-white/55">
          Todo viene en automático: un detector mira el espectro que este aparato mide de verdad y elige canal, modulación, ancho y potencia de cada antena,
          diciendo por qué. Puedes cambiar cualquier menú a mano, tantas veces como quieras, y volver a automático. Las velocidades son teóricas del canal;
          lo que no se mide no se presenta como medido.
        </p>

        <div className="mt-3 flex flex-wrap items-center gap-3">
          <button
            role="switch" aria-checked={g.detectorActivo} aria-label="Detector multiespectro automático" data-testid="interruptor-detector"
            onClick={() => modificar((v) => ({ ...v, detectorActivo: !v.detectorActivo }))}
            className={`flex cursor-pointer items-center gap-2 rounded-full border px-3 py-1.5 text-sm ${g.detectorActivo ? "border-emerald-400/50 bg-emerald-500/15 text-emerald-100" : "border-white/15 bg-white/5 text-white/70"}`}
          >
            <span className={`inline-block h-3 w-3 rounded-full ${g.detectorActivo ? "bg-emerald-400" : "bg-white/30"}`} />
            Detector multiespectro automático: {g.detectorActivo ? "encendido" : "apagado"}
          </button>
          <label className="flex cursor-pointer items-center gap-2 text-sm text-white/80">
            <input type="checkbox" aria-label="Modo automático de la neurona" checked={g.config.automatico} onChange={(e) => modificarConfig({ automatico: e.target.checked })} />
            Automático en toda la neurona
          </label>
          <button onClick={todoAutomatico} data-testid="todo-automatico" className="cursor-pointer rounded-lg border border-amber-400/40 bg-amber-500/10 px-3 py-1.5 text-sm text-amber-100 hover:bg-amber-500/20">
            Volver todo a automático
          </button>
        </div>
        {!g.detectorActivo && <p className="mt-2 text-[12px] text-amber-200/90" data-testid="aviso-detector-apagado">Con el detector apagado no se mira el espectro: salen valores conservadores o lo que fijaste a mano.</p>}

        <div className="mt-3 flex flex-wrap gap-2">
          <label className="block min-w-[150px] flex-1 text-[12px] text-white/60">País de la neurona
            <select aria-label="País de la neurona" className={selectCls} value={paisSeleccionado} onChange={(e) => {
              const nuevoPais = e.target.value as string;
              setPaisSeleccionado(nuevoPais);
              const reg = regionesPorPais(nuevoPais || undefined);
              modificar((v) => {
                const radio = { ...v, config: { ...v.config, country: nuevoPais || undefined, regionLora: reg.regionLora, regionWifi: reg.regionWifi } };
                setNetworkConfig(neuronId, { radios: radio.config });
                return radio;
              });
            }}>
              <option value="MX">México (MX)</option>
              <option value="US">Estados Unidos (US)</option>
              <option value="CA">Canadá (CA)</option>
              <option value="JP">Japón (JP)</option>
              <option value="ES">España (ES)</option>
              <option value="FR">Francia (FR)</option>
              <option value="DE">Alemania (DE)</option>
              <option value="IT">Italia (IT)</option>
              <option value="GB">Reino Unido (GB)</option>
              <option value="AU">Australia (AU)</option>
              <option value="BR">Brasil (BR)</option>
              <option value="AR">Argentina (AR)</option>
              <option value="CN">China (CN)</option>
              <option value="KR">Corea (KR)</option>
              <option value="EG">Egipto (EG)</option>
              <option value="ZA">Sudáfrica (ZA)</option>
              <option value="ES">UE (Europa)</option>
            </select>
          </label>
          <label className="block min-w-[150px] flex-1 text-[12px] text-white/60">Región LoRa de la neurona
            <select aria-label="Región LoRa" className={selectCls} value={g.config.regionLora} onChange={(e) => modificarConfig({ regionLora: e.target.value })}>
              {Object.keys(REGION_BANDS).filter((k) => k !== "UNSET" && k !== "LORA_24").map((k) => <option key={k} value={k}>{k.replace("_", " ")} · {REGION_BANDS[k].freqStartMhz}–{REGION_BANDS[k].freqEndMhz} MHz</option>)}
            </select>
          </label>
          <label className="block min-w-[150px] flex-1 text-[12px] text-white/60">Región Wi-Fi de la neurona
            <select aria-label="Región Wi-Fi" className={selectCls} value={g.config.regionWifi} onChange={(e) => modificarConfig({ regionWifi: e.target.value as "EU" | "US" | "JP" })}>
              <option value="EU">Europa (EU)</option><option value="US">Estados Unidos (US)</option><option value="JP">Japón (JP)</option>
            </select>
          </label>
          {hayHam && (
            <label className="block min-w-[150px] flex-1 text-[12px] text-white/60">Indicativo de radioaficionado
              <input aria-label="Indicativo" className={inputCls} value={g.config.indicativo ?? ""} onChange={(e) => modificarConfig({ indicativo: e.target.value.toUpperCase() || null })} />
            </label>
          )}
        </div>
        {avisoGuardado && <p role="alert" className="mt-2 text-[12px] text-amber-200">{avisoGuardado}</p>}
        {notas.length > 0 && <ul className="ml-4 mt-2 list-disc text-[12px] text-white/50" data-testid="notas-migracion">{notas.map((n, i) => <li key={i}>{n}</li>)}</ul>}
      </div>

      <div className="rounded-xl border border-white/10 bg-white/5 p-3" data-testid="fuentes-espectro">
        <div className="text-[11px] uppercase tracking-widest text-white/45">Qué mira el detector</div>
        <ul className="mt-1 space-y-0.5 text-[12px] text-white/65">
          {lecturas.fuentes.map((f) => <li key={f.id}><span className="text-white/85">{f.etiqueta}:</span> {f.estado === "con-lecturas" ? `${f.lecturas} lectura(s)` : f.estado === "sin-lecturas" ? "sin lecturas" : "no disponible"} · {f.motivo}</li>)}
          {lecturas.fuentes.length === 0 && <li>Sin fuentes de espectro en este aparato.</li>}
        </ul>
        <p className="mt-2 text-[12px] text-white/55" data-testid="resumen-detector">
          {sim ? "Decidiendo con la SIMULACIÓN que activaste (datos de ejemplo)." : `Lecturas útiles ahora: ${resultado.lecturasUtiles}.`}
          {resultado.lecturasDescartadas.length > 0 && ` Descartadas: ${resultado.lecturasDescartadas.map((d) => `${d.cantidad} (${d.motivo})`).join("; ")}.`}
        </p>
        {resultado.avisos.length > 0 && <ul className="ml-4 mt-1 list-disc text-[12px] text-amber-200/90">{resultado.avisos.map((m, i) => <li key={i}>{m}</li>)}</ul>}
      </div>

      <Espectrograma lecturas={lecturas} regionLora={g.config.regionLora} bandaInicial={bandaInicial} onSimulacion={cambiarSim} />

      <div className="rounded-xl border border-white/10 bg-white/5 p-3">
        <div className="text-[11px] uppercase tracking-widest text-white/45">Mis antenas</div>
        <div className="mt-2 flex flex-wrap items-end gap-2">
          <label className="block min-w-[150px] flex-1 text-[12px] text-white/60">Tipo de antena
            <select aria-label="Tipo de antena nueva" className={selectCls} value={nuevo.clase} onChange={(e) => setNuevo({ ...nuevo, clase: e.target.value as ClaseAntena })}>
              {CLASES_ANTENA.map((c) => <option key={c} value={c}>{ETIQUETA_CLASE[c]}</option>)}
            </select>
          </label>
          <label className="block min-w-[150px] flex-1 text-[12px] text-white/60">Nombre
            <input aria-label="Nombre de la antena nueva" className={inputCls} value={nuevo.etiqueta} placeholder={ETIQUETA_CLASE[nuevo.clase]} onChange={(e) => setNuevo({ ...nuevo, etiqueta: e.target.value })} />
          </label>
          <label className="block min-w-[150px] flex-1 text-[12px] text-white/60">De quién es
            <select aria-label="Dueño de la antena nueva" className={selectCls} value={nuevo.dueno} onChange={(e) => setNuevo({ ...nuevo, dueno: e.target.value })}>
              <option value="">Esta neurona</option>
              {routers.map((r) => <option key={r.id} value={r.id}>Router: {r.etiqueta}</option>)}
            </select>
          </label>
          <button onClick={añadir} data-testid="añadir-antena" className="cursor-pointer rounded-lg border border-white/15 bg-white/10 px-3 py-1.5 text-sm text-white hover:bg-white/15">Añadir antena</button>
        </div>
        {routers.length > 0 && (
          <label className="mt-2 block text-[12px] text-white/60">Mostrar
            <select aria-label="Filtrar antenas por dueño" className={selectCls} value={filtro} onChange={(e) => setFiltro(e.target.value)}>
              <option value={TODOS}>Todas</option><option value="">Solo las de esta neurona</option>
              {routers.map((r) => <option key={r.id} value={r.id}>Solo las del router {r.etiqueta}</option>)}
            </select>
          </label>
        )}
      </div>

      {g.config.antenas.length === 0 && (
        <p className="rounded-xl border border-dashed border-white/15 p-3 text-[12px] text-white/55" data-testid="sin-antenas">
          Aún no hay antenas. Las del inventario de arriba aparecen solas; también puedes añadir una a mano.
        </p>
      )}
      {visibles.map((a) => (
        <AntenaTarjeta
          key={a.id} antena={config.antenas.find((x) => x.id === a.id) ?? a} eleccion={eleccionDe(a.id)} ajuste={g.ajustes[a.id]} prioridades={g.prioridades[a.id]}
          dueno={duenoDe(a.id)} regionLoraNeurona={g.config.regionLora} regionWifiNeurona={g.config.regionWifi}
          onAjuste={alAjuste} onAntena={alAntena} onPrioridad={alPrioridad} onQuitar={a.id.startsWith("inv:") ? undefined : alQuitar}
        />
      ))}

      {g.config.antenas.length > 0 && (
        <div className="rounded-xl border border-white/10 bg-white/5 p-3" data-testid="reparto-por-uso">
          <div className="text-[11px] uppercase tracking-widest text-white/45">Qué antena lleva cada tipo de dato</div>
          <ul className="mt-2 space-y-1 text-[12px] text-white/70">
            {USOS_DATO.map((u) => {
              const orden = ordenarRepartoPorPrioridad(u, resultado.repartoPorUso[u], g.prioridades);
              return (
                <li key={u}>
                  <span className="text-white/90">{ETIQUETA_USO[u]}:</span>{" "}
                  {orden.length === 0 ? "ninguna antena sirve" : orden.map((r) => `${g.config.antenas.find((a) => a.id === r.antenaId)?.etiqueta ?? r.antenaId} (${fKbps(r.kbps)})`).join(" › ")}
                </li>
              );
            })}
          </ul>
        </div>
      )}

      <PresetsRadios
        config={config} resultado={resultado} presetElegido={g.presetMeshtastic ?? "LONG_FAST"}
        onPreset={(c) => modificar((v) => ({ ...v, presetMeshtastic: c }))} onAplicar={aplicarPreset} onConfig={modificarConfig}
      />
      <Fraccionado config={config} resultado={resultado} />
    </div>
  );
}
