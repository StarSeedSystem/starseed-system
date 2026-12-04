import { useState } from "react";
import { ChevronDown, ChevronRight, HardDrive, Wifi, Radio, Server } from "lucide-react";
import { cn } from "@/lib/utils";

export interface MedioCanal {
  nombre: string;
  vivo: boolean;
  ultimaSeñal: string | null;
  recibe: boolean;
  envia: boolean;
  nodos: string[];
  transmision: string;
}

export interface PanelMediosCanalProps {
  canal: string;
  medios: Record<string, MedioCanal>;
}

export function PanelMediosCanal({ canal, medios }: PanelMediosCanalProps) {
  const [abierto, setAbierto] = useState(false);

  return (
    <div className="rounded-xl border border-white/10 bg-black/20 p-3 text-xs">
      <button
        onClick={() => setAbierto(!abierto)}
        className="flex w-full items-center justify-between text-white/80 hover:text-white"
      >
        <span className="font-semibold">Medios del canal: {canal}</span>
        {abierto ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}
      </button>

      {abierto && (
        <ul className="mt-3 flex flex-col gap-2">
          {Object.entries(medios).map(([key, medio]) => (
            <li key={key} className="flex flex-col gap-1 rounded-lg border border-white/5 bg-white/[0.03] p-2">
              <div className="flex items-center gap-2">
                {medio.vivo ? <div className="size-2 rounded-full bg-emerald-500" /> : <div className="size-2 rounded-full bg-rose-500" />}
                <span className="font-medium text-white">{medio.nombre}</span>
              </div>
              <div className="grid grid-cols-2 gap-x-2 gap-y-1 text-[10px] text-white/50">
                <span>Transmisión: {medio.transmision}</span>
                <span>Nodos: {medio.nodos.join(", ")}</span>
                <span>Recibe: {medio.recibe ? "Sí" : "No"}</span>
                <span>Envía: {medio.envia ? "Sí" : "No"}</span>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
