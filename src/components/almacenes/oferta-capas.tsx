"use client";

/**
 * OfertaCapas — Cerebros › Almacenes: ofrecer capacidad de un medio a la malla
 * (contrato §5). Cuánto, a quién, cuándo y con qué tope. Nace apagada y nunca
 * amplía el ámbito sola: sin grupo o comunidad la oferta se queda privada.
 * Los fragmentos viajan cifrados desde la neurona del dueño.
 */

import { useId, useState } from "react";
import { Network } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import {
  AMBITOS_OFERTA,
  CUANDOS_OFERTA,
  crearOfertaAlmacen,
  etiquetaAmbito,
  type AmbitoOferta,
  type CuandoOferta,
  type OfertaCapacidadAlmacen,
} from "@/lib/almacenes/oferta";

export interface OfertaCapasProps {
  oferta: OfertaCapacidadAlmacen;
  onOferta: (oferta: OfertaCapacidadAlmacen) => void;
  /** Libre del medio: la oferta nunca pasa de aquí. */
  libreBytes: number;
}

const GB = 1_073_741_824;

const ETIQUETAS_CUANDO: Record<CuandoOferta, string> = {
  siempre: "Siempre",
  ventana: "En una ventana de tiempo",
  "a-mano": "Solo cuando yo lo diga",
};

export function etiquetaCuandoOferta(cuando: CuandoOferta): string {
  return ETIQUETAS_CUANDO[cuando];
}

/** GB escritos por la persona → bytes enteros, nunca negativos ni por encima del libre. */
export function bytesDesdeGb(gb: string, libreBytes: number): number {
  const n = Number(gb.replace(",", "."));
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.min(Math.floor(n * GB), Math.max(0, Math.floor(libreBytes)));
}

export function gbDesdeBytes(bytes: number): string {
  return bytes > 0 ? String(Math.round((bytes / GB) * 10) / 10) : "";
}

export function OfertaCapas({ oferta, onOferta, libreBytes }: OfertaCapasProps) {
  const id = useId();
  // Borrador del ámbito: sin identificador la oferta vuelve a «privada», pero el campo debe seguir a la vista.
  const [ambito, setAmbito] = useState<AmbitoOferta>(oferta.ambito);
  const cambiar = (parcial: Partial<OfertaCapacidadAlmacen>) => onOferta(crearOfertaAlmacen({ ...oferta, ambito, ...parcial }));
  const pideGrupo = ambito === "grupo";
  const pideComunidad = ambito === "comunidad";
  return (
    <section className="space-y-3" aria-label="Oferta de capacidad a la malla">
      <div className="flex items-center justify-between gap-3">
        <h3 className="flex items-center gap-2 text-sm font-medium text-violet-50">
          <Network className="h-4 w-4 text-cyan-300" aria-hidden="true" />
          Oferta a la malla
        </h3>
        <Switch checked={oferta.activa} onCheckedChange={(activa) => cambiar({ activa })} aria-label="Activar oferta de capacidad" className="cursor-pointer" />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor={`${id}-gb`} className="text-xs text-white/70">Capacidad ofrecida (GB)</Label>
          <Input
            id={`${id}-gb`}
            inputMode="decimal"
            defaultValue={gbDesdeBytes(oferta.bytesOfrecidos)}
            onBlur={(e) => {
              const bytes = bytesDesdeGb(e.target.value, libreBytes);
              cambiar({ bytesOfrecidos: bytes, topeBytes: bytes });
            }}
            className="border-white/15 bg-black/20 text-white"
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={`${id}-ambito`} className="text-xs text-white/70">¿A quién?</Label>
          <Select value={ambito} onValueChange={(v) => { setAmbito(v as AmbitoOferta); cambiar({ ambito: v as AmbitoOferta }); }}>
            <SelectTrigger id={`${id}-ambito`} className="cursor-pointer border-white/15 bg-black/20 text-white"><SelectValue /></SelectTrigger>
            <SelectContent>
              {AMBITOS_OFERTA.map((a) => <SelectItem key={a} value={a} className="cursor-pointer">{etiquetaAmbito(a)}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        {pideGrupo || pideComunidad ? (
          <div className="space-y-1.5">
            <Label htmlFor={`${id}-destino`} className="text-xs text-white/70">{pideGrupo ? "Identificador del grupo" : "Identificador de la comunidad"}</Label>
            <Input
              id={`${id}-destino`}
              defaultValue={(pideGrupo ? oferta.grupoId : oferta.comunidadId) ?? ""}
              onBlur={(e) => cambiar(pideGrupo ? { grupoId: e.target.value } : { comunidadId: e.target.value })}
              className="border-white/15 bg-black/20 text-white"
            />
          </div>
        ) : null}
        <div className="space-y-1.5">
          <Label htmlFor={`${id}-cuando`} className="text-xs text-white/70">¿Cuándo?</Label>
          <Select value={oferta.cuando} onValueChange={(v) => cambiar({ cuando: v as CuandoOferta })}>
            <SelectTrigger id={`${id}-cuando`} className="cursor-pointer border-white/15 bg-black/20 text-white"><SelectValue /></SelectTrigger>
            <SelectContent>
              {CUANDOS_OFERTA.map((c) => <SelectItem key={c} value={c} className="cursor-pointer">{etiquetaCuandoOferta(c)}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
      </div>
      <p className="text-[11px] text-white/50">Nace apagada. Los fragmentos salen cifrados desde tu neurona y los nodos solo guardan bloques opacos.</p>
    </section>
  );
}
