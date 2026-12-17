"use client";

/**
 * Vista de fraccionado (RADUI1216): cómo se parte un flujo entre antenas y canales, y por qué capa viaja.
 * Usa el mismo planificador que la malla (`planificarFraccionado`) con un contenido de relleno y claves efímeras
 * que se tiran al terminar: no se envía nada. Las capacidades son las NOMINALES de la capa física (no medidas) y
 * así se rotulan.
 */

import { useEffect, useMemo, useState } from "react";
import {
  ETIQUETA_USO, USOS_DATO, firmadorEcdsa, paresDeElecciones, planificarFraccionado,
  type CapaMalla, type ConfigRadioStarSeed, type PlanFraccionado, type ResultadoDetector, type UsoDato,
} from "@/lib/network/radios";
import { crearClaveContenido } from "@/lib/malla/cifrado-archivo";
import { fKbps } from "./formato";

const TAMANOS: { bytes: number; etiqueta: string }[] = [
  { bytes: 8 * 1024, etiqueta: "8 KB (un mensaje con adjunto pequeño)" },
  { bytes: 64 * 1024, etiqueta: "64 KB (una foto reducida)" },
  { bytes: 512 * 1024, etiqueta: "512 KB (un documento)" },
  { bytes: 2 * 1024 * 1024, etiqueta: "2 MB (una foto o un audio)" },
];
const FEC = [0, 2, 4, 8];
const pct = (v: number | undefined) => (v === undefined ? "—" : `${(v * 100).toFixed(1).replace(".", ",")} %`);
const bytesTxt = (b: number | undefined) => (b === undefined ? "—" : b >= 1024 ? `${(b / 1024).toFixed(1).replace(".", ",")} KB` : `${b} B`);
const seg = (s: number | undefined) => (s === undefined || !Number.isFinite(s) ? "—" : s < 1 ? "menos de 1 s" : `${s.toFixed(1).replace(".", ",")} s`);

interface Props { config: ConfigRadioStarSeed; resultado: ResultadoDetector }

export function Fraccionado({ config, resultado }: Props) {
  const [capa, setCapa] = useState<CapaMalla>("publica");
  const [uso, setUso] = useState<UsoDato>("archivos");
  const [tam, setTam] = useState(TAMANOS[1].bytes);
  const [fecK, setFecK] = useState(4);
  const [plan, setPlan] = useState<PlanFraccionado | null>(null);
  const [cargando, setCargando] = useState(false);
  const [sinCripto, setSinCripto] = useState(false);

  // Qué antenas entran y cuáles se quedan fuera, con su razón
  const { pares, excluidas } = useMemo(() => {
    const excl: { id: string; etiqueta: string; motivo: string }[] = [];
    const elegibles = resultado.elecciones.filter((e) => {
      const a = config.antenas.find((x) => x.id === e.antenaId);
      const etiqueta = a?.etiqueta ?? e.antenaId;
      const capas = a?.capas ?? (e.clase === "hf" || e.clase === "vhf" || e.clase === "uhf" ? ["publica"] : ["publica", "privada"]);
      const v = e.usos.find((u) => u.uso === uso);
      if (e.estado === "no-controlable") { excl.push({ id: e.antenaId, etiqueta, motivo: "solo lectura: StarSeed no la controla" }); return false; }
      if (!capas.includes(capa)) { excl.push({ id: e.antenaId, etiqueta, motivo: `no trabaja por la capa ${capa === "publica" ? "pública" : "privada"}` }); return false; }
      if (capa === "privada" && (e.clase === "hf" || e.clase === "vhf" || e.clase === "uhf")) { excl.push({ id: e.antenaId, etiqueta, motivo: "radioaficionado: no se puede cifrar" }); return false; }
      if (!v || v.aptitud === "no-apta") { excl.push({ id: e.antenaId, etiqueta, motivo: `no apta para ${ETIQUETA_USO[uso].toLowerCase()}: ${v?.motivo ?? "sin dato"}` }); return false; }
      if (!e.canal && e.clase !== "ble") { excl.push({ id: e.antenaId, etiqueta, motivo: "sin canal elegido" }); return false; }
      if (!e.kbpsUtiles || e.kbpsUtiles <= 0) { excl.push({ id: e.antenaId, etiqueta, motivo: "sin tasa conocida" }); return false; }
      return true;
    });
    return { pares: paresDeElecciones(elegibles), excluidas: excl };
  }, [config.antenas, resultado.elecciones, capa, uso]);

  const claveParesTxt = pares.map((p) => `${p.id}:${p.capacidadKbps}`).join("|");

  useEffect(() => {
    let vivo = true;
    setCargando(true);
    (async () => {
      try {
        const subtle = globalThis.crypto?.subtle;
        if (!subtle) { if (vivo) { setSinCripto(true); setPlan(null); } return; }
        setSinCripto(false);
        if (pares.length === 0) { if (vivo) setPlan(null); return; }
        const contenido = new Uint8Array(tam);
        const opts = { idFlujo: `vista-${capa}-${uso}`, capa, tamTrozo: 1024, fecK };
        let p: PlanFraccionado;
        if (capa === "privada") {
          const clave = await crearClaveContenido(`vista-${Date.now()}`);
          if (!clave) { if (vivo) { setSinCripto(true); setPlan(null); } return; }
          p = await planificarFraccionado(contenido, pares, opts, { clave });
        } else {
          const par = (await subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, false, ["sign", "verify"])) as CryptoKeyPair;
          p = await planificarFraccionado(contenido, pares, opts, { firmador: firmadorEcdsa(par) });
        }
        if (vivo) setPlan(p);
      } catch {
        if (vivo) { setSinCripto(true); setPlan(null); }
      } finally {
        if (vivo) setCargando(false);
      }
    })();
    return () => { vivo = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [capa, uso, tam, fecK, claveParesTxt]);

  const selectCls = "mt-1 w-full cursor-pointer rounded-md border border-white/10 bg-black/40 px-2 py-1.5 text-sm text-white";

  return (
    <div className="rounded-xl border border-white/10 bg-white/5 p-3" data-testid="fraccionado">
      <div className="text-[11px] uppercase tracking-widest text-white/45">Fraccionado entre antenas y canales</div>
      <p className="mt-1 text-[12px] text-white/55">
        Muestra cómo se parte un envío en trozos y por dónde viaja cada uno. Es un plan de ejemplo con datos de relleno y claves que se tiran al terminar:
        no se envía nada. Las velocidades son las teóricas de cada canal, no medidas.
      </p>
      <div className="mt-2 flex flex-wrap gap-2">
        <label className="block min-w-[150px] flex-1 text-[12px] text-white/60">Capa
          <select aria-label="Capa del flujo" className={selectCls} value={capa} onChange={(e) => setCapa(e.target.value as CapaMalla)}>
            <option value="publica">Pública (firmada)</option>
            <option value="privada">Privada (cifrada de extremo a extremo)</option>
          </select>
        </label>
        <label className="block min-w-[150px] flex-1 text-[12px] text-white/60">Tipo de dato
          <select aria-label="Tipo de dato del flujo" className={selectCls} value={uso} onChange={(e) => setUso(e.target.value as UsoDato)}>
            {USOS_DATO.map((u) => <option key={u} value={u}>{ETIQUETA_USO[u]}</option>)}
          </select>
        </label>
        <label className="block min-w-[150px] flex-1 text-[12px] text-white/60">Tamaño del envío
          <select aria-label="Tamaño del envío" className={selectCls} value={tam} onChange={(e) => setTam(Number(e.target.value))}>
            {TAMANOS.map((t) => <option key={t.bytes} value={t.bytes}>{t.etiqueta}</option>)}
          </select>
        </label>
        <label className="block min-w-[150px] flex-1 text-[12px] text-white/60">Trozos de recuperación (FEC)
          <select aria-label="Recuperación FEC" className={selectCls} value={fecK} onChange={(e) => setFecK(Number(e.target.value))}>
            {FEC.map((k) => <option key={k} value={k}>{k === 0 ? "Sin recuperación" : `1 de paridad por cada ${k} de datos`}</option>)}
          </select>
        </label>
      </div>

      {sinCripto && <p role="status" data-testid="fraccionado-sin-cripto" className="mt-2 rounded-lg border border-amber-400/30 bg-amber-500/10 p-2 text-[12px] text-amber-100">Este aparato no ofrece el cifrado del navegador (WebCrypto): no se puede preparar el plan de ejemplo.</p>}
      {!sinCripto && pares.length === 0 && <p role="status" data-testid="fraccionado-sin-pares" className="mt-2 rounded-lg border border-amber-400/30 bg-amber-500/10 p-2 text-[12px] text-amber-100">Ninguna antena sirve para este flujo con estos ajustes: nada que repartir.</p>}
      {cargando && pares.length > 0 && <p className="mt-2 text-[12px] text-white/50">Preparando el plan…</p>}

      {plan && plan.ok && plan.manifiesto && (
        <div className="mt-2" data-testid="plan-fraccionado">
          <p className="text-[12px] text-white/70">
            {plan.manifiesto.trozosDatos} trozo(s) de datos de {bytesTxt(plan.manifiesto.tamTrozo)}
            {plan.manifiesto.fecK > 0 ? ` y paridad 1 de cada ${plan.manifiesto.fecK}` : ""} · {capa === "privada" ? "cada trozo sellado con AES-GCM (cifrado de extremo a extremo)" : "manifiesto firmado con ECDSA P-256 y huella SHA-256"}
            {" "}· {capa === "privada" ? "sin huella del contenido en el manifiesto" : plan.manifiesto.firma ? "firma presente" : "sin firma"}
          </p>
          <div className="mt-2 overflow-x-auto"><table className="w-full text-left text-[12px] text-white/75">
            <thead className="text-white/45"><tr><th className="pr-2">Antena y canal</th><th className="pr-2">Ideal</th><th className="pr-2">Real</th><th className="pr-2">Bytes</th><th className="pr-2">Tiempo</th><th>Velocidad nominal</th></tr></thead>
            <tbody>
              {pares.map((p) => (
                <tr key={p.id} data-testid={`par-${p.id}`}>
                  <td className="break-all pr-2">{config.antenas.find((a) => a.id === p.antenaId)?.etiqueta ?? p.antenaId} · {p.canalId}</td>
                  <td className="pr-2">{pct(plan.repartoIdeal[p.id])}</td>
                  <td className="pr-2">{pct(plan.repartoReal[p.id])}</td>
                  <td className="pr-2">{bytesTxt(plan.repartoBytes[p.id])}</td>
                  <td className="pr-2">{seg(plan.segundosPorPar[p.id])}</td>
                  <td>{fKbps(p.capacidadKbps)}</td>
                </tr>
              ))}
            </tbody>
          </table></div>
          {plan.avisos.length > 0 && <ul className="ml-4 mt-2 list-disc text-[12px] text-amber-200/90">{plan.avisos.map((m, i) => <li key={i}>{m}</li>)}</ul>}
        </div>
      )}
      {plan && !plan.ok && <p role="alert" className="mt-2 text-[12px] text-rose-200">{plan.error ?? "No se pudo preparar el plan."}</p>}

      {excluidas.length > 0 && (
        <div className="mt-2 rounded-lg bg-black/30 p-2 text-[12px]" data-testid="fraccionado-excluidas">
          <p className="font-medium text-white/70">Antenas que no entran en este flujo:</p>
          <ul className="ml-4 list-disc break-words text-white/60">{excluidas.map((x) => <li key={x.id}>{x.etiqueta}: {x.motivo}</li>)}</ul>
        </div>
      )}
    </div>
  );
}
