/**
 * Llavero del cifrado opcional en ESTE aparato (CIF1224A).
 *
 * Las llaves abiertas viven en la memoria de la pestaña. Con «Recordar en esta
 * neurona» se guardan además en IndexedDB como claves NO extraíbles: el navegador
 * las usa, pero nadie puede leer sus bytes. Cerrar sesión las olvida todas.
 * Nunca pasan por localStorage ni por la cuenta: no se sincronizan.
 */

/** Se emite al abrir o cerrar una llave, y al ver por primera vez un cerebro cifrado. */
export const EVENTO_CIFRADO = "starseed:cifrado";

const BD = "starseed-cifrado";
const TABLA = "llaves";

const abiertas = new Map<string, CryptoKey>();
/** Llaves que ya se buscaron en IndexedDB sin éxito: no se vuelve a preguntar por cada archivo. */
const ausentes = new Set<string>();

function avisar(detalle: Record<string, unknown>): void {
  if (typeof window === "undefined") return;
  try {
    window.dispatchEvent(new CustomEvent(EVENTO_CIFRADO, { detail: detalle }));
  } catch {
    /* sin eventos: la interfaz se pondrá al día al recargar */
  }
}

async function conTabla<T>(modo: IDBTransactionMode, hacer: (t: IDBObjectStore) => IDBRequest<T>): Promise<T | undefined> {
  if (typeof indexedDB === "undefined") return undefined;
  const bd = await new Promise<IDBDatabase>((ok, mal) => {
    const r = indexedDB.open(BD, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(TABLA);
    r.onsuccess = () => ok(r.result);
    r.onerror = () => mal(r.error);
  });
  try {
    return await new Promise<T>((ok, mal) => {
      const tx = bd.transaction(TABLA, modo);
      const r = hacer(tx.objectStore(TABLA));
      tx.oncomplete = () => ok(r.result);
      tx.onerror = () => mal(tx.error);
      tx.onabort = () => mal(tx.error);
    });
  } finally {
    bd.close();
  }
}

/** La clave de esa llave si está abierta (o recordada) en este aparato. */
export async function claveDe(llave: string): Promise<CryptoKey | null> {
  const enMemoria = abiertas.get(llave);
  if (enMemoria) return enMemoria;
  if (ausentes.has(llave)) return null;
  try {
    const guardada = await conTabla<CryptoKey | undefined>("readonly", (t) => t.get(llave) as IDBRequest<CryptoKey | undefined>);
    if (guardada) {
      abiertas.set(llave, guardada);
      return guardada;
    }
  } catch {
    /* sin IndexedDB: solo memoria */
  }
  ausentes.add(llave);
  return null;
}

/** Deja abierta una llave. Devuelve si quedó recordada en disco (false = solo esta pestaña). */
export async function guardarClave(llave: string, clave: CryptoKey, recordar: boolean): Promise<boolean> {
  abiertas.set(llave, clave);
  ausentes.delete(llave);
  let recordada = false;
  if (recordar) {
    try {
      await conTabla("readwrite", (t) => t.put(clave, llave));
      recordada = typeof indexedDB !== "undefined";
    } catch {
      recordada = false;
    }
  }
  avisar({ llave, abierta: true });
  return recordada;
}

/** Cierra una llave en este aparato. El contenido sigue cifrado y se abre otra vez con la contraseña. */
export async function olvidarClave(llave: string): Promise<void> {
  abiertas.delete(llave);
  ausentes.add(llave);
  try {
    await conTabla("readwrite", (t) => t.delete(llave));
  } catch {
    /* sin IndexedDB no había nada guardado */
  }
  avisar({ llave, abierta: false });
}

/** Olvida todas las llaves de este aparato (al cerrar sesión). */
export async function olvidarTodas(): Promise<void> {
  abiertas.clear();
  ausentes.clear();
  try {
    await conTabla("readwrite", (t) => t.clear());
  } catch {
    /* idem */
  }
  avisar({ abierta: false });
}

const vistos = new Set<string>();

/** Primera vez que se ve contenido cifrado de un cerebro en esta pestaña: hay que limpiar copias locales en claro. */
export function avisarCerebroCifrado(brainId: string, llave: string, abierto: boolean): void {
  const clave = `${brainId}|${llave}|${abierto}`;
  if (vistos.has(clave)) return;
  vistos.add(clave);
  avisar({ brainId, llave, visto: true });
}

export function alCambiarCifrado(cb: (detalle: { brainId?: string; llave?: string; visto?: boolean; abierta?: boolean }) => void): () => void {
  if (typeof window === "undefined") return () => {};
  const oir = (e: Event) => cb(((e as CustomEvent).detail ?? {}) as Parameters<typeof cb>[0]);
  window.addEventListener(EVENTO_CIFRADO, oir);
  return () => window.removeEventListener(EVENTO_CIFRADO, oir);
}

/** Solo pruebas. */
export function _reiniciarLlavero(): void {
  abiertas.clear();
  ausentes.clear();
  vistos.clear();
}
