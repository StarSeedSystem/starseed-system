"use client";

import { useState } from "react";
import { Flag } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import {
  Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog";
import { detectOS } from "@/lib/install/device-install";

export type TipoReporte = "fallo" | "mal-uso";

export interface BorradorReporte {
  tipo: TipoReporte;
  version: string;
  plataforma: string;
  descripcion: string;
  pasos: string;
  adjuntarRegistros: boolean;
}

export interface CargaReporte extends BorradorReporte {
  paqueteId: string;
}

export const AVISO_PRIVADO = "Esto no se publica; lo reciben quienes mantienen esta versión";

/** Devuelve el motivo si el borrador no se puede enviar; null si está bien. */
export function validarReporte(b: BorradorReporte): string | null {
  if (!b.version.trim()) return "Indica la versión.";
  if (!b.descripcion.trim()) return "Escribe una descripción.";
  return null;
}

/** Carga final para `/api/biblioteca/reportes`: textos recortados. */
export function construirReporte(paqueteId: string, b: BorradorReporte): CargaReporte {
  return {
    paqueteId,
    tipo: b.tipo,
    version: b.version.trim(),
    plataforma: b.plataforma.trim(),
    descripcion: b.descripcion.trim(),
    pasos: b.pasos.trim(),
    adjuntarRegistros: b.adjuntarRegistros,
  };
}

export interface ReportarDialogoProps {
  paqueteId: string;
  /** Versión instalada: valor por defecto del campo. */
  versionInstalada?: string;
}

export function ReportarDialogo({ paqueteId, versionInstalada }: ReportarDialogoProps) {
  const [abierto, setAbierto] = useState(false);
  const [b, setB] = useState<BorradorReporte>(() => ({
    tipo: "fallo",
    version: versionInstalada ?? "",
    plataforma: detectOS().label,
    descripcion: "",
    pasos: "",
    adjuntarRegistros: false,
  }));
  const [estado, setEstado] = useState<"idle" | "enviando" | "ok" | "error">("idle");
  const [motivo, setMotivo] = useState<string | null>(null);

  async function enviar() {
    const err = validarReporte(b);
    if (err) { setMotivo(err); return; }
    setEstado("enviando"); setMotivo(null);
    try {
      const r = await fetch("/api/biblioteca/reportes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(construirReporte(paqueteId, b)),
      });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      setEstado("ok");
    } catch {
      setEstado("error");
      setMotivo("No se pudo enviar el reporte. Inténtalo de nuevo.");
    }
  }

  const set = <K extends keyof BorradorReporte>(k: K, v: BorradorReporte[K]) =>
    setB((p) => ({ ...p, [k]: v }));

  return (
    <Dialog open={abierto} onOpenChange={setAbierto}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm" className="cursor-pointer gap-1.5">
          <Flag className="h-3.5 w-3.5" /> Reportar fallo o mal uso
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Reportar fallo o mal uso</DialogTitle>
          <DialogDescription>{AVISO_PRIVADO}</DialogDescription>
        </DialogHeader>
        {estado === "ok" ? (
          <p className="text-sm" role="status">Reporte enviado. Gracias.</p>
        ) : (
          <div className="space-y-3">
            <div className="flex gap-2" role="radiogroup" aria-label="Tipo de reporte">
              {([["fallo", "Fallo"], ["mal-uso", "Mal uso"]] as const).map(([v, t]) => (
                <Button key={v} type="button" size="sm" role="radio" aria-checked={b.tipo === v}
                  variant={b.tipo === v ? "default" : "outline"} className="cursor-pointer"
                  onClick={() => set("tipo", v)}>{t}</Button>
              ))}
            </div>
            <div><Label htmlFor="rep-version">Versión</Label>
              <Input id="rep-version" value={b.version} onChange={(e) => set("version", e.target.value)} /></div>
            <div><Label htmlFor="rep-plat">Plataforma</Label>
              <Input id="rep-plat" value={b.plataforma} onChange={(e) => set("plataforma", e.target.value)} /></div>
            <div><Label htmlFor="rep-desc">Descripción</Label>
              <Textarea id="rep-desc" value={b.descripcion} onChange={(e) => set("descripcion", e.target.value)} /></div>
            <div><Label htmlFor="rep-pasos">Pasos para repetirlo</Label>
              <Textarea id="rep-pasos" value={b.pasos} onChange={(e) => set("pasos", e.target.value)} /></div>
            <div className="flex items-center gap-2">
              <Checkbox id="rep-logs" checked={b.adjuntarRegistros} className="cursor-pointer"
                onCheckedChange={(v) => set("adjuntarRegistros", v === true)} />
              <Label htmlFor="rep-logs" className="cursor-pointer">Adjuntar registros</Label>
            </div>
            {motivo && <p className="text-xs text-destructive" role="alert">{motivo}</p>}
            <Button type="button" className="cursor-pointer" disabled={estado === "enviando"} onClick={enviar}>
              {estado === "enviando" ? "Enviando…" : "Enviar reporte"}
            </Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
