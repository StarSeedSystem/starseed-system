/*
 * terminal-cliente — la terminal entre neuronas vista desde la web (TRM1125B, parte 3).
 * Contrato: architecture/terminal-entre-neuronas.md. Espejo de native/src-tauri/src/terminal_remota.rs.
 *
 * La web NO ejecuta nada: valida la orden a la vista, pide a la app nativa `terminal_ejecutar` (la decisión
 * final y el permiso viven en Rust, apagados por defecto) y traduce los rechazos a frases claras. Las
 * contraseñas nunca viajan: aquí no hay ningún campo para ellas.
 * Puro: sin Node, sin React. El puente se inyecta.
 */

import type { Resultado } from "./tipos";

export const COMANDO_TERMINAL_EJECUTAR = "terminal_ejecutar";
export const COMANDO_TERMINAL_CANCELAR = "terminal_cancelar";
export const EVENTO_TERMINAL_STDOUT = "terminal:stdout";
export const EVENTO_TERMINAL_STDERR = "terminal:stderr";

/** Mismos topes por defecto que `LimitesTerminal::default()` en Rust. */
export const ORDEN_MAX_CHARS = 8_000;
export const TIEMPO_MAX_DEFECTO_MS = 30_000;
export const SALIDA_MAX_DEFECTO_BYTES = 100_000;

export type NivelTerminal = "usuario" | "administrador";

/** Lo que devuelve Rust (`TerminalRemotaResultado`). */
export interface ResultadoTerminal {
  stdout: string;
  stderr: string;
  code: number | null;
  success: boolean;
  truncada: boolean;
  tiempo_agotado: boolean;
}

/** Línea de salida en vivo (evento `terminal:stdout` o `terminal:stderr`). */
export interface LineaTerminal {
  orden: string;
  linea: string;
}

export interface OpcionesTerminal {
  nivel?: NivelTerminal;
  tiempo_max_ms?: number;
  salida_max_bytes?: number;
}

type Llamar = <T>(cmd: string, args?: Record<string, unknown>) => Promise<Resultado<T>>;

/** Motivo por el que la orden no se envía, o null si cabe. Rust vuelve a decidir: esto solo evita un viaje inútil. */
export function motivoOrdenInvalida(orden: string): string | null {
  if (orden.trim().length === 0) return "La orden está vacía.";
  if (orden.length > ORDEN_MAX_CHARS) return `La orden pasa de ${ORDEN_MAX_CHARS} caracteres.`;
  return null;
}

/** Quita los topes inválidos (no positivos o no finitos): Rust usa su defecto. */
function topeValido(n: number | undefined): number | undefined {
  return typeof n === "number" && Number.isFinite(n) && n > 0 ? Math.floor(n) : undefined;
}

/** Parámetros exactos que espera `TerminalEjecutarParams`. */
export function paramsEjecutar(orden: string, op: OpcionesTerminal = {}): Record<string, unknown> {
  const params: Record<string, unknown> = { orden, nivel: op.nivel ?? "usuario" };
  const t = topeValido(op.tiempo_max_ms);
  const s = topeValido(op.salida_max_bytes);
  if (t !== undefined) params.tiempo_max_ms = t;
  if (s !== undefined) params.salida_max_bytes = s;
  return { params };
}

/** Frase para una persona a partir del error de Rust. Nunca enseña códigos sueltos. */
export function fraseTerminal(motivo: string | null | undefined): string {
  const m = String(motivo ?? "");
  if (/^no-aplica/.test(m)) return "Esta terminal solo funciona desde la ventana principal de la app nativa.";
  if (/^ocupado/.test(m)) return "Ya hay una orden ejecutándose en este aparato. Espera o pulsa «Terminar».";
  if (/^nivel inválido/.test(m)) return "El nivel de terminal no es válido: usa «usuario» o «administrador».";
  if (/acceso:sin-concesion/.test(m)) return "Este aparato no ha dado «acceso al equipo»: su dueño debe encenderlo en él.";
  return m.length > 0 ? m : "La terminal no respondió.";
}

/** Ejecuta una orden en el aparato. Nunca lanza; valida antes de molestar a la app. */
export async function ejecutarTerminal(
  llamar: Llamar,
  orden: string,
  op: OpcionesTerminal = {},
): Promise<Resultado<ResultadoTerminal>> {
  const invalida = motivoOrdenInvalida(orden);
  if (invalida) return { ok: false, motivo: invalida };
  const r = await llamar<ResultadoTerminal>(COMANDO_TERMINAL_EJECUTAR, paramsEjecutar(orden, op));
  return r.ok ? r : { ok: false, motivo: fraseTerminal(r.motivo) };
}

/** «Terminar»: corta la orden en curso. */
export function cancelarTerminal(llamar: Llamar): Promise<Resultado<null>> {
  return llamar<null>(COMANDO_TERMINAL_CANCELAR);
}

/** Resumen de una línea para el registro legible. */
export function resumenResultado(r: ResultadoTerminal): string {
  if (r.tiempo_agotado) return "Se cortó por tiempo agotado.";
  const fin = r.success ? "terminó bien" : `terminó con código ${r.code ?? "desconocido"}`;
  return r.truncada ? `${fin}; la salida se recortó.` : `${fin}.`;
}

export const TIEMPO_MAX_DEFECTO_MS = 30_000;
export const SALIDA_MAX_DEFECTO_BYTES = 100_000;

export type NivelTerminal = "usuario" | "administrador";

export type tipoClaseOrden =
  | "borrar"
  | "sistema"
  | "credenciales"
  | "mensajes"
  | "instalar"
  | "opaca";

export type tipoDecisionTerminal = {
  permite: boolean;
  clases: tipoClaseOrden[];
  motivo: string | null;
  nivel_requerido: NivelTerminal;
};

const BORRAR: readonly string[] = [
  "rm", "rmdir", "unlink", "shred", "srm", "del", "erase", "rd", "dd", "truncate",
  "wipefs", "format", "trash", "remove-item", "clear-content", "diskpart",
];
const SISTEMA: readonly string[] = [
  "sudo", "su", "doas", "runas", "defaults", "systemsetup", "networksetup", "scutil",
  "pmset", "launchctl", "csrutil", "spctl", "nvram", "tccutil", "kextload", "kmutil",
  "softwareupdate", "crontab", "chmod", "chown", "chflags", "chattr", "xattr", "sysctl",
  "reg", "regedit", "netsh", "sc", "bcdedit", "schtasks", "setx", "systemctl", "service",
  "ufw", "iptables", "nft", "firewall-cmd", "mount", "umount", "shutdown", "reboot",
  "halt", "poweroff", "kill", "killall", "pkill", "taskkill", "dscl", "profiles",
  "set-executionpolicy", "set-itemproperty", "new-itemproperty", "stop-process",
  "gsettings", "dconf", "visudo", "usermod", "useradd", "userdel", "passwd",
];
const CREDENCIALES_ORDENES: readonly string[] = [
  "security", "ssh-keygen", "ssh-add", "gpg", "gpg2", "keytool", "cmdkey", "pass",
  "keyring", "secret-tool",
];
const CREDENCIALES_RUTAS: readonly string[] = [
  ".ssh", "id_rsa", "id_ed25519", "id_ecdsa", ".gnupg", ".aws", ".azure", ".kube",
  ".docker/config", ".netrc", ".npmrc", ".pypirc", ".git-credentials", ".env",
  "keychain", "credentials", "password", "passwd", "shadow", "token", "secret",
  "cookies", "login data", "wallet", ".hermes", ".starseed/env", ".oci", "1password",
  "bitwarden", "keepass",
];
const MENSAJES: readonly string[] = [
  "mail", "mailx", "sendmail", "msmtp", "ssh", "scp", "sftp", "rsync", "nc", "ncat",
  "netcat", "socat", "telnet", "ftp", "tftp", "smbclient", "gh", "send-mailmessage",
  "invoke-webrequest", "invoke-restmethod", "iwr", "irm",
];
const INSTALAR: readonly string[] = [
  "brew", "port", "apt", "apt-get", "dpkg", "dnf", "yum", "rpm", "pacman", "zypper",
  "snap", "flatpak", "installer", "msiexec", "winget", "choco", "scoop", "add-appxpackage",
  "pkgutil",
];
const OPACA: readonly string[] = [
  "eval", "exec", "source", "iex", "invoke-expression", "osascript", "xargs", "sh",
  "bash", "zsh", "fish", "dash", "ksh", "cmd", "powershell", "pwsh",
];
const INTERPRETES: readonly string[] = [
  "python", "python3", "python2", "node", "deno", "bun", "perl", "ruby", "php", "lua",
  "osascript", "powershell", "pwsh",
];

function extraerPalabras(orden: string): string[] {
  const separadores = /[ \t\n\r]+|[;&|(){}`<>]/g;
  const palabras: string[] = [];
  for (const crudo of orden.split(separadores)) {
    const limpiado = crudo.trim().replace(/^["']|['"]$/g, "").replace(/[$<>&]/g, "").toLowerCase();
    if (limpiado.isEmpty()) continue;
    const base = limpiado.split(/[\\/]/).pop()?.replace(/\.exe$/i, "") ?? limpiado;
    if (base) palabras.push(base);
  }
  return palabras;
}

function sobrescribeArchivo(orden: string): boolean {
  const b = orden;
  for (let i = 0; i < b.length; i++) {
    if (b[i] === ">") {
      const antes = i > 0 ? b[i - 1] : " ";
      const despues = b[i + 1] ?? " ";
      if (despues === ">") { i += 2; continue; }
      if (antes === ">" || antes === "&" || /[0-9]/.test(antes) || despues === "&") { i++; continue; }
      const resto = b.slice(i + 1).trimStart();
      const destino = resto.split(/[\s;|&]/)[0];
      if (destino && destino !== "/dev/null" && !/^nul$/i.test(destino)) return true;
    }
  }
  return false;
}

export function clasificarOrdenTerminal(orden: string): tipoClaseOrden[] {
  const minus = orden.toLowerCase();
  const palabras = extraerPalabras(orden);
  const tiene = (lista: readonly string[]) => palabras.some(p => lista.includes(p));
  const clases = new Set<tipoClaseOrden>();

  if (tiene(BORRAR)
    || palabras.some(p => p.startsWith("mkfs") || p.startsWith("newfs"))
    || (palabras.some(p => p === "diskutil") && minus.includes("erase"))
    || (palabras.some(p => p === "find") && minus.includes("-delete"))
    || (palabras.some(p => p === "git") && (minus.includes("clean") || minus.includes("reset --hard")))
    || sobrescribeArchivo(orden)) {
    clases.add("borrar");
  }

  if (tiene(SISTEMA)) clases.add("sistema");

  if (tiene(CREDENCIALES_ORDENES) || CREDENCIALES_RUTAS.some(r => minus.includes(r))) {
    clases.add("credenciales");
  }

  const crudas = orden.split(/\s+/);
  const curlEnvia = palabras.some(p => p === "curl")
    && crudas.some(p => ["-d", "--data", "--data-binary", "--data-raw", "--data-urlencode", "-F", "--form", "-T", "--upload-file", "--json"].includes(p)
      || p.startsWith("--data") || p.startsWith("-d"))
    || (palabras.some(p => p === "curl")
      && (minus.includes("-x post") || minus.includes("-x put") || minus.includes("-xpost")
        || minus.includes("--request post") || minus.includes("-x delete")));
  const wgetEnvia = palabras.some(p => p === "wget") && minus.includes("--post");
  const gitEnvia = palabras.some(p => p === "git")
    && palabras.some(p => p === "push" || p === "send-email");

  if (tiene(MENSAJES) || curlEnvia || wgetEnvia || gitEnvia) {
    clases.add("mensajes");
  }

  const gestorInstala = (gestor: string, verbos: readonly string[]) => {
    return palabras.some((par, i) => par === gestor && verbos.includes(palabras[i + 1] ?? ""))
      || (palabras.includes(gestor) && (palabras.includes("-g") || palabras.includes("--global")) && gestor.endsWith("npm"));
  };
  const descargaYEjecuta = (minus.includes("curl") || minus.includes("wget") || minus.includes("iwr"))
    && palabras.some(p => OPACA.includes(p) && p !== "xargs");

  if (tiene(INSTALAR)
    || gestorInstala("pip", ["install"])
    || gestorInstala("pip3", ["install"])
    || gestorInstala("npm", ["install", "i", "add", "ci"])
    || gestorInstala("pnpm", ["install", "i", "add"])
    || gestorInstala("yarn", ["add", "install"])
    || gestorInstala("cargo", ["install"])
    || gestorInstala("gem", ["install"])
    || gestorInstala("go", ["install"])
    || (palabras.some(p => p === "hdiutil") && minus.includes("attach"))
    || (palabras.some(p => p === "open") && (minus.includes(".pkg") || minus.includes(".dmg") || minus.includes(".app")))
    || (palabras.some(p => p === "start-process") && minus.includes(".exe"))
    || descargaYEjecuta) {
    clases.add("instalar");
  }

  const interpreteEnLinea = palabras.some((par, i) => {
    return i + 1 < palabras.length && INTERPRETES.includes(par)
      && ["-c", "-e", "--eval", "-command", "-encodedcommand", "-enc", "-ec", "-p", "-"].includes(palabras[i + 1]);
  });

  if (tiene(OPACA)
    || interpreteEnLinea
    || orden.includes("`")
    || orden.includes("$(")
    || minus.includes("base64 -d")
    || minus.includes("base64 --decode")
    || minus.includes("frombase64string")) {
    clases.add("opaca");
  }

  return Array.from(clases).sort();
}

export function decidirOrdenTerminal(orden: string, nivel: NivelTerminal): tipoDecisionTerminal {
  if (orden.trim() === "" || orden.length > ORDEN_MAX_CHARS) {
    return {
      permite: false,
      clases: [],
      motivo: orden.trim() === "" ? "La orden está vacía." : `La orden pasa de ${ORDEN_MAX_CHARS} caracteres.`,
      nivel_requerido: "usuario",
    };
  }

  const clases = clasificarOrdenTerminal(orden);

  if (nivel === "usuario") {
    if (clases.length === 0) {
      return {
        permite: true,
        clases,
        motivo: null,
        nivel_requerido: "usuario",
      };
    }
    return {
      permite: false,
      clases,
      motivo: clases.map(c => `· ${textoClase(c)}`).join("\n"),
      nivel_requerido: "administrador",
    };
  }

  return {
    permite: true,
    clases,
    motivo: null,
    nivel_requerido: "administrador",
  };
}

const textoClase = (clase: tipoClaseOrden): string => {
  const textos: Record<tipoClaseOrden, string> = {
    borrar: "borra o sobrescribe datos",
    sistema: "cambia ajustes del sistema, permisos o procesos (o pide privilegios)",
    credenciales: "toca contraseñas, claves o credenciales",
    mensajes: "envía datos o mensajes fuera de este aparato",
    instalar: "instala software",
    opaca: "construye o descifra otra orden al ejecutarse: no se puede saber de antemano qué hará",
  };
  return textos[clase];
};
