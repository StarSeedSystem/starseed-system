"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  TIPOS_APARATO, PERFIL_AUDIO_NOMBRES, ACCIONES_APARATO,
  preferenciasAparatoPorDefecto, actualizarPreferencias,
  type TipoAparato, type PerfilAudio, type PreferenciasAparato, type AccionAparato
} from "@/lib/nfc/aparatos-personales";

interface Props {
  aparatoId: string;
  nombreAparato: string;
  tipoInicial?: TipoAparato;
  inicial?: PreferenciasAparato;
  onGuardar?: (prefs: PreferenciasAparato) => void;
}

const NOMBRES_ACCION_APARATO: Record<AccionAparato, string> = {
  conectar_solo: "Conectar solo sin preguntar",
  preguntar: "Preguntar antes de conectar",
  perfil_audio: "Perfil de audio dedicado",
  volumen_inicial: "Volumen inicial configurado",
  personal: "Privacidad: Personal (solo mis neuronas)",
  compartido: "Privacidad: Compartido (mis neuronas y contactos)",
  publico: "Privacidad: Público (acceso automático en lugar)",
};

export function PreferenciasAparatos({ aparatoId, nombreAparato, tipoInicial = "auriculares", inicial, onGuardar }: Props) {
  const [prefs, setPrefs] = useState<PreferenciasAparato>(inicial ?? preferenciasAparatoPorDefecto(tipoInicial));

  const cambiar = (c: Partial<PreferenciasAparato>) => {
    const actualizadas = actualizarPreferencias(prefs, c);
    setPrefs(actualizadas);
  };

  return (
    <section aria-label={`Preferencias para ${nombreAparato}`} data-testid="preferencias-aparatos" className="flex flex-col gap-4 rounded-xl border border-white/10 bg-black/30 p-4 backdrop-blur">
      <div className="flex flex-col gap-1">
        <h3 className="text-base font-semibold">{nombreAparato}</h3>
        <p className="text-xs opacity-75">ID: {aparatoId} · Tipo: {prefs.tipo}</p>
      </div>

      <fieldset className="flex flex-col gap-2">
        <legend className="text-sm font-medium">Modo de conexión</legend>
        <div className="flex gap-2">
          {(["solo", "preguntar", "perfil"] as const).map((modo) => (
            <Button
              key={modo}
              type="button"
              variant={prefs.modoConexion === modo ? "default" : "outline"}
              size="sm"
              className="cursor-pointer capitalize"
              onClick={() => cambiar({ modoConexion: modo })}
            >
              {modo === "solo" ? "Conectar solo" : modo === "preguntar" ? "Preguntar" : "Perfil"}
            </Button>
          ))}
        </div>
      </fieldset>

      <fieldset className="flex flex-col gap-2">
        <legend className="text-sm font-medium">Perfil de audio por defecto</legend>
        <select
          aria-label="Perfil de audio"
          className="cursor-pointer rounded-md border bg-transparent px-3 py-1.5 text-sm"
          value={prefs.perfilAudio}
          onChange={(e) => cambiar({ perfilAudio: e.target.value as PerfilAudio })}
        >
          {Object.entries(PERFIL_AUDIO_NOMBRES).map(([k, v]) => (
            <option key={k} value={k}>{v}</option>
          ))}
        </select>
      </fieldset>

      <fieldset className="flex flex-col gap-2">
        <legend className="text-sm font-medium">Volumen inicial: {Math.round(prefs.volumenInicial * 100)}%</legend>
        <input
          type="range"
          min="0"
          max="1"
          step="0.05"
          className="cursor-pointer"
          value={prefs.volumenInicial}
          onChange={(e) => cambiar({ volumenInicial: Number(e.target.value) })}
          aria-label="Volumen inicial"
        />
      </fieldset>

      <fieldset className="flex flex-col gap-2">
        <legend className="text-sm font-medium">Privacidad del aparato</legend>
        <div className="flex gap-2">
          {(["personal", "compartido", "publico"] as const).map((priv) => (
            <Button
              key={priv}
              type="button"
              variant={prefs.privacidad === priv ? "default" : "outline"}
              size="sm"
              className="cursor-pointer capitalize"
              onClick={() => cambiar({ privacidad: priv })}
            >
              {priv}
            </Button>
          ))}
        </div>
      </fieldset>

      <div className="flex justify-end gap-2 pt-2">
        <Button type="button" className="cursor-pointer" onClick={() => onGuardar?.(prefs)}>
          Guardar preferencias
        </Button>
      </div>
    </section>
  );
}
