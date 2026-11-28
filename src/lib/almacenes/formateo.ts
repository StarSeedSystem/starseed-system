/**
 * Funciones puras para formateo de almacenes.
 * Separadas del componente para testabilidad y reutilización.
 */

import {
  Almacen,
  ModalidadAlmacen,
  TipoAlmacen,
} from "./modelo";

export type SistemaObjetivo = "linux" | "macos" | "windows" | "android";

export interface FormatoSistema {
  id: string;
  label: string;
  descripcion: string;
  sistemas: SistemaObjetivo[];
}

export const FORMATOS_POR_SISTEMA: FormatoSistema[] = [
  { id: "ext4", label: "ext4", descripcion: "Estándar Linux, journaling, sin límite práctico de archivo", sistemas: ["linux"] },
  { id: "btrfs", label: "btrfs", descripcion: "Copy-on-write, snapshots, compresión (zstd), subvolúmenes", sistemas: ["linux"] },
  { id: "exfat", label: "exFAT", descripcion: "Compatible Linux/macOS/Windows, archivos >4 GB", sistemas: ["linux", "macos", "windows"] },
  { id: "fat32", label: "FAT32", descripcion: "Máxima compatibilidad, límite 4 GB por archivo", sistemas: ["linux", "macos", "windows"] },
  { id: "ntfs", label: "NTFS", descripcion: "Estándar Windows, permisos, journaling", sistemas: ["linux", "macos", "windows"] },
  { id: "apfs", label: "APFS", descripcion: "Estándar macOS, snapshots, clonación, cifrado nativo", sistemas: ["macos"] },
];

export interface ContenidoResumido {
  totalArchivos: number;
  totalBytes: bigint;
  porTipo: Record<string, { count: number; bytes: bigint }>;
  cerebrosParciales: string[];
  unicaCopiaDe: string[];
  avisoUnicaCopia: boolean;
}

/** ¿Es el disco del sistema? Pura. */
export function esDiscoSistema(almacen: Almacen): boolean {
  if (almacen.tipo === TipoAlmacen.DISCO_INTERNO && almacen.medidas.neuronaId === "sistema") return true;
  const montaje = almacen.rutaMontaje ?? "";
  return montaje === "/" || montaje === "/System/Volumes/Data" || /^[A-Z]:\\$/.test(montaje);
}

/** Formatea bytes a texto legible (GB/MB). Pura. */
export function formatearBytes(bytes: bigint): string {
  const gb = Number(bytes) / 1_073_741_824;
  if (gb >= 1) return `${gb.toFixed(1)} GB`;
  const mb = Number(bytes) / 1_048_576;
  return `${mb.toFixed(0)} MB`;
}

/** Nombres legibles de tipos de almacén. Pura. */
export function nombreTipoAlmacen(tipo: TipoAlmacen): string {
  const etiquetas: Record<TipoAlmacen, string> = {
    [TipoAlmacen.EXTRAIBLE]: "Extraíble (USB/SD)",
    [TipoAlmacen.DISCO_INTERNO]: "Disco interno",
    [TipoAlmacen.RED]: "Red (NAS/servidor)",
    [TipoAlmacen.NUBE]: "Nube",
    [TipoAlmacen.NEURONA]: "Neurona",
    [TipoAlmacen.NODO]: "Nodo de la malla",
  };
  return etiquetas[tipo] ?? tipo;
}

/** Nombres legibles de modalidades. Pura. */
export function nombreModalidad(modalidad: ModalidadAlmacen): string {
  const etiquetas: Record<ModalidadAlmacen, string> = {
    [ModalidadAlmacen.CEREBRO_COMPLETO]: "Cerebro completo",
    [ModalidadAlmacen.PARTE]: "Parte de un cerebro",
    [ModalidadAlmacen.REPLICA]: "Réplica independiente",
    [ModalidadAlmacen.RESPALDO_VIVO]: "Respaldo vivo",
    [ModalidadAlmacen.NEURONA_NODO]: "Neurona/nodo almacén",
    [ModalidadAlmacen.SECUNDARIO]: "Secundario (cachés/regenerables)",
  };
  return etiquetas[modalidad] ?? modalidad;
}

/** Filtra formatos disponibles para el sistema objetivo. Pura. */
export function formatosParaSistema(sistema: SistemaObjetivo): FormatoSistema[] {
  return FORMATOS_POR_SISTEMA.filter((f) => f.sistemas.includes(sistema));
}

/** Valida que la confirmación escrita coincida con el nombre del medio. Pura. */
export function validarConfirmacionEscrita(nombreMedio: string, entrada: string): boolean {
  return entrada.trim().toLowerCase() === nombreMedio.trim().toLowerCase();
}

/** Genera el comando de formateo según el sistema (solo para referencia/UI). Pura. */
export function comandoFormateo(formato: string, dispositivo: string, etiqueta: string, sistema: SistemaObjetivo): string {
  switch (sistema) {
    case "linux":
      return `sudo mkfs.${formato} -L "${etiqueta}" ${dispositivo}`;
    case "macos":
      return `diskutil eraseDisk ${formato.toUpperCase()} "${etiqueta}" ${dispositivo}`;
    case "windows":
      return `Format-Volume -DriveLetter ${dispositivo.replace(/[^A-Z]/gi, "")} -FileSystem ${formato.toUpperCase()} -NewFileSystemLabel "${etiqueta}" -Force`;
    case "android":
      return "Android no permite formatear desde apps: ve a Ajustes › Almacenamiento › Formatear.";
    default:
      return "";
  }
}