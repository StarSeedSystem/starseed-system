import { createHash } from "node:crypto";

export interface HuellaCopia {
  entradas: number;
  bytes: number;
  shas: string[];
  raiz: string;
}

export interface ResultadoVerificacion {
  ok: boolean;
  raiz?: string;
  motivo?: string;
}

export interface PlanAlivio {
  permitido: boolean;
  ruta: string;
  motivo?: string;
}

const SHA256_HEX_REGEX = /^[a-f0-9]{64}$/i;

function validarShas(shas: string[]): void {
  for (const sha of shas) {
    if (!SHA256_HEX_REGEX.test(sha)) {
      throw new Error(`SHA-256 inválido: ${sha}`);
    }
  }
}

function calcularRaiz(shas: string[]): string {
  if (shas.length === 0) {
    return "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855";
  }
  const ordenadas = [...shas].sort();
  const concatenado = ordenadas.join("");
  return createHash("sha256").update(concatenado).digest("hex");
}

export function huellaDeCopia(entrada: { entradas: number; bytes: number; shas: string[] }): HuellaCopia {
  validarShas(entrada.shas);
  if (entrada.entradas !== entrada.shas.length) {
    throw new Error("entradas no coincide con longitud de shas");
  }
  if (entrada.bytes < 0 || entrada.entradas < 0) {
    throw new Error("valores negativos no permitidos");
  }
  const raiz = calcularRaiz(entrada.shas);
  return {
    entradas: entrada.entradas,
    bytes: entrada.bytes,
    shas: [...entrada.shas].sort(),
    raiz,
  };
}

export function copiaVerificada(
  huella: HuellaCopia,
  lecturaShas: string[],
): ResultadoVerificacion {
  validarShas(lecturaShas);
  if (lecturaShas.length !== huella.entradas) {
    return { ok: false, motivo: "entradas-distintas" };
  }
  const raizLectura = calcularRaiz(lecturaShas);
  if (raizLectura !== huella.raiz) {
    return { ok: false, motivo: "raiz-distinta" };
  }
  return { ok: true, raiz: huella.raiz };
}

const EXTENSIONES_SECRETOS = [".env", ".key", ".pem", ".p12", ".pfx", ".crt", ".cer"];
const PATRONES_PROHIBIDOS = [
  "/.git/",
  "/.git$",
  "/memoria/",
  "/memory/",
  "/.starseed/memoria",
  "/worktrees/",
  "/.git/worktrees/",
];

function normalizarRuta(ruta: string): string {
  const partes = ruta.split("/").filter((p) => p !== "" && p !== ".");
  const resueltas: string[] = [];
  for (const parte of partes) {
    if (parte === "..") {
      resueltas.pop();
    } else {
      resueltas.push(parte);
    }
  }
  return "/" + resueltas.join("/");
}

function estaEnListaBlanca(ruta: string, listaBlanca: string[]): boolean {
  const normalizada = normalizarRuta(ruta);
  return listaBlanca.some((prefijo) => normalizada === prefijo || normalizada.startsWith(prefijo + "/"));
}

function esSecreto(ruta: string): boolean {
  const normalizada = normalizarRuta(ruta).toLowerCase();
  const nombreArchivo = normalizada.split("/").pop() ?? "";
  if (nombreArchivo.startsWith(".env")) return true;
  return EXTENSIONES_SECRETOS.some((ext) => normalizada.endsWith(ext));
}

function esPatronProhibido(ruta: string): boolean {
  const normalizada = normalizarRuta(ruta);
  return PATRONES_PROHIBIDOS.some((patron) => normalizada.includes(patron));
}

export function planAlivio(ruta: string, listaBlanca: string[]): PlanAlivio {
  if (!estaEnListaBlanca(ruta, listaBlanca)) {
    return { permitido: false, ruta, motivo: "ruta-prohibida" };
  }
  if (esSecreto(ruta)) {
    return { permitido: false, ruta, motivo: "secreto" };
  }
  if (esPatronProhibido(ruta)) {
    return { permitido: false, ruta, motivo: "patron-prohibido" };
  }
  return { permitido: true, ruta };
}