"use client";

/**
 * Tarjeta de una antena (RADUI1216): menús de canal, modulación, ancho, potencia, región y uso por tipo de dato.
 * «Automático» es el valor de fábrica: cada menú empieza con «Automático (lo que eligió el detector)» y debajo, la razón.
 * Cada cambio a mano se puede deshacer con «Volver a automático». Nada de lo que se muestra es inventado:
 * lo que no se mide se rotula «nominal» o «sin lecturas».
 */

import { REGION_BANDS } from "@/ai/astraura/mesh/antennas";
import {
  ANCHOS_LORA_KHZ, ANCHOS_WIFI_MHZ, CR_LORA, ESTANDARES_POR_BANDA, ETIQUETA_CLASE, ETIQUETA_USO, MCS_MAXIMO_WIFI, PHY_BLE, PRESETS_MESHTASTIC,
  PRIORIDADES_USO, ROLES_NODO_MESHTASTIC, MODOS_INTERFAZ_RNS, SALTOS_MESHTASTIC, SF_LORA, canalesValidos, perfilAntena, tieneAjustes,
  type AjusteAntenaUi, type CapaMalla, type ConfigAntenaStarSeed, type DuenoAntena, type EleccionAntena, type PilaRadio, type PrioridadUso, type UsoDato,
} from "@/lib/network/radios";
import { ETIQUETA_APTITUD, etiquetaCanal, fAncho, fDbm, fKbps, fMhz } from "./formato";

const ETIQUETA_ESTADO: Record<EleccionAntena["estado"], string> = {
  elegida: "Automático con lecturas", conservadora: "Automático conservador (sin lecturas)", manual: "Manual",
  "no-controlable": "Solo lectura", "no-apta": "No apta",
};
const ETIQUETA_PRIORIDAD: Record<PrioridadUso, string> = { alta: "Alta", normal: "Normal", no: "No usar" };
const ETIQUETA_PILA: Record<PilaRadio, string> = { starseed: "StarSeed (propia)", meshtastic: "Meshtastic", reticulum: "Reticulum (RNode)" };
const BANDA_WIFI = { "wifi-2g4": "2g4", "wifi-5g": "5g", "wifi-6g": "6g" } as const;

const selectCls = "mt-1 w-full cursor-pointer rounded-md border border-white/10 bg-black/40 px-2 py-1.5 text-sm text-white";
const inputCls = "mt-1 w-full rounded-md border border-white/10 bg-black/40 px-2 py-1.5 text-sm text-white";

function Campo({ etiqueta, children }: { etiqueta: string; children: React.ReactNode }) {
  return <label className="block min-w-[150px] flex-1 text-[12px] text-white/60">{etiqueta}{children}</label>;
}

/** Pasos de potencia de 2 dBm hasta el tope legal (paso de 2 dB de LoRaWAN ADR, usado también por el detector). */
function potencias(tope: number | null): number[] {
  const t = tope !== null && Number.isFinite(tope) ? Math.floor(tope) : 20;
  const out: number[] = [];
  for (let p = 2; p <= t; p += 2) out.push(p);
  if (t >= 0 && !out.includes(t)) out.push(t);
  return out;
}

interface Props {
  antena: ConfigAntenaStarSeed;
  eleccion: EleccionAntena | undefined;
  ajuste: AjusteAntenaUi | undefined;
  prioridades: Partial<Record<UsoDato, PrioridadUso>> | undefined;
  dueno: DuenoAntena | undefined;
  regionLoraNeurona: string;
  regionWifiNeurona: "EU" | "US" | "JP";
  onAjuste: (id: string, ajuste: AjusteAntenaUi | null) => void;
  onAntena: (id: string, cambios: Partial<ConfigAntenaStarSeed>) => void;
  onPrioridad: (id: string, uso: UsoDato, p: PrioridadUso) => void;
  onQuitar?: (id: string) => void;
}

export function AntenaTarjeta({ antena: a, eleccion: e, ajuste, prioridades, dueno, regionLoraNeurona, regionWifiNeurona, onAjuste, onAntena, onPrioridad, onQuitar }: Props) {
  const wifi = a.clase.startsWith("wifi");
  const lora = a.clase === "lora-subghz" || a.clase === "lora-2g4";
  const ham = a.clase === "hf" || a.clase === "vhf" || a.clase === "uhf";
  const ble = a.clase === "ble";
  const regionLora = a.clase === "lora-2g4" ? "LORA_24" : (a.region ?? regionLoraNeurona);
  const regionWifi = a.region ?? regionWifiNeurona;
  const region = wifi ? regionWifi : regionLora;
  const j: AjusteAntenaUi = ajuste ?? {};
  const manual = tieneAjustes(ajuste);
  const perfil = perfilAntena(a.clase, ham || ble ? "global" : region);
  const editable = (wifi || lora || ham || ble) && perfil.controlable;
  const nombre = a.etiqueta;

  const poner = (campo: keyof AjusteAntenaUi, valor: AjusteAntenaUi[keyof AjusteAntenaUi] | undefined) => {
    const sig: Record<string, unknown> = { ...j };
    if (valor === undefined) delete sig[campo]; else sig[campo] = valor;
    onAjuste(a.id, Object.keys(sig).length ? (sig as AjusteAntenaUi) : null);
  };
  const num = (v: string): number | undefined => (v === "" ? undefined : Number(v));

  const anchoActualKhz = j.anchoKhz ?? e?.anchoKhz ?? (wifi ? 20000 : undefined);
  const canales = wifi || lora ? canalesValidos(a.clase, region, anchoActualKhz) : [];
  const pot = potencias(perfil.potenciaMaxDbm);
  const capas: CapaMalla[] = a.capas ?? (ham ? ["publica"] : ["publica", "privada"]);
  const autoTxt = (t: string | null | undefined) => (t ? `Automático (${t})` : "Automático");

  const cambiaCapa = (capa: CapaMalla, on: boolean) => {
    const sig = on ? [...new Set([...capas, capa])] : capas.filter((c) => c !== capa);
    onAntena(a.id, { capas: sig });
  };

  const bandaWifi = wifi ? BANDA_WIFI[a.clase as keyof typeof BANDA_WIFI] : null;

  return (
    <section className="rounded-xl border border-white/10 bg-white/5 p-3" data-testid={`antena-${a.id}`} aria-label={`Antena ${nombre}`}>
      <header className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h4 className="break-words text-sm font-semibold text-white">{nombre}</h4>
          <p className="text-[12px] text-white/55">{ETIQUETA_CLASE[a.clase]} · {dueno?.etiqueta ?? "Esta neurona"}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {e && <span data-testid={`estado-${a.id}`} className={`rounded-full border px-2 py-0.5 text-[11px] ${manual || e.estado === "manual" ? "border-amber-400/50 text-amber-200" : e.estado === "no-apta" ? "border-rose-400/40 text-rose-200" : "border-emerald-400/40 text-emerald-200"}`}>{manual && (e.estado === "elegida" || e.estado === "conservadora") ? "Manual" : ETIQUETA_ESTADO[e.estado]}</span>}
          {e?.simulada && <span className="rounded-full border border-rose-400/50 px-2 py-0.5 text-[11px] text-rose-200">decidido con datos simulados</span>}
          {onQuitar && <button onClick={() => onQuitar(a.id)} className="cursor-pointer rounded-md border border-white/15 px-2 py-1 text-[12px] text-white/70 hover:bg-white/10">Quitar</button>}
        </div>
      </header>

      {e && e.estado !== "no-controlable" && (
        <dl className="mt-2 grid grid-cols-1 gap-x-4 gap-y-1 text-[12px] text-white/70 sm:grid-cols-2" data-testid={`datos-${a.id}`}>
          <div><dt className="inline text-white/45">Canal: </dt><dd className="inline">{etiquetaCanal(a.clase, e.canal)}</dd></div>
          <div><dt className="inline text-white/45">Modulación: </dt><dd className="inline break-words">{e.modulacionDetalle ?? "—"}</dd></div>
          <div><dt className="inline text-white/45">Ancho: </dt><dd className="inline">{fAncho(e.anchoKhz)}</dd></div>
          <div><dt className="inline text-white/45">Potencia: </dt><dd className="inline">{fDbm(e.potenciaDbm)}</dd></div>
          <div><dt className="inline text-white/45">Velocidad nominal: </dt><dd className="inline">{fKbps(e.kbpsNominal)} (teórica, no medida)</dd></div>
          {e.kbpsUtiles !== null && e.kbpsUtiles !== e.kbpsNominal && <div><dt className="inline text-white/45">Útil con el ciclo de trabajo legal: </dt><dd className="inline">{fKbps(e.kbpsUtiles)}</dd></div>}
        </dl>
      )}

      {e && (e.motivos.length > 0 || e.avisos.length > 0) && (
        <div className="mt-2 rounded-lg bg-black/30 p-2 text-[12px]" data-testid={`motivos-${a.id}`}>
          {e.motivos.length > 0 && <><p className="font-medium text-white/70">Por qué esta elección:</p><ul className="ml-4 list-disc break-words text-white/60">{e.motivos.map((m, i) => <li key={i}>{m}</li>)}</ul></>}
          {e.avisos.length > 0 && <ul className="ml-4 mt-1 list-disc break-words text-amber-200/90">{e.avisos.map((m, i) => <li key={i}>{m}</li>)}</ul>}
        </div>
      )}

      {!editable && (
        <p className="mt-2 rounded-lg bg-black/30 p-2 text-[12px] text-white/60" data-testid={`solo-lectura-${a.id}`}>
          Esta antena es de solo lectura: StarSeed no puede fijar sus parámetros de radio. {perfil.avisos[0] ?? ""}
        </p>
      )}

      {editable && (
        <div className="mt-3 space-y-2">
          <div className="flex flex-wrap gap-2">
            {(wifi || lora) && (
              <Campo etiqueta={wifi ? "Canal" : "Ranura (canal)"}>
                <select aria-label={`Canal de ${nombre}`} className={selectCls} value={j.canalNumero ?? ""} onChange={(ev) => poner("canalNumero", num(ev.target.value))}>
                  <option value="">{autoTxt(e?.canal ? etiquetaCanal(a.clase, e.canal) : null)}</option>
                  {canales.map((c) => {
                    // Un canal DFS solo se puede fijar si la antena declara que detecta radar; si no, el detector lo ignoraría
                    // y la tarjeta diría «Manual» sin haber cambiado nada.
                    const sinRadar = !!c.dfs && a.capacidades?.dfs !== true;
                    return (
                      <option key={c.id} value={c.numero ?? ""} disabled={sinRadar}>
                        {etiquetaCanal(a.clase, c)}{c.dfs ? (sinRadar ? " · exige detector de radar (esta antena no lo declara)" : " · exige detector de radar") : ""}
                      </option>
                    );
                  })}
                </select>
              </Campo>
            )}
            {ham && (
              <Campo etiqueta="Banda">
                <select aria-label={`Banda de ${nombre}`} className={selectCls} value={j.canalId ?? ""} onChange={(ev) => poner("canalId", ev.target.value || undefined)}>
                  <option value="">{autoTxt(e?.canal ? etiquetaCanal(a.clase, e.canal) : null)}</option>
                  {perfil.canales.map((c) => <option key={c.id} value={c.id}>{c.id} · {fMhz(c.frecuenciaKhz)}</option>)}
                </select>
              </Campo>
            )}
            {ble && (
              <Campo etiqueta="Capa física (PHY)">
                <select aria-label={`PHY de ${nombre}`} className={selectCls} value={j.phyBle ?? ""} onChange={(ev) => poner("phyBle", ev.target.value || undefined)}>
                  <option value="">{autoTxt(e?.modulacionDetalle)}</option>
                  {PHY_BLE.map((m) => <option key={m.id} value={m.id}>{m.etiqueta}</option>)}
                </select>
              </Campo>
            )}
            {wifi && bandaWifi && (
              <>
                <Campo etiqueta="Ancho de banda">
                  <select aria-label={`Ancho de ${nombre}`} className={selectCls} value={j.anchoKhz ?? ""} onChange={(ev) => poner("anchoKhz", num(ev.target.value))}>
                    <option value="">{autoTxt(e?.anchoKhz ? fAncho(e.anchoKhz) : null)}</option>
                    {ANCHOS_WIFI_MHZ[bandaWifi].map((w) => <option key={w} value={w * 1000}>{w} MHz</option>)}
                  </select>
                </Campo>
                <Campo etiqueta="Estándar Wi-Fi (modulación)">
                  <select aria-label={`Estándar de ${nombre}`} className={selectCls} value={j.estandarWifi ?? ""} onChange={(ev) => poner("estandarWifi", (ev.target.value || undefined) as AjusteAntenaUi["estandarWifi"])}>
                    <option value="">{autoTxt(e?.wifi ? e.wifi.estandar.toUpperCase() : null)}</option>
                    {ESTANDARES_POR_BANDA[bandaWifi].map((s) => <option key={s} value={s}>{s.toUpperCase()} · hasta MCS {MCS_MAXIMO_WIFI[s]}</option>)}
                  </select>
                </Campo>
                <Campo etiqueta="Flujos espaciales (MIMO)">
                  <select aria-label={`Flujos de ${nombre}`} className={selectCls} value={j.flujos ?? ""} onChange={(ev) => poner("flujos", num(ev.target.value))}>
                    <option value="">{autoTxt(e?.wifi ? String(e.wifi.flujos) : null)}</option>
                    {[1, 2, 3, 4].map((n) => <option key={n} value={n}>{n}</option>)}
                  </select>
                </Campo>
              </>
            )}
            {lora && (
              <>
                <Campo etiqueta="Modulación LoRa (preset)">
                  <select aria-label={`Preset de ${nombre}`} className={selectCls} value={j.loraPersonalizado ? "__personalizado" : (j.presetLora ?? "")}
                    onChange={(ev) => {
                      const v = ev.target.value;
                      if (v === "") { const s = { ...j }; delete s.presetLora; delete s.loraPersonalizado; delete s.anchoKhz; onAjuste(a.id, Object.keys(s).length ? s : null); }
                      else if (v === "__personalizado") onAjuste(a.id, { ...j, presetLora: undefined, loraPersonalizado: { sf: e?.lora?.sf ?? 11, cr: e?.lora?.cr ?? 5 }, anchoKhz: j.anchoKhz ?? e?.lora?.bwKhz ?? 125 });
                      else { const s = { ...j, presetLora: v }; delete s.loraPersonalizado; delete s.anchoKhz; onAjuste(a.id, s); }
                    }}>
                    <option value="">{autoTxt(e?.lora?.preset ?? (e?.modulacionDetalle ?? null))}</option>
                    {PRESETS_MESHTASTIC.map((p) => <option key={p.clave} value={p.clave}>{p.clave} · SF{p.sf} · {p.bwKhz} kHz · CR 4/{p.cr}</option>)}
                    <option value="__personalizado">Personalizado (SF, ancho y CR a tu medida)</option>
                  </select>
                </Campo>
                {j.loraPersonalizado && (
                  <>
                    <Campo etiqueta="Factor de ensanchamiento (SF)">
                      <select aria-label={`SF de ${nombre}`} className={selectCls} value={j.loraPersonalizado.sf} onChange={(ev) => poner("loraPersonalizado", { ...j.loraPersonalizado!, sf: Number(ev.target.value) })}>
                        {SF_LORA.map((n) => <option key={n} value={n}>SF{n}</option>)}
                      </select>
                    </Campo>
                    <Campo etiqueta="Ancho de banda LoRa">
                      <select aria-label={`Ancho LoRa de ${nombre}`} className={selectCls} value={j.anchoKhz ?? 125} onChange={(ev) => poner("anchoKhz", Number(ev.target.value))}>
                        {(a.clase === "lora-2g4" ? [203.125, 406.25, 812.5, 1625] : [...ANCHOS_LORA_KHZ]).map((w) => <option key={w} value={w}>{String(w).replace(".", ",")} kHz</option>)}
                      </select>
                    </Campo>
                    <Campo etiqueta="Tasa de codificación (CR)">
                      <select aria-label={`CR de ${nombre}`} className={selectCls} value={j.loraPersonalizado.cr} onChange={(ev) => poner("loraPersonalizado", { ...j.loraPersonalizado!, cr: Number(ev.target.value) })}>
                        {CR_LORA.map((n) => <option key={n} value={n}>4/{n}</option>)}
                      </select>
                    </Campo>
                  </>
                )}
              </>
            )}
            {ham && (
              <Campo etiqueta="Modo">
                <select aria-label={`Modo de ${nombre}`} className={selectCls} value={j.modulacionId ?? ""} onChange={(ev) => poner("modulacionId", ev.target.value || undefined)}>
                  <option value="">{autoTxt(e?.modulacionDetalle)}</option>
                  {perfil.modulaciones.map((m) => <option key={m.id} value={m.id}>{m.etiqueta}</option>)}
                </select>
              </Campo>
            )}
            {(wifi || lora || ham || ble) && (
              <Campo etiqueta="Potencia de transmisión">
                <select aria-label={`Potencia de ${nombre}`} className={selectCls} value={j.potenciaDbm ?? ""} onChange={(ev) => poner("potenciaDbm", num(ev.target.value))}>
                  <option value="">{autoTxt(e?.potenciaDbm !== null && e?.potenciaDbm !== undefined ? fDbm(e.potenciaDbm) : null)}</option>
                  {pot.map((p) => <option key={p} value={p}>{p} dBm</option>)}
                </select>
              </Campo>
            )}
            {/* El LoRa de 2,4 GHz tiene una sola región (LORA_24) en todo el sistema: no hay nada que elegir. */}
            {(wifi || a.clase === "lora-subghz") && (
              <Campo etiqueta="Región normativa">
                <select aria-label={`Región de ${nombre}`} className={selectCls} value={a.region ?? ""} onChange={(ev) => onAntena(a.id, { region: ev.target.value || undefined })}>
                  <option value="">{autoTxt(wifi ? regionWifiNeurona : regionLoraNeurona)} (la de la neurona)</option>
                  {(wifi ? ["EU", "US", "JP"] : Object.keys(REGION_BANDS).filter((k) => k !== "UNSET" && k !== "LORA_24")).map((r) => <option key={r} value={r}>{r.replace("_", " ")}</option>)}
                </select>
              </Campo>
            )}
          </div>

          {lora && (
            <div className="flex flex-wrap gap-2">
              <Campo etiqueta="Pila que maneja este radio">
                <select aria-label={`Pila de ${nombre}`} className={selectCls} value={a.pila ?? "starseed"} onChange={(ev) => onAntena(a.id, { pila: ev.target.value as PilaRadio })}>
                  {(Object.keys(ETIQUETA_PILA) as PilaRadio[]).map((p) => <option key={p} value={p}>{ETIQUETA_PILA[p]}</option>)}
                </select>
              </Campo>
              {a.pila === "meshtastic" && (
                <>
                  <Campo etiqueta="Rol del nodo (Meshtastic)">
                    <select aria-label={`Rol de ${nombre}`} className={selectCls} value={a.meshtastic?.rol ?? "CLIENT"} onChange={(ev) => onAntena(a.id, { meshtastic: { ...a.meshtastic, rol: ev.target.value as NonNullable<ConfigAntenaStarSeed["meshtastic"]>["rol"] } })}>
                      {ROLES_NODO_MESHTASTIC.map((r) => <option key={r} value={r}>{r}</option>)}
                    </select>
                  </Campo>
                  <Campo etiqueta="Saltos máximos">
                    <select aria-label={`Saltos de ${nombre}`} className={selectCls} value={a.meshtastic?.saltos ?? SALTOS_MESHTASTIC.defecto} onChange={(ev) => onAntena(a.id, { meshtastic: { ...a.meshtastic, saltos: Number(ev.target.value) } })}>
                      {Array.from({ length: SALTOS_MESHTASTIC.max - SALTOS_MESHTASTIC.min + 1 }, (_, i) => i + SALTOS_MESHTASTIC.min).map((n) => <option key={n} value={n}>{n}</option>)}
                    </select>
                  </Campo>
                </>
              )}
              {a.pila === "reticulum" && (
                <>
                  <Campo etiqueta="Puerto del RNode (ej. /dev/ttyUSB0)">
                    <input aria-label={`Puerto de ${nombre}`} className={inputCls} value={a.reticulum?.puerto ?? ""} onChange={(ev) => onAntena(a.id, { reticulum: { ...a.reticulum, puerto: ev.target.value || undefined } })} />
                  </Campo>
                  <Campo etiqueta="Modo de la interfaz (Reticulum)">
                    <select aria-label={`Modo Reticulum de ${nombre}`} className={selectCls} value={a.reticulum?.modo ?? "full"} onChange={(ev) => onAntena(a.id, { reticulum: { ...a.reticulum, modo: ev.target.value as NonNullable<ConfigAntenaStarSeed["reticulum"]>["modo"] } })}>
                      {MODOS_INTERFAZ_RNS.map((m) => <option key={m} value={m}>{m}</option>)}
                    </select>
                  </Campo>
                  {capas.includes("privada") && (
                    <Campo etiqueta="Nombre de la red privada (IFAC)">
                      <input aria-label={`Red privada de ${nombre}`} className={inputCls} value={a.reticulum?.redNombre ?? ""} onChange={(ev) => onAntena(a.id, { reticulum: { ...a.reticulum, redNombre: ev.target.value || undefined } })} />
                    </Campo>
                  )}
                </>
              )}
            </div>
          )}

          <fieldset className="rounded-lg border border-white/10 p-2">
            <legend className="px-1 text-[12px] text-white/60">Capas por las que trabaja</legend>
            <div className="flex flex-wrap gap-4 text-sm text-white/80">
              <label className="flex cursor-pointer items-center gap-2"><input type="checkbox" aria-label={`Capa pública de ${nombre}`} checked={capas.includes("publica")} onChange={(ev) => cambiaCapa("publica", ev.target.checked)} />Pública (abierta a la red)</label>
              <label className={`flex items-center gap-2 ${ham ? "opacity-50" : "cursor-pointer"}`}><input type="checkbox" aria-label={`Capa privada de ${nombre}`} disabled={ham} checked={capas.includes("privada")} onChange={(ev) => cambiaCapa("privada", ev.target.checked)} />Privada (cifrada){ham ? " · no permitida en radioaficionado" : ""}</label>
            </div>
          </fieldset>

          {manual && (
            <button onClick={() => onAjuste(a.id, null)} className="cursor-pointer rounded-lg border border-amber-400/40 bg-amber-500/10 px-3 py-1.5 text-sm text-amber-100 hover:bg-amber-500/20" data-testid={`auto-${a.id}`}>
              Volver a automático
            </button>
          )}
        </div>
      )}

      {e && e.usos.length > 0 && (
        <div className="mt-3" data-testid={`usos-${a.id}`}>
          <p className="text-[12px] font-medium text-white/70">Uso por tipo de dato</p>
          <ul className="mt-1 space-y-2">
            {e.usos.map((u) => {
              const p = prioridades?.[u.uso] ?? "normal";
              return (
                <li key={u.uso} className="rounded-lg bg-black/30 p-2 text-[12px]">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-medium text-white/85">{ETIQUETA_USO[u.uso]}</span>
                    <span className={u.aptitud === "no-apta" ? "text-rose-200" : u.aptitud === "limitada" ? "text-amber-200" : "text-emerald-200"}>{ETIQUETA_APTITUD[u.aptitud]}</span>
                  </div>
                  <p className="break-words text-white/55">{u.motivo}</p>
                  <label className="mt-1 flex flex-wrap items-center gap-2 text-white/60">
                    Prioridad
                    <select aria-label={`Prioridad de ${ETIQUETA_USO[u.uso]} en ${nombre}`} className="cursor-pointer rounded-md border border-white/10 bg-black/40 px-2 py-1 text-sm text-white" value={p} onChange={(ev) => onPrioridad(a.id, u.uso, ev.target.value as PrioridadUso)}>
                      {PRIORIDADES_USO.map((x) => <option key={x} value={x}>{ETIQUETA_PRIORIDAD[x]}</option>)}
                    </select>
                  </label>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </section>
  );
}
