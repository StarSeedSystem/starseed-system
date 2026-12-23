/*
 * Programas de otros sistemas (CMP1223A) · qué formas hay de abrir un archivo en este aparato, en orden.
 * Puro. Nunca promete lo que no hace: cada forma lleva su motivo.
 */

import type { ClasePrograma, FormaDeAbrir, IdMotor, PeticionFormas, SistemaCompat } from "./tipos";

/** El Linux integrado carga el archivo entero en memoria: por encima de esto no cabe. */
export const MAX_INTEGRADO = 48 * 1024 * 1024;

const POR_EXTENSION: Record<string, ClasePrograma> = {
  sh: "guion-shell",
  py: "guion-python",
  elf: "programa-linux",
  run: "programa-linux",
  out: "programa-linux",
  appimage: "appimage",
  deb: "paquete-linux",
  rpm: "paquete-linux",
  flatpak: "paquete-linux",
  snap: "paquete-linux",
  exe: "programa-windows",
  msi: "programa-windows",
  apk: "app-android",
  xapk: "app-android",
  apks: "app-android",
  dmg: "app-mac",
  pkg: "app-mac",
  ipa: "app-ios",
  iso: "imagen-sistema",
  img: "imagen-sistema",
  qcow2: "imagen-sistema",
  vdi: "imagen-sistema",
  vhd: "imagen-sistema",
  ova: "imagen-sistema",
  ovf: "imagen-sistema",
};

const POR_MIME: Record<string, ClasePrograma> = {
  "application/x-sh": "guion-shell",
  "text/x-shellscript": "guion-shell",
  "text/x-python": "guion-python",
  "application/x-executable": "programa-linux",
  "application/x-elf": "programa-linux",
  "application/x-msdownload": "programa-windows",
  "application/vnd.microsoft.portable-executable": "programa-windows",
  "application/x-msi": "programa-windows",
  "application/vnd.android.package-archive": "app-android",
  "application/x-iso9660-image": "imagen-sistema",
  "application/x-cd-image": "imagen-sistema",
  "application/x-qemu-disk": "imagen-sistema",
  "application/x-vdi-disk": "imagen-sistema",
  "application/x-vhd-disk": "imagen-sistema",
  "application/ovf": "imagen-sistema",
};

/** Clase del archivo por su extensión y, si no la tiene, por su tipo. null = no es un programa que conozcamos. */
export function clasePrograma(nombre: string, mime?: string): ClasePrograma | null {
  const base = nombre.split(/[\\/]/).pop() ?? "";
  const punto = base.lastIndexOf(".");
  if (punto > 0) {
    const c = POR_EXTENSION[base.slice(punto + 1).toLowerCase()];
    if (c) return c;
  }
  return POR_MIME[(mime ?? "").split(";")[0].trim().toLowerCase()] ?? null;
}

/** Sistemas donde esa clase se abre de forma natural: ahí no hace falta nada de esto. */
const SISTEMA_NATAL: Record<ClasePrograma, SistemaCompat | null> = {
  "guion-shell": null,
  "guion-python": null,
  "programa-linux": "linux",
  appimage: "linux",
  "paquete-linux": "linux",
  "programa-windows": "windows",
  "app-android": "android",
  "app-mac": "macos",
  "app-ios": "ios",
  "imagen-sistema": null,
};

const NOMBRE: Record<SistemaCompat, string> = {
  macos: "Mac", windows: "Windows", linux: "Linux", android: "Android", ios: "iPhone o iPad", web: "el navegador",
};

interface MotorNativo {
  id: IdMotor;
  titulo: string;
  listo: string;
  instalar: string;
  enlace: string;
  orden?: string;
}

const CONTENEDOR: Partial<Record<SistemaCompat, MotorNativo>> = {
  macos: {
    id: "contenedor-apple", titulo: "Contenedor de Linux de Apple",
    listo: "Corre a velocidad completa en un Linux aparte.",
    instalar: "Hace falta el contenedor gratuito de Apple (Mac con chip Apple y macOS 26 o posterior).",
    enlace: "https://github.com/apple/container/releases",
  },
  windows: {
    id: "contenedor-windows", titulo: "Contenedor de Linux de Windows",
    listo: "Corre a velocidad completa en un Linux aparte y sin internet.",
    instalar: "Viene con WSL, gratis y de Microsoft: se activa una vez en la terminal.",
    enlace: "https://learn.microsoft.com/windows/wsl/wsl-container", orden: "wsl --install --no-distribution; wsl --update",
  },
  linux: {
    id: "podman", titulo: "Contenedor aislado (Podman)",
    listo: "Corre aparte, sin ver tus archivos y sin internet.",
    instalar: "Hace falta Podman, libre y ligero.",
    enlace: "https://podman.io/docs/installation", orden: "sudo apt install podman",
  },
};

const WINE: Partial<Record<SistemaCompat, MotorNativo>> = {
  macos: {
    id: "wine", titulo: "Wine", listo: "Traduce el programa de Windows para tu Mac. No lo aísla de tus archivos.",
    instalar: "Hace falta Wine, libre. Muchos programas funcionan, no todos.",
    enlace: "https://github.com/Gcenx/macOS_Wine_builds/releases",
  },
  linux: {
    id: "wine", titulo: "Wine", listo: "Traduce el programa de Windows para tu Linux. No lo aísla de tus archivos.",
    instalar: "Hace falta Wine, libre. Muchos programas funcionan, no todos.",
    enlace: "https://gitlab.winehq.org/wine/wine/-/wikis/Download", orden: "sudo apt install wine",
  },
};

const WAYDROID: MotorNativo = {
  id: "waydroid", titulo: "Waydroid", listo: "Instala la app en un Android que corre dentro de tu Linux.",
  instalar: "Hace falta Waydroid, libre (necesita un escritorio Wayland).",
  enlace: "https://docs.waydro.id/usage/install-on-desktops",
};

const QEMU_COMUN = {
  id: "qemu", titulo: "Ordenador simulado (QEMU)",
  instalar: "Hace falta QEMU, libre. Arranca otro sistema entero en una ventana, sin tocar el tuyo.",
} as const;

const QEMU: Partial<Record<SistemaCompat, MotorNativo>> = {
  macos: {
    ...QEMU_COMUN, listo: "Arranca el sistema en una ventana aparte, sin internet y sin guardar cambios. En un Mac con chip Apple va lento.",
    enlace: "https://www.qemu.org/download/#macos", orden: "brew install qemu",
  },
  windows: {
    ...QEMU_COMUN, listo: "Arranca el sistema en una ventana aparte, sin internet y sin guardar cambios.",
    enlace: "https://www.qemu.org/download/#windows", orden: "winget install SoftwareFreedomConservancy.QEMU",
  },
  linux: {
    ...QEMU_COMUN, listo: "Arranca el sistema en una ventana aparte, sin internet y sin guardar cambios.",
    enlace: "https://www.qemu.org/download/#linux", orden: "sudo apt install qemu-system-x86 qemu-system-gui",
  },
};

const BOXCRAFT: MotorNativo = {
  id: "boxcraft", titulo: "Máquina virtual (BoxCraft)",
  listo: "Instala el sistema en una máquina virtual y conserva lo que hagas dentro. No arranca nada hasta que tú lo digas.",
  instalar: "Para instalar un sistema y conservarlo. BoxCraft es libre, pero aún no tiene instalador: hay que compilarlo con Rust.",
  enlace: "https://github.com/storytold/boxcraft#quick-start",
  orden: "cargo install --locked --git https://github.com/storytold/boxcraft boxcraft",
};

/** Una app que se instala aparte: StarSeed OS la recomienda, y el archivo se abre desde ella. */
function appAparte(motor: IdMotor, titulo: string, motivo: string, enlace: string): FormaDeAbrir {
  return { motor, titulo, estado: "instalable", motivo: `${motivo} Se instala aparte y el archivo se abre desde ella.`, enlace };
}

const MAQUINA_EXPORTADA = /\.(ova|ovf)$/i;
const PARA_UTM = /\.(iso|img|qcow2)$/i;
const UTM_SE = "https://apps.apple.com/app/utm-se-retro-pc-emulator/id1564628856";

function nativo(m: MotorNativo | undefined, instalados: ReadonlySet<string>): FormaDeAbrir[] {
  if (!m) return [];
  if (instalados.has(m.id)) return [{ motor: m.id, titulo: m.titulo, estado: "listo", motivo: m.listo }];
  return [{ motor: m.id, titulo: m.titulo, estado: "instalable", motivo: m.instalar, enlace: m.enlace, ...(m.orden ? { orden: m.orden } : {}) }];
}

function noPosible(motivo: string): FormaDeAbrir {
  return { motor: "ninguno", titulo: "No se puede en este aparato", estado: "no-posible", motivo };
}

function integrado(p: PeticionFormas, clase: ClasePrograma): FormaDeAbrir {
  const titulo = "Linux integrado";
  if (p.capacidades?.wasm === false) {
    return { motor: "linux-integrado", titulo, estado: "no-posible", motivo: "Este navegador no permite WebAssembly." };
  }
  if ((p.tamano ?? 0) > MAX_INTEGRADO) {
    return { motor: "linux-integrado", titulo, estado: "no-posible", motivo: "El archivo pesa más de 48 MB y no cabe en el Linux integrado." };
  }
  return {
    motor: "linux-integrado", titulo, estado: "listo",
    motivo: clase === "programa-linux"
      ? "No instala nada. Solo sirve si es un programa de terminal para Intel de 32 bits, y va más lento."
      : "No instala nada: corre dentro de StarSeed OS, aislado y sin internet.",
  };
}

const ORDEN: Record<EstadoDe, number> = { listo: 0, "en-otra-neurona": 1, instalable: 2, "no-posible": 3 };
type EstadoDe = FormaDeAbrir["estado"];

/** Todas las formas, de la mejor a la peor. Vacía si no es un programa de otro sistema. */
export function planificarFormas(p: PeticionFormas): FormaDeAbrir[] {
  const clase = clasePrograma(p.nombre, p.mime);
  if (!clase || SISTEMA_NATAL[clase] === p.sistema) return [];
  const instalados = new Set(p.capacidades?.instalados ?? []);
  const formas: FormaDeAbrir[] = [];

  switch (clase) {
    case "guion-shell":
    case "guion-python":
      formas.push(integrado(p, clase));
      break;
    case "programa-linux": {
      const propios = nativo(CONTENEDOR[p.sistema], instalados);
      const otros = (["podman", "docker"] as const)
        .filter((id) => instalados.has(id) && !propios.some((f) => f.motor === id))
        .map((id): FormaDeAbrir => ({ motor: id, titulo: id === "podman" ? "Podman" : "Docker", estado: "listo", motivo: "Corre en un Linux aparte y sin internet." }));
      formas.push(...propios, ...otros, integrado(p, clase));
      if (p.sistema === "android") {
        formas.push(appAparte("termux", "Termux", "Una terminal de Linux libre, a velocidad completa, para programas hechos para el chip de tu teléfono.", "https://github.com/termux/termux-app/releases"));
      } else if (p.sistema === "ios") {
        formas.push(appAparte("ish", "iSH", "Una terminal de Linux libre, para programas de Intel de 32 bits que quieras conservar instalados.", "https://apps.apple.com/us/app/ish-shell/id1436902243"));
      }
      break;
    }
    case "appimage":
    case "paquete-linux":
      formas.push(noPosible("Es una aplicación con ventanas para un escritorio Linux: ábrela en un aparato con Linux."));
      break;
    case "programa-windows":
      if (WINE[p.sistema]) formas.push(...nativo(WINE[p.sistema], instalados));
      else if (p.sistema === "android") {
        formas.push(appAparte("winlator", "Winlator", "App libre que abre programas de Windows en teléfonos potentes.", "https://github.com/brunodev85/winlator/releases"));
      } else {
        formas.push(noPosible(p.sistema === "ios"
          ? "Apple no deja que una app de iPhone o iPad ejecute programas de Windows."
          : "El navegador no puede abrir programas de Windows: usa la app de StarSeed OS en Mac o Linux."));
      }
      break;
    case "app-android":
      if (p.sistema === "linux") formas.push(...nativo(WAYDROID, instalados));
      else {
        formas.push(noPosible(
          p.sistema === "windows" ? "Microsoft retiró el Android de Windows y lo que queda depende de piezas sin mantenimiento."
            : p.sistema === "macos" ? "Google prueba un simulador para Mac, pero aún no está terminado."
              : p.sistema === "ios" ? "Apple no permite ejecutar apps de Android en iPhone ni iPad."
                : "El navegador no puede ejecutar apps de Android."));
      }
      break;
    case "app-mac":
      formas.push(p.sistema === "linux"
        ? appAparte("darling", "Darling", "Traduce programas de Mac de terminal, sin usar macOS. Los que tienen ventanas aún casi no funcionan.", "https://github.com/darlinghq/darling/releases")
        : noPosible("Las apps de Mac necesitan macOS, y la licencia de Apple solo lo permite en aparatos de Apple."));
      break;
    case "app-ios":
      formas.push(noPosible("Las apps de iPhone solo se instalan desde la tienda de Apple y en sus aparatos."));
      break;
    case "imagen-sistema":
      // Lo que recibe cada motor: QEMU, discos e instaladores; BoxCraft, instaladores y máquinas exportadas.
      if (QEMU[p.sistema]) {
        if (!MAQUINA_EXPORTADA.test(p.nombre)) formas.push(...nativo(QEMU[p.sistema], instalados));
        if (PARA_UTM.test(p.nombre) && p.sistema === "macos" && !instalados.has("qemu")) {
          formas.push(appAparte("utm", "UTM", "App libre con ventanas y botones para crear ordenadores simulados.", "https://github.com/utmapp/UTM/releases"));
        }
        if (/\.iso$/i.test(p.nombre) || MAQUINA_EXPORTADA.test(p.nombre)) formas.push(...nativo(BOXCRAFT, instalados));
      } else if (p.sistema === "ios" && PARA_UTM.test(p.nombre)) {
        formas.push(appAparte("utm", "UTM SE", "App libre que simula un ordenador. Va lenta: sirve para sistemas ligeros o antiguos.", UTM_SE));
      } else {
        formas.push(noPosible(p.sistema === "android"
          ? "En Android StarSeed OS aún no arranca sistemas enteros: ábrelo en un ordenador con la app."
          : p.sistema === "ios" ? "En iPhone y iPad no se abre esta clase de máquina: ábrela en un ordenador con la app."
          : "El navegador no puede arrancar un sistema entero: usa la app de StarSeed OS en un ordenador."));
      }
      break;
  }

  // Un aparato propio con el sistema natal lo abre sin traducir nada. En iPhone no se puede abrir un .ipa suelto.
  const natal = SISTEMA_NATAL[clase];
  const otra = natal && natal !== "ios" ? p.capacidades?.neuronas?.find((n) => n.sistema === natal) : undefined;
  if (otra) {
    formas.push({
      motor: "otra-neurona", titulo: `En ${otra.nombre}`, estado: "en-otra-neurona",
      motivo: `Es tu aparato con ${NOMBRE[otra.sistema]}: envíale el archivo y ábrelo allí sin traducir nada.`,
    });
  }
  return formas.map((f, i) => ({ f, i })).sort((a, b) => ORDEN[a.f.estado] - ORDEN[b.f.estado] || a.i - b.i).map((x) => x.f);
}
