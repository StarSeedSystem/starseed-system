"use client";

import { useState } from "react";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import {
  TIPO_MIME_BLUETOOTH_OOB,
  TIPO_MIME_BLUETOOTH_LE_OOB,
  type TipoAparato,
  type AccesoAparato,
  type ModoConectar,
  type PerfilAudio,
  type PreferenciasAparato,
} from "@/lib/nfc/aparatos-personales";

export interface PreferenciasAparatosProps {
  aparatos: PreferenciasAparato[];
  onCambio: (aparatos: PreferenciasAparato[]) => void;
}

const TIPOS_APARATO: { valor: TipoAparato; etiqueta: string }[] = [
  { valor: "audifonos", etiqueta: "Audífonos" },
  { valor: "bocina", etiqueta: "Bocina" },
  { valor: "wearable", etiqueta: "Wearable" },
];

const ACCESOS: { valor: AccesoAparato; etiqueta: string; descripcion: string }[] = [
  { valor: "personal", etiqueta: "Personal", descripcion: "Solo mis neuronas" },
  { valor: "compartido", etiqueta: "Compartido", descripcion: "Mis neuronas y contactos" },
  { valor: "publico", etiqueta: "Público", descripcion: "Cualquier neurona en un lugar" },
];

const MODOS_CONECTAR: { valor: ModoConectar; etiqueta: string }[] = [
  { valor: "conectar", etiqueta: "Conectar automáticamente" },
  { valor: "preguntar", etiqueta: "Preguntar cada vez" },
];

const PERFILES_AUDIO: { valor: PerfilAudio; etiqueta: string }[] = [
  { valor: "a2dp", etiqueta: "A2DP (estéreo alta calidad)" },
  { valor: "hfp", etiqueta: "HFP (manos libres)" },
  { valor: "le_audio", etiqueta: "LE Audio (Bluetooth Low Energy)" },
];

function TarjetaAparato({ aparato, indice, onActualizar, onEliminar }: {
  aparato: PreferenciasAparato;
  indice: number;
  onActualizar: (indice: number, cambios: Partial<PreferenciasAparato>) => void;
  onEliminar: (indice: number) => void;
}) {
  return (
    <Card className="w-full">
      <CardHeader className="flex flex-row items-center justify-between py-3 px-4">
        <CardTitle className="text-base font-medium">{TIPOS_APARATO.find(t => t.valor === aparato.tipo)?.etiqueta || aparato.tipo}</CardTitle>
        <button
          onClick={() => onEliminar(indice)}
          className="text-sm text-muted-foreground hover:text-foreground cursor-pointer p-1"
          aria-label="Eliminar aparato"
        >
          ✕
        </button>
      </CardHeader>
      <CardContent className="space-y-4 px-4 pb-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-2">
            <Label htmlFor={`tipo-${indice}`}>Tipo de aparato</Label>
            <Select value={aparato.tipo} onValueChange={v => onActualizar(indice, { tipo: v as TipoAparato })} >
              <SelectTrigger id={`tipo-${indice}`}><SelectValue placeholder="Seleccionar tipo" /></SelectTrigger>
              <SelectContent>
                {TIPOS_APARATO.map(t => <SelectItem key={t.valor} value={t.valor}>{t.etiqueta}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label htmlFor={`acceso-${indice}`}>Nivel de acceso</Label>
            <Select value={aparato.acceso} onValueChange={v => onActualizar(indice, { acceso: v as AccesoAparato })} >
              <SelectTrigger id={`acceso-${indice}`}><SelectValue /></SelectTrigger>
              <SelectContent>
                {ACCESOS.map(a => <SelectItem key={a.valor} value={a.valor}>{a.etiqueta}</SelectItem>)}
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">{ACCESOS.find(a => a.valor === aparato.acceso)?.descripcion}</p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-2">
            <Label htmlFor={`conectar-${indice}`}>Al detectar por NFC</Label>
            <Select value={aparato.conectar} onValueChange={v => onActualizar(indice, { conectar: v as ModoConectar })} >
              <SelectTrigger id={`conectar-${indice}`}><SelectValue /></SelectTrigger>
              <SelectContent>
                {MODOS_CONECTAR.map(m => <SelectItem key={m.valor} value={m.valor}>{m.etiqueta}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label htmlFor={`perfil-${indice}`}>Perfil de audio</Label>
            <Select value={aparato.perfilAudio} onValueChange={v => onActualizar(indice, { perfilAudio: v as PerfilAudio })} >
              <SelectTrigger id={`perfil-${indice}`}><SelectValue /></SelectTrigger>
              <SelectContent>
                {PERFILES_AUDIO.map(p => <SelectItem key={p.valor} value={p.valor}>{p.etiqueta}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
        </div>

        <div className="space-y-2">
          <Label htmlFor={`volumen-${indice}`}>Volumen inicial: {aparato.volumenInicial}%</Label>
          <Slider
            id={`volumen-${indice}`}
            value={[aparato.volumenInicial]}
            max={100}
            step={5}
            onValueChange={([v]) => onActualizar(indice, { volumenInicial: v })}
            aria-label="Volumen inicial"
          />
        </div>

        <Separator />
        <p className="text-xs text-muted-foreground">
          Tipos MIME OOB soportados: <code>{TIPO_MIME_BLUETOOTH_OOB}</code> y <code>{TIPO_MIME_BLUETOOTH_LE_OOB}</code>
        </p>
      </CardContent>
    </Card>
  );
}

export function PreferenciasAparatos({ aparatos, onCambio }: PreferenciasAparatosProps) {
  const [lista, setLista] = useState<PreferenciasAparato[]>(aparatos);

  const actualizar = (indice: number, cambios: Partial<PreferenciasAparato>) => {
    setLista(prev => {
      const nueva = [...prev];
      nueva[indice] = { ...nueva[indice], ...cambios };
      onCambio(nueva);
      return nueva;
    });
  };

  const eliminar = (indice: number) => {
    setLista(prev => {
      const nueva = prev.filter((_, i) => i !== indice);
      onCambio(nueva);
      return nueva;
    });
  };

  const agregar = () => {
    const nuevo: PreferenciasAparato = {
      tipo: "audifonos",
      acceso: "personal",
      conectar: "preguntar",
      perfilAudio: "a2dp",
      volumenInicial: 50,
    };
    setLista(prev => {
      const nueva = [...prev, nuevo];
      onCambio(nueva);
      return nueva;
    });
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="text-lg font-semibold">Aparatos personales (NFC)</h3>
        <button onClick={agregar} className="cursor-pointer text-sm text-primary hover:underline">
          + Añadir aparato
        </button>
      </div>
      {lista.length === 0 ? (
        <p className="text-muted-foreground text-sm">No hay aparatos configurados. Toca «Añadir aparato» para configurar audífonos, bocinas o wearables que se emparejen por NFC.</p>
      ) : (
        <div className="space-y-4">
          {lista.map((aparato, i) => (
            <TarjetaAparato key={i} aparato={aparato} indice={i} onActualizar={actualizar} onEliminar={eliminar} />
          ))}
        </div>
      )}
    </div>
  );
}