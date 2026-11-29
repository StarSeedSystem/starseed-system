"use client";

import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Slider } from "@/components/ui/slider";
import {
  ALCANCES,
  MODOS_CONEXION,
  PERFILES_AUDIO,
  capacidadesWearable,
  guardarPreferencia,
  preferenciasAparatoPorDefecto,
  preferenciasAparatosPorDefecto,
  resolverPreferenciasAparato,
  type AparatoOob,
  type AlcanceAparato,
  type ModoConexion,
  type PerfilAudio,
  type PreferenciasAparato,
  type PreferenciasAparatos,
  type TipoAparato,
} from "@/lib/nfc/aparatos-personales";

const NOMBRE_CONEXION: Record<ModoConexion, string> = {
  conectar_solo: "Conectar solo", preguntar: "Preguntar", no_conectar: "No conectar",
};
const NOMBRE_PERFIL: Record<PerfilAudio, string> = {
  a2dp: "Música (A2DP)", hfp: "Manos libres (HFP)", avrcp: "Control (AVRCP)", le_audio: "LE Audio",
};
const NOMBRE_ALCANCE: Record<AlcanceAparato, string> = {
  personal: "Personal · solo mis neuronas",
  compartido: "Compartido · mis neuronas y contactos",
  publico: "Público · acceso automático en un lugar",
};
const NOMBRE_TIPO: Record<TipoAparato, string> = {
  audifonos: "Audífonos", bocina: "Bocina", wearable: "Wearable", otro: "Otro aparato",
};

interface Props {
  iniciales?: PreferenciasAparatos;
  aparatos?: AparatoOob[];
  capacidadesExpuestas?: Record<string, string[]>;
  onGuardar?: (p: PreferenciasAparatos) => void;
}

export function PreferenciasAparatos({ iniciales, aparatos = [], capacidadesExpuestas = {}, onGuardar }: Props) {
  const [coleccion, setColeccion] = useState<PreferenciasAparatos>(iniciales ?? preferenciasAparatosPorDefecto());
  const [seleccion, setSeleccion] = useState("");
  const lista = useMemo(() => {
    const detectados = new Map(aparatos.map((a) => [a.direccion, a]));
    const ids = new Set([...Object.keys(coleccion.porAparato), ...detectados.keys()]);
    return [...ids].map((id) => coleccion.porAparato[id] ?? preferenciasAparatoPorDefecto(
      detectados.get(id) ?? { tipoOob: "application/vnd.bluetooth.ep.oob", direccion: id, tipoDireccion: "publica", tipo: "otro" },
    ));
  }, [coleccion, aparatos]);
  const actual = lista.find((p) => p.aparatoId === seleccion) ?? lista[0];
  const cambiar = (cambios: Partial<PreferenciasAparato>) => {
    if (!actual) return;
    setColeccion((c) => guardarPreferencia(c, resolverPreferenciasAparato({ ...actual, ...cambios })));
  };
  const capacidades = actual
    ? capacidadesWearable(capacidadesExpuestas[actual.aparatoId] ?? [], actual)
    : { concedidas: [], pidenPermiso: [] };
  const alternarCapacidad = (id: string, activa: boolean) => {
    if (!actual) return;
    const permitidas = activa
      ? [...new Set([...actual.capacidadesPermitidas, id])]
      : actual.capacidadesPermitidas.filter((x) => x !== id);
    cambiar({ capacidadesPermitidas: permitidas });
  };

  return (
    <section aria-label="Preferencias de aparatos personales" data-testid="preferencias-aparatos" className="flex flex-col gap-4 rounded-xl border border-white/10 bg-black/30 p-4 backdrop-blur">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold">Aparatos personales</h2>
          <p className="text-xs opacity-70">Audífonos, bocinas y wearables que se emparejan al tocarlos con NFC.</p>
        </div>
        <span className="rounded-full border border-white/10 px-2 py-1 text-xs opacity-70">
          {lista.length} {lista.length === 1 ? "aparato" : "aparatos"}
        </span>
      </header>

      {!actual ? (
        <p role="status" className="text-sm opacity-70">Acerca una etiqueta NFC de emparejamiento para añadir un aparato.</p>
      ) : (
        <>
          <label className="flex flex-col gap-1 text-sm">
            <span className="font-medium">Aparato</span>
            <select
              aria-label="Aparato"
              className="cursor-pointer rounded-md border bg-transparent px-2 py-1"
              value={actual.aparatoId}
              onChange={(e) => setSeleccion(e.target.value)}
            >
              {lista.map((p) => (
                <option key={p.aparatoId} value={p.aparatoId}>
                  {p.nombre ?? NOMBRE_TIPO[p.tipo]} · {p.aparatoId}
                </option>
              ))}
            </select>
          </label>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1 text-sm">
              <span className="font-medium">Nombre</span>
              <Input
                aria-label="Nombre del aparato"
                placeholder={NOMBRE_TIPO[actual.tipo]}
                value={actual.nombre ?? ""}
                onChange={(e) => cambiar({ nombre: e.target.value })}
              />
            </label>
            <label className="flex flex-col gap-1 text-sm">
              <span className="font-medium">Tipo</span>
              <select
                aria-label="Tipo de aparato"
                className="cursor-pointer rounded-md border bg-transparent px-2 py-1"
                value={actual.tipo}
                onChange={(e) => cambiar({ tipo: e.target.value as TipoAparato })}
              >
                {(Object.keys(NOMBRE_TIPO) as TipoAparato[]).map((t) => (
                  <option key={t} value={t}>{NOMBRE_TIPO[t]}</option>
                ))}
              </select>
            </label>
          </div>

          <fieldset className="flex flex-col gap-1">
            <legend className="text-sm font-medium">Al tocarlo con NFC</legend>
            <select
              aria-label="Qué hacer al tocarlo"
              className="cursor-pointer rounded-md border bg-transparent px-2 py-1"
              value={actual.conexion}
              onChange={(e) => cambiar({ conexion: e.target.value as ModoConexion })}
            >
              {MODOS_CONEXION.map((m) => (
                <option key={m} value={m}>{NOMBRE_CONEXION[m]}</option>
              ))}
            </select>
          </fieldset>

          <fieldset className="flex flex-col gap-1">
            <legend className="text-sm font-medium">Perfil de audio</legend>
            <select
              aria-label="Perfil de audio"
              className="cursor-pointer rounded-md border bg-transparent px-2 py-1"
              value={actual.perfilAudio}
              onChange={(e) => cambiar({ perfilAudio: e.target.value as PerfilAudio })}
            >
              {PERFILES_AUDIO.map((p) => (
                <option key={p} value={p}>{NOMBRE_PERFIL[p]}</option>
              ))}
            </select>
          </fieldset>

          <div className="flex items-center gap-3">
            <span className="w-32 text-sm font-medium">Volumen inicial</span>
            <Slider
              value={[Math.round(actual.volumenInicial * 100)]}
              onValueChange={([v]) => cambiar({ volumenInicial: (v ?? 0) / 100 })}
              min={0}
              max={100}
              step={5}
              className="flex-1 cursor-pointer"
              aria-label="Volumen inicial"
            />
            <span className="w-10 text-right text-sm font-mono tabular-nums opacity-70">
              {Math.round(actual.volumenInicial * 100)}%
            </span>
          </div>

          <fieldset className="flex flex-col gap-1">
            <legend className="text-sm font-medium">Quién puede usarlo</legend>
            <select
              aria-label="Quién puede usar el aparato"
              className="cursor-pointer rounded-md border bg-transparent px-2 py-1"
              value={actual.alcance}
              onChange={(e) => cambiar({ alcance: e.target.value as AlcanceAparato })}
            >
              {ALCANCES.map((a) => (
                <option key={a} value={a}>{NOMBRE_ALCANCE[a]}</option>
              ))}
            </select>
          </fieldset>

          {actual.tipo === "wearable" && (
            <fieldset className="flex flex-col gap-1">
              <legend className="text-sm font-medium">Capacidades del wearable</legend>
              {capacidades.concedidas.length === 0 && capacidades.pidenPermiso.length === 0 ? (
                <p className="text-xs opacity-70">Este wearable no anuncia capacidades.</p>
              ) : (
                <ul className="flex flex-col gap-1">
                  {[...capacidades.concedidas, ...capacidades.pidenPermiso].map((id) => (
                    <li key={id}>
                      <label className="flex cursor-pointer items-center gap-2 text-sm">
                        <input
                          type="checkbox"
                          className="cursor-pointer"
                          checked={capacidades.concedidas.includes(id)}
                          onChange={(e) => alternarCapacidad(id, e.target.checked)}
                        />
                        {id}
                        {!capacidades.concedidas.includes(id) && <span className="text-xs opacity-60">pide permiso</span>}
                      </label>
                    </li>
                  ))}
                </ul>
              )}
            </fieldset>
          )}
        </>
      )}

      <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-3">
        <p className="text-xs opacity-60">Lo privado nunca se comparte; lo demás se decide aquí.</p>
        <Button type="button" className="cursor-pointer" onClick={() => onGuardar?.(coleccion)}>
          Guardar preferencias
        </Button>
      </footer>
    </section>
  );
}
