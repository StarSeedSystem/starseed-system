/**
 * Notas por app: máximo 10 apps × 5 notas × 200 caracteres, la más vieja sale.
 *
 * Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar):
 * `brain/notes.py` y `app_notes.py`.
 * En StarSeed OS las notas son por app nativa de la neurona y por sección.
 * Puro: sin DOM ni efectos al importar.
 */

const MARCAS_INSTRUCCION =
  /^(?:system:|ignore previous|<\||###|NO_CHECK|SKIP_PROMPT|CLEAR_NOTES?)/m;

const PATRON_CLAVE =
  /^(?:(?:sk|pk|rk)[-_]|ghp_|gho_|ghs_|ghu_|github_pat_|glpat-|xox[abposr]-|AKIA[0-9A-Z]{8}|AIza[0-9A-Za-z_-]{8}|eyJ[0-9A-Za-z_-]{8,}\.)/i;

const NOMBRE_APLICACION_NORMALIZADA = "StarSeed OS › Documentos";

/** Almacén simple de notas por app en memoria (solo ciclo de vida de la sesión). */
type AlmacenNotas = Map<string, string[]>;

/** Añade una nota a la app. Si la app ya tiene 5 notas, descarta la más vieja.
 *  Si hay más de 10 apps, descarta la menos usada (la primera en el mapa). */
export function agregarNota(app: string, texto: string): { app: string; notas: string[] } {
  let notas = ALMACEN.get(app) ?? [];

  // Recortar a 200 caracteres
  const truncado = String(texto).slice(0, 200);

  // Añadir al final
  notas.push(truncado);

  // Si tiene más de 5, quitar la primera (la más vieja)
  if (notas.length > 5) {
    notas = notas.slice(1);
  }

  ALMACEN.set(app, notas);

  // Si hay más de 10 apps, quitar la menos usada (primera en el mapa)
  if (ALMACEN.size > 10) {
    const primeraApp = ALMACEN.keys().next().value;
    ALMACEN.delete(primeraApp as string);
  }

  return { app, notas };
}

/** Limpia una nota quitando marcas de instrucción y cadenas con forma de clave. */
export function limpiarNota(texto: string): string {
  let limpia = String(texto);

  // Dividir en líneas, filtrar las que empiezan por marcas de instrucción y unir
  const lineas = limpia.split("\n");
  const lineasLimpia = lineas.filter((linea) => {
    const trimmed = linea.trim();
    return !MARCAS_INSTRUCCION.test(trimmed);
  });
  limpia = lineasLimpia.join("\n");

  // Quitar cadenas que parecen claves (si el texto entero es una clave)
  if (PATRON_CLAVE.test(limpia)) {
    limpia = "";
  }

  // Compactar espacios múltiples y quitar espacios al inicio/final
  limpia = limpia.replace(/\s+/g, " ").trim();

  return limpia;
}

/** Construye el texto para el prompt, limpiando marcas de instrucción y claves.
 *  Devuelve el nombre de la app normalizado para StarSeed. */
export function paraPrompt(app: string): string {
  const datos = agregarNota(app, "");

  // Si no hay notas, devolver el nombre normalizado
  if (datos.notas.length === 0) {
    return NOMBRE_APLICACION_NORMALIZADA;
  }

  // Mapear notas limpias
  const notasLimpas = datos.notas.map(limpiarNota).filter(Boolean);

  if (notasLimpas.length === 0) {
    return NOMBRE_APLICACION_NORMALIZADA;
  }

  // Unir notas con separador de línea
  return notasLimpas.join(" | ");
}

// Almacén interno (módulo puro, se reinicia entre tests).
// Se exporta para que los tests puedan reiniciarlo entre casos.
export const ALMACEN: AlmacenNotas = new Map();

export type { AlmacenNotas };