"use client";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  CAPACIDADES_WEARABLE,
  MODOS_CONEXION,
  PERFILES_AUDIO,
  TIPOS_APARATO,
  VISIBILIDADES,
  aparatoPorDefecto,
  concederPermiso,
  sanearAparato,
  type AparatoBluetooth,
  type CapacidadWearable,
  type ModoConexion,
  type PerfilAudio,
  type PreferenciasAparato,
  type TipoAparato,
  type VisibilidadAparato,
} from "@/lib/nfc/aparatos-personales";

const ETIQUETA_TIPO: Record<TipoAparato, string> = {
  audifonos: "Audífonos",
  bocina: "Bocina",
  wearable: "Wearable",
  otro: "Otro aparato",
};
const ETIQUETA_VISIBILIDAD: Record<VisibilidadAparato, string> = {
  personal: "Personal (solo mis neuronas)",
  compartido: "Compartido (mis neuronas y contactos)",
  publico: "Público (acceso automático en un lugar)",
};
const ETIQUETA_CONEXION: Record<ModoConexion, string> = {
  conectar_solo: "Conectar solo",
  preguntar: "Preguntar",
  no_conectar: "No conectar",
};
const ETIQUETA_PERFIL: Record<PerfilAudio, string> = {
  manos_libres: "Manos libres",
  musica: "Música",
  ambos: "Ambos",
};
const ETIQUETA_CAPACIDAD: Record<CapacidadWearable, string> = {
  pulso: "Pulso",
  pasos: "Pasos",
  botones: "Botones",
  sueno: "Sueño",
  ubicacion: "Ubicación",
};

interface Props {
  aparatos: PreferenciasAparato[];
  /** Guarda los cambios de un aparato (ya saneados). */
  onCambiar?: (p: PreferenciasAparato) => void;
  onQuitar?: (id: string) => void;
  /** Aparato leído por la última etiqueta NFC, listo para añadir. */
  detectado?: AparatoBluetooth;
  onAnadir?: (p: PreferenciasAparato) => void;
  tipoDetectado?: TipoAparato;
}

export function PreferenciasAparatos({ aparatos, onCambiar, onQuitar, detectado, onAnadir, tipoDetectado = "audifonos" }: Props) {
  const cambiar = (p: PreferenciasAparato, cambios: Partial<PreferenciasAparato>) => {
    onCambiar?.(sanearAparato({ ...p, ...cambios }));
  };

  return (
    <section aria-label="Preferencias de aparatos personales" data-testid="preferencias-aparatos" className="flex flex-col gap-4 rounded-xl border border-white/10 bg-black/30 p-4 backdrop-blur">
      <header className="flex flex-col gap-1">
        <h2 className="text-base font-medium">Aparatos personales</h2>
        <p className="text-xs opacity-80">Audífonos, bocinas y wearables que se emparejan al tocar. Los wearables solo comparten lo que expone con permiso.</p>
      </header>

      {aparatos.length === 0 && !detectado && (
        <p className="text-sm opacity-80">Aún no hay aparatos. Acerca una etiqueta NFC de emparejamiento para empezar.</p>
      )}

      <ul className="flex flex-col gap-4">
        {aparatos.map((p) => (
          <li key={p.id} data-testid={`aparato-${p.id}`} className="flex flex-col gap-3 rounded-lg border border-white/10 p-3">
            <div className="flex items-center justify-between gap-2">
              <Input aria-label={`Nombre de ${p.nombre}`} className="max-w-xs" value={p.nombre} onChange={(e) => cambiar(p, { nombre: e.target.value })} />
              <Button type="button" variant="ghost" size="sm" className="cursor-pointer" onClick={() => onQuitar?.(p.id)}>Quitar {p.nombre}</Button>
            </div>

            <div className="flex flex-wrap gap-2 text-sm">
              <label className="flex flex-col gap-1">
                <span className="text-xs opacity-80">Tipo</span>
                <select aria-label={`Tipo de ${p.nombre}`} className="cursor-pointer rounded-md border bg-transparent px-2 py-1" value={p.tipo} onChange={(e) => cambiar(p, { tipo: e.target.value as TipoAparato })}>
                  {TIPOS_APARATO.map((t) => <option key={t} value={t}>{ETIQUETA_TIPO[t]}</option>)}
                </select>
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-xs opacity-80">Visibilidad</span>
                <select aria-label={`Visibilidad de ${p.nombre}`} className="cursor-pointer rounded-md border bg-transparent px-2 py-1" value={p.visibilidad} onChange={(e) => cambiar(p, { visibilidad: e.target.value as VisibilidadAparato })}>
                  {VISIBILIDADES.map((v) => <option key={v} value={v}>{ETIQUETA_VISIBILIDAD[v]}</option>)}
                </select>
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-xs opacity-80">Conexión</span>
                <select aria-label={`Conexión de ${p.nombre}`} className="cursor-pointer rounded-md border bg-transparent px-2 py-1" value={p.conexion} onChange={(e) => cambiar(p, { conexion: e.target.value as ModoConexion })}>
                  {MODOS_CONEXION.map((m) => <option key={m} value={m}>{ETIQUETA_CONEXION[m]}</option>)}
                </select>
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-xs opacity-80">Perfil de audio</span>
                <select aria-label={`Perfil de audio de ${p.nombre}`} className="cursor-pointer rounded-md border bg-transparent px-2 py-1" value={p.perfilAudio} onChange={(e) => cambiar(p, { perfilAudio: e.target.value as PerfilAudio })}>
                  {PERFILES_AUDIO.map((x) => <option key={x} value={x}>{ETIQUETA_PERFIL[x]}</option>)}
                </select>
              </label>
            </div>

            <label className="flex items-center gap-2 text-sm">
              <span className="w-20 text-xs opacity-80">Volumen</span>
              <input aria-label={`Volumen de ${p.nombre}`} type="range" min={0} max={1} step={0.05} className="cursor-pointer" value={p.volumen} onChange={(e) => cambiar(p, { volumen: Number(e.target.value) })} />
              <span className="w-10 text-xs tabular-nums">{Math.round(p.volumen * 100)}%</span>
            </label>

            {p.visibilidad === "compartido" && (
              <Input aria-label={`Contactos de ${p.nombre}`} placeholder="Contactos separados por comas" value={p.compartidoCon.join(", ")} onChange={(e) => cambiar(p, { compartidoCon: e.target.value.split(",").map((x) => x.trim()).filter(Boolean) })} />
            )}

            {p.tipo === "wearable" && (
              <fieldset className="flex flex-wrap gap-3 text-sm">
                <legend className="text-xs opacity-80">Capacidades con permiso</legend>
                {CAPACIDADES_WEARABLE.map((c) => (
                  <label key={c} className="flex cursor-pointer items-center gap-2">
                    <input aria-label={`Permitir ${ETIQUETA_CAPACIDAD[c]} de ${p.nombre}`} type="checkbox" className="cursor-pointer" checked={p.permisos[c] === true} onChange={(e) => onCambiar?.(concederPermiso(p, c, e.target.checked))} />
                    {ETIQUETA_CAPACIDAD[c]}
                  </label>
                ))}
              </fieldset>
            )}
          </li>
        ))}
      </ul>

      {detectado && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-dashed border-white/20 p-3 text-sm">
          <span className="opacity-80">Detectado: {detectado.direccion}</span>
          <Button type="button" size="sm" className="cursor-pointer" onClick={() => onAnadir?.(aparatoPorDefecto(detectado, tipoDetectado))}>Añadir {ETIQUETA_TIPO[tipoDetectado]}</Button>
        </div>
      )}
    </section>
  );
}
