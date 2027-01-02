/*
 * Programas de otros sistemas (CMP1223A) · tipos. Contrato: architecture/programas-de-otros-sistemas-1223.md.
 * Puro: sin Node, sin React.
 */

export type SistemaCompat = "macos" | "windows" | "linux" | "android" | "ios" | "web";

/** Qué clase de programa es el archivo. */
export type ClasePrograma =
  | "guion-shell"
  | "guion-python"
  | "programa-linux"
  | "appimage"
  | "paquete-linux"
  | "programa-windows"
  | "app-android"
  | "app-mac"
  | "app-ios"
  /** La ficha (xtool.yml) de un proyecto para crear una app de iPhone. */
  | "proyecto-ios"
  /** Un sistema entero: instalador, disco o máquina exportada (.iso, .img, .qcow2, .vdi, .vhd, .ova, .ovf). */
  | "imagen-sistema";

export type IdMotor =
  | "linux-integrado"
  | "contenedor-apple"
  | "contenedor-windows"
  | "podman"
  | "docker"
  | "wine"
  | "waydroid"
  | "winlator"
  | "qemu"
  | "boxcraft"
  | "utm"
  | "termux"
  | "ish"
  | "darling"
  | "xtool"
  | "otra-neurona"
  | "ninguno";

export type EstadoForma = "listo" | "instalable" | "en-otra-neurona" | "no-posible";

export interface FormaDeAbrir {
  motor: IdMotor;
  titulo: string;
  estado: EstadoForma;
  /** Siempre presente: por qué está así, en palabras claras. */
  motivo: string;
  /** Página oficial de instalación, si es «instalable». */
  enlace?: string;
  /** Orden exacta para instalarlo, si la hay. */
  orden?: string;
  // Las rellena el resolutor de aplicaciones universales; aquí no se usan.
  appId?: string;
  varianteId?: string;
  medio?: "web" | "nativa" | "contenedor" | "transmision";
  lugar?: { tipo: "aqui" | "neurona" | "nodo" | "nube"; id: string; nombre: string };
  capa?: string;
  saleDelAparato?: boolean;
  recomendada?: boolean;
}

/** Lo que se sabe del aparato. Todo opcional: lo que falte se trata como «no lo hay». */
export interface CapacidadesCompat {
  /** ¿Puede correr WebAssembly? (por defecto, sí) */
  wasm?: boolean;
  /** Motores nativos que la app encontró instalados. */
  instalados?: readonly string[];
  /** Otras neuronas de la cuenta que están encendidas. */
  neuronas?: readonly { nombre: string; sistema: SistemaCompat }[];
}

export interface PeticionFormas {
  nombre: string;
  mime?: string;
  tamano?: number;
  sistema: SistemaCompat;
  arquitectura?: string;
  capacidades?: CapacidadesCompat;
}

export interface ArchivoCompat {
  /** Ruta en este aparato (solo app nativa). */
  ruta?: string;
  blob?: Blob;
  nombre: string;
}

export interface ResultadoAbrir {
  ok: boolean;
  motivo?: string;
  /** El archivo que el programa cambió o creó, para guardarlo o compartirlo. */
  cambiado?: ArchivoCompat;
  /** Todos, si fueron varios. */
  cambiados?: ArchivoCompat[];
}
