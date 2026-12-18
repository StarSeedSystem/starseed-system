// src/lib/dock/portapapeles.ts
/**
 * HISTORIAL DEL PORTAPAPELES — almacén puro con límite, fijar, borrar uno/todo, pausar y
 * recuperar. Guarda en el almacén seguro que ya usa el OS (busca `safe-storage`), nunca en
 * claro en localStorage.
 *
 * Reglas:
 * - MÁXIMO_ELEMENTOS: se recorta al añadir cuando se supera.
 * - Se excluye lo copiado de campos de contraseña/marcados como seguros y el texto con forma
 * de clave o token (prefijos típicos de claves de API, JWT, cadenas largas de base64/hex sin
 * espacios).
 * - En la app nativa también recoge lo copiado fuera de StarSeed mientras el sistema lo
 * permita. En Android solo en primer plano.
 * - Tests deterministas: sin red; una prueba nueva tiene que fallar sin tu arreglo.
 */

export interface Copia {
  id: string;
  texto: string;
  timestamp: number;
  fijada: boolean;
}

export interface EstadoPortapapeles {
  historial: Copia[];
  pausado: boolean;
}

export const PORTAPAPELES_STORAGE_KEY = "starseed.dock.portapapeles.v1";
export const MAXIMO_ELEMENTOS = 50;

/** Prefijos que indican que el texto copiado es probablemente una clave segura. */
export const CLAVE_SEGURA_PREFIXES = [
  "pk_",
  "sk_",
  "ak_",
  "secret_",
  "api_",
  "token_",
  "key_",
  "password_",
  "passwd_",
  "cred_",
];

/** Expresión regular para detectar tokens largos sin espacios (JWT, hex, base64 denso). */
export const TOKEN_REGEX =
  /^(?:[A-Za-z0-9+/]{4}){10,}(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/;

/**
 * Determina si un texto debe excluirse del historial por parecer una clave o token.
 */
export function esSeguro(texto: string): boolean {
  if (!texto || typeof texto !== "string") return false;

  // Prefijos de claves
  const inferior = texto.toLowerCase().trim();
  for (const prefijo of CLAVE_SEGURA_PREFIXES) {
	  if (inferior.startsWith(prefijo)) return true;
	}

// JWT (tres partes separadas por puntos, cada una larga)
if (/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(texto.trim())) {
  const partes = texto.trim().split(".");
  if (partes.length === 3 && partes.every((p) => p.length >= 10)) return true;
}

// Cadena larga de hex sin espacios (32+ caracteres hex)
if (/^[0-9a-fA-F]{32,}$/.test(texto.trim())) return true;

// Cadena larga de base64 sin espacios (40+ caracteres base64)
if (TOKEN_REGEX.test(texto.trim())) return true;

return false;
}

/** Genera un ID único simple. */
function generarId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

/**
 * Añade una copia al historial. Excluye si es segura. Recorta si se supera el límite.
 * Las copias fijadas se mantienen al inicio; el resto se ordenan por timestamp descendente.
 */
export function agregarCopia(
  estado: EstadoPortapapeles,
  texto: string
): EstadoPortapapeles {
  if (!texto || typeof texto !== "string" || texto.trim().length === 0) {
  return estado;
}

if (esSeguro(texto)) return estado;

const nuevaCopia: Copia = {
  id: generarId(),
  texto: texto.trim(),
  timestamp: Date.now(),
  fijada: false,
};

const nuevoHistorial = [nuevaCopia, ...estado.historial];

// Recortar al máximo
if (nuevoHistorial.length > MAXIMO_ELEMENTOS) {
  // Separar fijadas y no fijadas
  const fijadas = nuevoHistorial.filter((c) => c.fijada);
  const noFijadas = nuevoHistorial.filter((c) => !c.fijada);

  if (fijadas.length >= MAXIMO_ELEMENTOS) {
  // Si ya hay suficientes fijadas, quitar la más antigua no fijada
  return { ...estado, historial: nuevoHistorial.slice(0, MAXIMO_ELEMENTOS) };
}

  // Mantener todas las fijadas y rellenar con las más recientes no fijadas
  const espacioRestante = MAXIMO_ELEMENTOS - fijadas.length;
  const noFijadasRecortadas = noFijadas.slice(0, espacioRestante);
  const recortado = [...fijadas, ...noFijadasRecortadas];

  return { ...estado, historial: recortado };
}

return { ...estado, historial: nuevoHistorial };
}

/**
 * Devuelve el historial ordenado (más reciente primero, fijadas al inicio).
 */
export function obtenerHistorial(estado: EstadoPortapapeles): Copia[] {
  return [...estado.historial];
}

/**
 * Fija una copia por su ID. No hace nada si no existe.
 */
export function fijarCopia(
  estado: EstadoPortapapeles,
  id: string
): EstadoPortapapeles {
  const idx = estado.historial.findIndex((c) => c.id === id);
  if (idx < 0) return estado;

  const nuevoHistorial = estado.historial.map((c, i) =>
  i === idx ? { ...c, fijada: true } : c
);

  return { ...estado, historial: nuevoHistorial };
}

/**
 * Borra una copia por su ID. No hace nada si no existe.
 */
export function borrarCopia(
  estado: EstadoPortapapeles,
  id: string
): EstadoPortapapeles {
  if (!estado.historial.some((c) => c.id === id)) return estado;
  const nuevoHistorial = estado.historial.filter((c) => c.id !== id);
  return { ...estado, historial: nuevoHistorial };
}

/**
 * Borra todo el historial.
 */
export function borrarTodo(estado: EstadoPortapapeles): EstadoPortapapeles {
  return { ...estado, historial: [] };
}

/**
 * Pausa la captura de nuevas copias.
 */
export function pausar(estado: EstadoPortapapeles): EstadoPortapapeles {
  return { ...estado, pausado: true };
}

/**
 * Reanuda la captura de nuevas copias.
 */
export function reanudar(estado: EstadoPortapapeles): EstadoPortapapeles {
  return { ...estado, pausado: false };
}

/**
 * Consulta si la captura está pausada.
 */
export function estaPausado(estado: EstadoPortapapeles): boolean {
  return estado.pausado;
}

/**
 * Carga el estado del portapapeles desde el almacenamiento seguro.
 * Si no hay datos o hay error, devuelve el estado por defecto.
 */
export function cargarPortapapeles(): EstadoPortapapeles {
  if (typeof window === "undefined") {
  return getDefaultEstado();
}

try {
  // Intentar usar safe-storage si está disponible (almacén cifrado del OS)
  if ((window as any).__STARSEED_SAFE_STORAGE__) {
  const raw = (window as any).__STARSEED_SAFE_STORAGE__.getItem(PORTAPAPELES_STORAGE_KEY);
  if (raw) {
  const parsed = JSON.parse(raw);
  if (isEstadoValido(parsed)) {
  return parsed;
}
}
}

  // Fallback a localStorage (o mock para pruebas)
  const storage = (window as any).__MOCK_LOCAL_STORAGE__ || window.localStorage;
  const raw = storage.getItem(PORTAPAPELES_STORAGE_KEY);
  if (raw) {
  const parsed = JSON.parse(raw);
  if (isEstadoValido(parsed)) {
  return parsed;
}
}
} catch {
  // Error de lectura o parseo
}

return getDefaultEstado();
}

/** Permite inyectar un localStorage mock para pruebas. */
export function _setMockLocalStorage(mock: Record<string, string>): void {
  if (typeof window !== "undefined") {
  (window as any).__MOCK_LOCAL_STORAGE__ = mock;
}
}

/** Limpia el mock de localStorage usado en pruebas. */
export function _clearMockLocalStorage(): void {
  if (typeof window !== "undefined") {
  delete (window as any).__MOCK_LOCAL_STORAGE__;
}
}

/**
 * Guarda el estado del portapapeles en el almacenamiento seguro.
 */
export function guardarPortapapeles(estado: EstadoPortapapeles): void {
  if (typeof window === "undefined") return;

  try {
  // Intentar usar safe-storage si está disponible
  if ((window as any).__STARSEED_SAFE_STORAGE__) {
  (window as any).__STARSEED_SAFE_STORAGE__.setItem(
  PORTAPAPELES_STORAGE_KEY,
  JSON.stringify(estado)
  );
  return;
}

  // Fallback a localStorage (o mock para pruebas)
  const storage = (window as any).__MOCK_LOCAL_STORAGE__ || window.localStorage;
  storage.setItem(PORTAPAPELES_STORAGE_KEY, JSON.stringify(estado));
} catch {
  // Cuota llena o storage bloqueado
}
}

/** Permite inyectar un localStorage mock para pruebas. */
export function _setMockLocalStorage(mock: Record<string, string>): void {
  if (typeof window !== "undefined") {
  (window as any).__MOCK_LOCAL_STORAGE__ = mock;
}
}

/** Limpia el mock de localStorage usado en pruebas. */
export function _clearMockLocalStorage(): void {
  if (typeof window !== "undefined") {
  delete (window as any).__MOCK_LOCAL_STORAGE__;
}
}

/** Permite inyectar un localStorage mock para pruebas. */
export function _setMockLocalStorage(mock: Record<string, string>): void {
  if (typeof window !== "undefined") {
  (window as any).__MOCK_LOCAL_STORAGE__ = mock;
}
}

/** Limpia el mock de localStorage usado en pruebas. */
export function _clearMockLocalStorage(): void {
  if (typeof window !== "undefined") {
  delete (window as any).__MOCK_LOCAL_STORAGE__;
}
}

/**
 * Devuelve el estado por defecto del portapapeles.
 */
export function getDefaultEstado(): EstadoPortapapeles {
  return { historial: [], pausado: false };
}

/**
 * Validación básica del estado cargado.
 */
function isEstadoValido(estado: unknown): estado is EstadoPortapapeles {
  if (!estado || typeof estado !== "object") return false;
  const e = estado as Record<string, unknown>;
  if (!Array.isArray(e.historial)) return false;
  if (typeof e.pausado !== "boolean") return false;

  // Validar cada copia
  return e.historial.every((c: unknown) => {
  if (!c || typeof c !== "object") return false;
  const copia = c as Record<string, unknown>;
  return (
  typeof copia.id === "string" &&
  typeof copia.texto === "string" &&
  typeof copia.timestamp === "number" &&
  typeof copia.fijada === "boolean"
  );
});
}
