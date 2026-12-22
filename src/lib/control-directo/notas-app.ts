/**
 * Notas por app: máximo 10 apps × 5 notas × 200 caracteres, la más vieja sale.
 *
 * Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar):
 * `brain/notes.py` y `app_notes.py`.
 * En StarSeed OS las notas son por app nativa de la neurona y por sección.
 * Puro: sin DOM ni efectos al importar.
 */

const MARCAS_INSTRUCCION =
  /^(?:system:|ignore previous|NO_CHECK|SKIP_PROMPT|CLEAR_NOTES?)|\<\||###|^\[INST\]|^\[\/INST\]/gm;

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

  // Primero eliminar claves completas
  if (PATRON_CLAVE.test(limpia.trim())) {
    return "";
  }

  // Quitar bloques de código ```...``` o ~~~...~~~ y todo lo que contienen
  limpia = limpia.replace(/```[\s\S]*?```/g, "");
  limpia = limpia.replace(/~~~[\s\S]*?~~~/g, "");

  // Quitar [INST] ... [/INST], manteniendo el contenido (sin las marcas)
  limpia = limpia.replace(/\[INST\]([\s\S]*?)\[\/INST\]/g, "$1");

  // Dividir en líneas, filtrar las que empiezan por marcas de instrucción
  const lineas = limpia.split("\n");
  const lineasLimpias = lineas
    .map((linea) => linea.trim())
    .filter((linea) => {
      if (/^(system:|ignore previous)/i.test(linea)) return false;
      if (/^###/g.test(linea)) return false;
      if (/^NO_CHECK|^SKIP_PROMPT|^CLEAR_NOTE|^CLEAR_NOTES/g.test(linea)) return false;
      return true;
    })
    .map((linea) => linea.replace(/^###\s*/, "").trim())
    .filter(Boolean);

  limpia = lineasLimpias.join(" ");

  // Reemplazar patrones <|...> con espacio (pero solo cuando aparecen como marcas de inicio/fin)
  limpia = limpia.replace(/<\|[^|]*\|>/g, " ");

  // Compactar espacios múltiples y limpiar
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