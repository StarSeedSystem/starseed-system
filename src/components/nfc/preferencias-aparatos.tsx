"use client";

// Preferencias por aparato personal (contrato: architecture/nfc-neuronas.md §10).
// Pinta y edita lo que decide `lib/nfc/aparatos-personales.ts`: audífonos, bocinas y
// wearables que se emparejan al tocar con NFC. La lógica no vive aquí.

import { useCallback, useMemo } from "react";
import { Headphones, Plus, Trash2, Volume2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Slider } from "@/components/ui/slider";
import {
  ALCANCES,
  PERFILES_AUDIO,
  POLITICAS_CONEXION,
  TIPOS_APARATO,
  actualizarAparato,
  aparatoPorDefecto,
  normalizarDireccion,
  quitarAparato,
  registrarAparato,
  type AparatoEmparejado,
  type PreferenciasAparatos as PrefsAparatos,
  type TipoAparato,
} from "@/lib/nfc/aparatos-personales";

const NOMBRE_TIPO: Record<TipoAparato, string> = {
  audifonos: "Audífonos",
  bocina: "Bocina",
  wearable: "Wearable",
  otro: "Aparato",
};
const NOMBRE_CONEXION = { conectar_solo: "Conectar solo", preguntar: "Preguntar" } as const;
const NOMBRE_PERFIL = { musica: "Música", llamadas: "Llamadas", ambos: "Música y llamadas" } as const;
const NOMBRE_ALCANCE = {
  personal: "Personal (solo mis neuronas)",
  compartido: "Compartido (mis neuronas y contactos)",
  publico: "Público (acceso automático)",
} as const;

export interface AparatoDetectado {
  direccion: string;
  nombre?: string;
  tipo?: TipoAparato;
}

interface Props {
  preferencias: PrefsAparatos;
  onCambiar?: (preferencias: PrefsAparatos) => void;
  /** Aparato leído en el último toque NFC, para ofrecer añadirlo. */
  aparatoDetectado?: AparatoDetectado;
}

export function PreferenciasAparatos({ preferencias, onCambiar, aparatoDetectado }: Props) {
  const aparatos = useMemo(
    () => Object.values(preferencias.aparatos).sort((a, b) => a.direccion.localeCompare(b.direccion)),
    [preferencias],
  );
  const cambiar = useCallback((p: PrefsAparatos) => onCambiar?.(p), [onCambiar]);
  const direccionDetectada = aparatoDetectado ? normalizarDireccion(aparatoDetectado.direccion) : null;
  const yaRegistrado = direccionDetectada ? Boolean(preferencias.aparatos[direccionDetectada]) : false;

  const anadir = useCallback(() => {
    if (!aparatoDetectado || !direccionDetectada) return;
    const tipo = aparatoDetectado.tipo ?? "otro";
    const base = aparatoPorDefecto(direccionDetectada, tipo);
    cambiar(registrarAparato(preferencias, { ...base, nombre: aparatoDetectado.nombre }));
  }, [aparatoDetectado, direccionDetectada, cambiar, preferencias]);

  return (
    <Card
      data-testid="preferencias-aparatos"
      className="w-full max-w-xl overflow-hidden rounded-2xl border border-white/10 bg-black/40 backdrop-blur-xl"
      role="region"
      aria-label="Preferencias de aparatos personales"
    >
      <CardHeader className="p-5 pb-3">
        <div className="flex items-start gap-3">
          <div className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/5" aria-hidden="true">
            <Headphones className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <CardTitle className="text-lg font-medium">Aparatos personales</CardTitle>
            <CardDescription className="mt-1 text-xs opacity-70">
              Audífonos, bocinas y wearables que se emparejan al tocar con NFC. Cada uno decide si conecta solo o pregunta.
            </CardDescription>
          </div>
        </div>
      </CardHeader>

      <CardContent className="space-y-4 p-5 pt-0">
        {aparatoDetectado && direccionDetectada && !yaRegistrado && (
          <div className="flex items-center justify-between gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3">
            <div className="min-w-0">
              <p className="truncate text-sm font-medium">{aparatoDetectado.nombre ?? NOMBRE_TIPO[aparatoDetectado.tipo ?? "otro"]}</p>
              <p className="truncate font-mono text-[11px] opacity-60">{aparatoDetectado.direccion}</p>
            </div>
            <Button size="sm" className="cursor-pointer gap-1" onClick={anadir}>
              <Plus className="h-4 w-4" />
              Añadir
            </Button>
          </div>
        )}

        {aparatos.length === 0 ? (
          <p className="rounded-xl border border-dashed border-white/15 p-4 text-center text-sm opacity-60">
            Aún no hay aparatos. Toca con NFC la etiqueta de tus audífonos o de tu bocina para emparejarlos.
          </p>
        ) : (
          aparatos.map((aparato) => (
            <FichaAparato
              key={aparato.direccion}
              aparato={aparato}
              onCambiar={(cambios) => cambiar(actualizarAparato(preferencias, aparato.direccion, cambios))}
              onQuitar={() => cambiar(quitarAparato(preferencias, aparato.direccion))}
            />
          ))
        )}
      </CardContent>
    </Card>
  );
}

interface PropsFicha {
  aparato: AparatoEmparejado;
  onCambiar: (cambios: Partial<AparatoEmparejado>) => void;
  onQuitar: () => void;
}

function FichaAparato({ aparato, onCambiar, onQuitar }: PropsFicha) {
  const nombre = aparato.nombre ?? NOMBRE_TIPO[aparato.tipo];
  return (
    <div className="space-y-3 rounded-xl border border-white/10 bg-white/5 p-3">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-sm font-medium">{nombre}</p>
          <p className="truncate font-mono text-[11px] opacity-60">{aparato.direccion}</p>
        </div>
        <Button
          variant="ghost"
          size="icon"
          className="cursor-pointer"
          onClick={onQuitar}
          aria-label={`Quitar ${nombre}`}
        >
          <Trash2 className="h-4 w-4" />
        </Button>
      </div>

      <div className="grid gap-2 sm:grid-cols-2">
        <Select value={aparato.tipo} onValueChange={(v) => onCambiar({ tipo: v as TipoAparato })}>
          <SelectTrigger className="cursor-pointer" aria-label={`Tipo de ${nombre}`}>
            <SelectValue placeholder="Tipo" />
          </SelectTrigger>
          <SelectContent>
            {TIPOS_APARATO.map((t) => (
              <SelectItem key={t} value={t} className="cursor-pointer">
                {NOMBRE_TIPO[t]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select value={aparato.conexion} onValueChange={(v) => onCambiar({ conexion: v as AparatoEmparejado["conexion"] })}>
          <SelectTrigger className="cursor-pointer" aria-label={`Conexión de ${nombre}`}>
            <SelectValue placeholder="Conexión" />
          </SelectTrigger>
          <SelectContent>
            {POLITICAS_CONEXION.map((c) => (
              <SelectItem key={c} value={c} className="cursor-pointer">
                {NOMBRE_CONEXION[c]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select value={aparato.perfilAudio} onValueChange={(v) => onCambiar({ perfilAudio: v as AparatoEmparejado["perfilAudio"] })}>
          <SelectTrigger className="cursor-pointer" aria-label={`Perfil de audio de ${nombre}`}>
            <SelectValue placeholder="Perfil de audio" />
          </SelectTrigger>
          <SelectContent>
            {PERFILES_AUDIO.map((p) => (
              <SelectItem key={p} value={p} className="cursor-pointer">
                {NOMBRE_PERFIL[p]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select value={aparato.alcance} onValueChange={(v) => onCambiar({ alcance: v as AparatoEmparejado["alcance"] })}>
          <SelectTrigger className="cursor-pointer" aria-label={`Alcance de ${nombre}`}>
            <SelectValue placeholder="Alcance" />
          </SelectTrigger>
          <SelectContent>
            {ALCANCES.map((a) => (
              <SelectItem key={a} value={a} className="cursor-pointer">
                {NOMBRE_ALCANCE[a]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="flex items-center gap-3">
        <Volume2 className="h-4 w-4 flex-shrink-0 opacity-60" aria-hidden="true" />
        <Slider
          value={[aparato.volumen * 100]}
          onValueChange={([v]) => onCambiar({ volumen: v / 100 })}
          min={0}
          max={100}
          step={5}
          className="flex-1"
          aria-label={`Volumen inicial de ${nombre}`}
        />
        <span className="w-10 text-right font-mono text-sm tabular-nums opacity-70">
          {Math.round(aparato.volumen * 100)}%
        </span>
      </div>
    </div>
  );
}
