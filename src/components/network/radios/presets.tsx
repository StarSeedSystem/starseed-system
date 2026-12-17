"use client";

/**
 * Presets de Meshtastic y de Reticulum (RADUI1216): elegir uno, ver sus parámetros reales, aplicarlo a las antenas
 * LoRa y copiar la configuración generada. Las claves y frases de red NUNCA se escriben aquí: salen como marcador.
 */

import { useMemo, useState } from "react";
import {
  PRESETS_MESHTASTIC, bitratePreset, canalesPorCapas, exportarMeshtastic, exportarTodo, presetMeshtastic, sensibilidadPreset,
  type ConfigRadioStarSeed, type ResultadoDetector,
} from "@/lib/network/radios";
import { fKbps, fDbm, fMhz } from "./formato";

type Pestana = "meshtastic" | "reticulum";

interface Props {
  config: ConfigRadioStarSeed;
  resultado: ResultadoDetector;
  presetElegido: string;
  onPreset: (clave: string) => void;
  /** Fija ese preset en todas las antenas LoRa sub-GHz (como ajuste manual, reversible). */
  onAplicar: (clave: string) => void;
  onConfig: (cambios: Partial<ConfigRadioStarSeed>) => void;
}

async function copiar(texto: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(texto);
    return true;
  } catch {
    return false;
  }
}

function Exportacion({ titulo, texto, id }: { titulo: string; texto: string; id: string }) {
  const [estado, setEstado] = useState<"" | "ok" | "no">("");
  return (
    <div className="mt-2 rounded-lg bg-black/30 p-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[12px] font-medium text-white/70">{titulo}</p>
        <button
          data-testid={`copiar-${id}`}
          onClick={async () => setEstado((await copiar(texto)) ? "ok" : "no")}
          className="cursor-pointer rounded-md border border-white/15 px-2 py-1 text-[12px] text-white/80 hover:bg-white/10"
        >
          Copiar configuración
        </button>
      </div>
      <pre data-testid={`exportacion-${id}`} className="mt-1 whitespace-pre-wrap break-all text-[12px] text-emerald-100/90">{texto}</pre>
      {estado === "ok" && <p role="status" className="text-[12px] text-emerald-200">Copiado.</p>}
      {estado === "no" && <p role="status" className="text-[12px] text-amber-200">Este navegador no dejó copiar: selecciona el texto y cópialo a mano.</p>}
    </div>
  );
}

export function PresetsRadios({ config, resultado, presetElegido, onPreset, onAplicar, onConfig }: Props) {
  const [pestana, setPestana] = useState<Pestana>("meshtastic");
  const preset = presetMeshtastic(presetElegido) ?? PRESETS_MESHTASTIC[5];
  const bitrate = bitratePreset(preset);
  const sens = sensibilidadPreset(preset);

  // Vista previa de ESTE preset en la región de la neurona (sin tocar las antenas)
  const vista = useMemo(
    () => exportarMeshtastic({
      region: config.regionLora, usarPreset: true, preset: preset.clave, canales: canalesPorCapas(["publica", "privada"], preset.nombreCanal),
    }),
    [config.regionLora, preset],
  );
  const todo = useMemo(() => exportarTodo(config, resultado), [config, resultado]);
  const meshtasticDeAntenas = Object.entries(todo.meshtastic);
  const hayLora = config.antenas.some((a) => a.clase === "lora-subghz");
  const tieneAutoRns = (config.interfacesReticulum ?? []).some((i) => i.tipo === "AutoInterface");

  const pestanaCls = (p: Pestana) =>
    `cursor-pointer rounded-lg border px-3 py-1.5 text-sm ${pestana === p ? "border-amber-400/50 bg-amber-500/15 text-amber-100" : "border-white/10 bg-white/5 text-white/70 hover:bg-white/10"}`;

  return (
    <div className="rounded-xl border border-white/10 bg-white/5 p-3" data-testid="presets-radios">
      <div className="text-[11px] uppercase tracking-widest text-white/45">Presets de Meshtastic y Reticulum</div>
      <p className="mt-1 text-[12px] text-white/55">
        Elige un preset, mira sus parámetros, aplícalo a tus antenas LoRa y copia la configuración que se genera. Cada antena LoRa puede ir con la pila
        de StarSeed, con Meshtastic o con Reticulum (menú «Pila» de su tarjeta); nunca con dos a la vez.
      </p>
      <div className="mt-2 flex flex-wrap gap-2" role="tablist" aria-label="Pila de presets">
        <button role="tab" aria-selected={pestana === "meshtastic"} onClick={() => setPestana("meshtastic")} className={pestanaCls("meshtastic")}>Meshtastic</button>
        <button role="tab" aria-selected={pestana === "reticulum"} onClick={() => setPestana("reticulum")} className={pestanaCls("reticulum")}>Reticulum</button>
      </div>

      {pestana === "meshtastic" && (
        <div className="mt-3" role="tabpanel">
          <label className="block text-[12px] text-white/60">
            Preset de módem
            <select aria-label="Preset de Meshtastic" className="mt-1 w-full cursor-pointer rounded-md border border-white/10 bg-black/40 px-2 py-1.5 text-sm text-white" value={preset.clave} onChange={(e) => onPreset(e.target.value)}>
              {PRESETS_MESHTASTIC.map((p) => <option key={p.clave} value={p.clave}>{p.clave} · SF{p.sf} · {p.bwKhz} kHz · CR 4/{p.cr}</option>)}
            </select>
          </label>
          <dl className="mt-2 grid grid-cols-1 gap-x-4 gap-y-1 text-[12px] text-white/70 sm:grid-cols-2" data-testid="parametros-preset">
            <div><dt className="inline text-white/45">Ancho de banda: </dt><dd className="inline">{preset.bwKhz} kHz</dd></div>
            <div><dt className="inline text-white/45">Factor de ensanchamiento: </dt><dd className="inline">SF{preset.sf}</dd></div>
            <div><dt className="inline text-white/45">Tasa de codificación: </dt><dd className="inline">4/{preset.cr}</dd></div>
            <div><dt className="inline text-white/45">Nombre del canal: </dt><dd className="inline">{preset.nombreCanal}</dd></div>
            <div><dt className="inline text-white/45">Velocidad nominal: </dt><dd className="inline">{fKbps(bitrate / 1000)} (teórica)</dd></div>
            <div><dt className="inline text-white/45">Sensibilidad teórica: </dt><dd className="inline">{fDbm(sens)}</dd></div>
            <div><dt className="inline text-white/45">Frecuencia en {config.regionLora.replace("_", " ")}: </dt><dd className="inline" data-testid="frecuencia-preset">{vista.frecuenciaKhz !== null ? fMhz(vista.frecuenciaKhz) : "no cabe en la región"}</dd></div>
          </dl>
          <div className="mt-2 flex flex-wrap gap-2">
            <button disabled={!hayLora} onClick={() => onAplicar(preset.clave)} className="cursor-pointer rounded-lg border border-amber-400/40 bg-amber-500/10 px-3 py-1.5 text-sm text-amber-100 hover:bg-amber-500/20 disabled:cursor-not-allowed disabled:opacity-40">
              Aplicar a mis antenas LoRa
            </button>
            {!hayLora && <p className="self-center text-[12px] text-white/50">No hay ninguna antena LoRa sub-GHz: añade una arriba.</p>}
          </div>
          {vista.errores.length > 0 && <ul className="ml-4 mt-2 list-disc text-[12px] text-rose-200">{vista.errores.map((m, i) => <li key={i}>{m}</li>)}</ul>}
          {vista.avisos.length > 0 && <ul className="ml-4 mt-1 list-disc text-[12px] text-amber-200/90">{vista.avisos.map((m, i) => <li key={i}>{m}</li>)}</ul>}
          <Exportacion id="meshtastic-preset" titulo="Comandos de este preset (vista previa; las claves se ponen aparte)" texto={vista.comandosCli.join("\n")} />
          {meshtasticDeAntenas.map(([id, x]) => (
            <Exportacion key={id} id={`meshtastic-${id}`} titulo={`Comandos de ${config.antenas.find((a) => a.id === id)?.etiqueta ?? id}`} texto={x.comandosCli.join("\n")} />
          ))}
          {meshtasticDeAntenas.length === 0 && <p className="mt-2 text-[12px] text-white/50">Ninguna antena va con Meshtastic todavía: cambia su «Pila» para exportar sus ajustes propios.</p>}
        </div>
      )}

      {pestana === "reticulum" && (
        <div className="mt-3" role="tabpanel">
          <div className="flex flex-wrap gap-4 text-sm text-white/80">
            <label className="flex cursor-pointer items-center gap-2">
              <input type="checkbox" aria-label="Actuar como nodo de tránsito de Reticulum" checked={config.habilitarTransporteReticulum ?? false} onChange={(e) => onConfig({ habilitarTransporteReticulum: e.target.checked })} />
              Reenviar tráfico de otros (nodo de tránsito)
            </label>
            <label className="flex cursor-pointer items-center gap-2">
              <input
                type="checkbox" aria-label="Descubrir vecinos por red local (AutoInterface)" checked={tieneAutoRns}
                onChange={(e) => onConfig({
                  interfacesReticulum: e.target.checked
                    ? [...(config.interfacesReticulum ?? []), { nombre: "Descubrimiento local", tipo: "AutoInterface" }]
                    : (config.interfacesReticulum ?? []).filter((i) => i.tipo !== "AutoInterface"),
                })}
              />
              Descubrir vecinos por la red local (AutoInterface)
            </label>
          </div>
          {todo.reticulum ? (
            <>
              {todo.reticulum.errores.length > 0 && <ul className="ml-4 mt-2 list-disc text-[12px] text-rose-200">{todo.reticulum.errores.map((m, i) => <li key={i}>{m}</li>)}</ul>}
              {todo.reticulum.avisos.length > 0 && <ul className="ml-4 mt-1 list-disc text-[12px] text-amber-200/90">{todo.reticulum.avisos.map((m, i) => <li key={i}>{m}</li>)}</ul>}
              <Exportacion id="reticulum" titulo="Archivo de configuración de Reticulum (la frase de red queda como marcador)" texto={todo.reticulum.texto} />
            </>
          ) : (
            <p className="mt-2 text-[12px] text-white/55" data-testid="sin-reticulum">
              Todavía no hay nada que exportar a Reticulum. Pon una antena LoRa en «Pila: Reticulum (RNode)» y su puerto, o activa el descubrimiento local.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
