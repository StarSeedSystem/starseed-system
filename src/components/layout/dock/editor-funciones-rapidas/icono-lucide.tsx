"use client";

import {
  ArrowLeft, ArrowRight, RotateCcw, RotateCw, Clipboard, PenLine,
  MousePointer, Camera, Search, FileText, LayoutGrid,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";

const ICONOS_DISPONIBLES: { nombre: string; componente: LucideIcon }[] = [
  { nombre: "ArrowLeft", componente: ArrowLeft },
  { nombre: "ArrowRight", componente: ArrowRight },
  { nombre: "RotateCcw", componente: RotateCcw },
  { nombre: "RotateCw", componente: RotateCw },
  { nombre: "Clipboard", componente: Clipboard },
  { nombre: "PenLine", componente: PenLine },
  { nombre: "MousePointer", componente: MousePointer },
  { nombre: "Camera", componente: Camera },
  { nombre: "Search", componente: Search },
  { nombre: "FileText", componente: FileText },
];

const ICONO_MAP: Record<string, LucideIcon> = {
  ArrowLeft, ArrowRight, RotateCcw, RotateCw, Clipboard, PenLine,
  MousePointer, Camera, Search, FileText, LayoutGrid,
};

export function IconoLucide({ nombre, className, ...props }: { nombre: string; className?: string } & React.SVGProps<SVGSVGElement>) {
  const Componente = ICONO_MAP[nombre] ?? LayoutGrid;
  return <Componente className={cn("size-5 shrink-0", className)} {...props} />;
}

export { ICONOS_DISPONIBLES };