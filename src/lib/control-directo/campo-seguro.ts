/**
 * Una sola regla para saber si un campo es secreto: la usa la compuerta para no escribir en él y la
 * tabla de elementos para no leer su valor (lo que lee el planificador puede ir a un proveedor de
 * fuera). Un campo es secreto por su rol o tipo (contraseña, seguro), por su `autocomplete`, por su
 * nombre (Contraseña, PIN, Clave, OTP, password, token, secreto, clave de API…) o porque su valor
 * tiene forma de clave.
 *
 * Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar):
 * `ElementContext.swift` (`isSecure`) y `safety/gate.py` (campos seguros).
 * Puro: sin DOM ni efectos al importar.
 */

import { nombresElemento } from "./gramatica";
import type { ElementoTabla } from "./gramatica-tipos";

const ROL_SEGURO = /secure|password/i;
export const AUTOCOMPLETAR_SEGURO: ReadonlySet<string> = new Set(["current-password", "new-password", "one-time-code", "cc-number", "cc-csc"]);
const NOMBRE_SECRETO =
  /(?:pass(?:word|code|phrase)|contraseña|contrasena|senha|passwort|kennwort|mot de passe|wachtwoord|hasło|пароль|密码|密碼|パスワード|비밀번호|api[\s_-]?key|secret|secreto|token|(?<![\p{L}\p{N}_])(?:pin|clave|otp|cvc|cvv)(?![\p{L}\p{N}_]))/iu;

/** Prefijos de claves conocidas (proveedores de IA y de pago, repositorios, mensajería, nube) y JWT. */
const PREFIJO_CLAVE = /^(?:(?:sk|pk|rk)[-_]|ghp_|gho_|ghs_|ghu_|github_pat_|glpat-|xox[abposr]-|AKIA[0-9A-Z]{8}|AIza[0-9A-Za-z_-]{8}|eyJ[0-9A-Za-z_-]{8,}\.)/;

/**
 * ¿Tiene el valor forma de clave? Un prefijo conocido, o una sola palabra larga (20 o más) de letras,
 * cifras y `-_+=` que mezcla letras y cifras. Un texto con espacios, un correo, una ruta o una URL no lo son.
 */
export function pareceClave(valor: unknown): boolean {
  if (typeof valor !== "string") return false;
  const v = valor.trim();
  if (v.length < 8 || /\s/.test(v)) return false;
  if (PREFIJO_CLAVE.test(v)) return true;
  if (v.length < 20 || v.includes("@") || /^[a-z][a-z0-9+.-]*:\/\//i.test(v)) return false;
  return /^[A-Za-z0-9_\-+=]+$/.test(v) && /[A-Za-z]/.test(v) && /\d/.test(v);
}

/** ¿Nombra el texto un secreto (Contraseña, PIN, Clave, token…)? */
export function nombraSecreto(texto: string): boolean {
  return NOMBRE_SECRETO.test(texto);
}

/**
 * ¿Es un campo de contraseña o secreto? Nunca se lee ni se escribe en él, en ningún destino ni
 * alcance (contrato §8). La misma regla para leer (tabla de elementos) y para escribir (compuerta).
 */
export function esCampoSeguro(el: unknown): boolean {
  if (!el || typeof el !== "object" || Array.isArray(el)) return false;
  const e = el as ElementoTabla;
  if (ROL_SEGURO.test(`${String(e.role ?? "")} ${String(e.subrole ?? "")}`)) return true;
  if (e.secure === true || e.password === true || e.isPassword === true) return true;
  if (String(e.type ?? e.inputType ?? "").toLowerCase() === "password") return true;
  const auto = String(e.autocomplete ?? "").toLowerCase().split(/\s+/);
  if (auto.some((a) => AUTOCOMPLETAR_SEGURO.has(a))) return true;
  if (nombresElemento(e).some((n) => nombraSecreto(n))) return true;
  return pareceClave(e.value);
}
