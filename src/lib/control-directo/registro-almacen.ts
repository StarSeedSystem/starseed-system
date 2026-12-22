/** Almacén local, cifrado y borrable, del registro de sesiones. Nada sale de la neurona.
 * La clave AES-GCM no es exportable y vive en el propio almacén como `CryptoKey`.
 * Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar).
 */
import type { AjustesHistorialControl } from "./perfil";
import { leerRegistro } from "./registro";
import type { EstadoFinal } from "./sesion-turnos";

/** Guarda valores clonables (IndexedDB o un mapa). `crear` falla si la clave ya existe. */
export interface BackendRegistro {
  leer(clave: string): Promise<unknown>;
  crear(clave: string, valor: unknown): Promise<void>;
  escribir(clave: string, valor: unknown): Promise<void>;
  borrar(clave: string): Promise<void>;
  claves(): Promise<string[]>;
}

/** `estado` es `null` si la sesión no llegó a cerrarse; `bytes`, lo que ocupa cifrada. */
export type ResumenSesion = { id: string; fecha: number; estado: EstadoFinal | null; duracionMs: number; bytes: number };
export type SesionGuardada = ResumenSesion & { lineas: string[] };
export type ResultadoGuardar = { ok: true } | { ok: false; motivo: string };
/** `tope`: máximo de sesiones (100). `subtle: null`: sin WebCrypto. */
export type OpcionesAlmacen = { historial: AjustesHistorialControl; backend?: BackendRegistro; tope?: number; ahora?: () => number; subtle?: SubtleCrypto | null };
type Sellada = { iv: Uint8Array<ArrayBuffer>; datos: ArrayBuffer };
type Claro = Omit<SesionGuardada, "bytes">;
const CLAVE = "clave", SESION = "sesion:";
const aes = (iv: Uint8Array<ArrayBuffer>, k: string) => ({ name: "AES-GCM", iv, additionalData: new TextEncoder().encode(`ss-registro-v1|${k}`) });

export class AlmacenRegistro {
  private readonly backend: BackendRegistro;
  private readonly subtle: SubtleCrypto | null;
  constructor(private readonly opciones: OpcionesAlmacen) {
    this.backend = opciones.backend ?? backendIndexedDB();
    this.subtle = opciones.subtle === undefined ? (globalThis.crypto?.subtle ?? null) : opciones.subtle;
  }

  /** Cifra y guarda cada sesión que venga en las líneas de `registroDeEventos`. */
  async guardar(lineas: readonly string[]): Promise<ResultadoGuardar> {
    if (!this.opciones.historial.guardar) return { ok: false, motivo: "El historial está apagado." };
    if (!this.subtle) return { ok: false, motivo: "Sin WebCrypto no se puede cifrar: el registro no se guarda." };
    const sesiones = new Map<string, Claro>();
    for (const linea of lineas) {
      const [e] = leerRegistro(linea);
      if (!e) continue;
      const s = sesiones.get(e.sesion) ?? { id: e.sesion, fecha: e.t, estado: null, duracionMs: 0, lineas: [] };
      s.lineas.push(linea);
      s.duracionMs = e.t - s.fecha;
      if (e.ev === "run_done") s.estado = e.final;
      sesiones.set(e.sesion, s);
    }
    try {
      // Si dos guardados generan clave a la vez, solo entra la primera y ambos leen esa.
      if (!(await this.backend.leer(CLAVE))) {
        const nueva = await this.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
        await this.backend.crear(CLAVE, nueva).catch(() => {});
      }
      const clave = (await this.backend.leer(CLAVE)) as CryptoKey;
      for (const s of sesiones.values()) {
        const k = SESION + s.id;
        const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
        const datos = await this.subtle.encrypt(aes(iv, k), clave, new TextEncoder().encode(JSON.stringify(s)));
        await this.backend.escribir(k, { iv, datos } satisfies Sellada);
      }
      await this.listar();
      return { ok: true };
    } catch { return { ok: false, motivo: "No se pudo guardar el registro en esta neurona." }; }
  }

  async leer(id: string): Promise<SesionGuardada | null> {
    try {
      const sellada = (await this.backend.leer(SESION + id)) as Sellada | undefined;
      const clave = (await this.backend.leer(CLAVE)) as CryptoKey | undefined;
      if (!sellada || !clave || !this.subtle) return null;
      const claro = await this.subtle.decrypt(aes(sellada.iv, SESION + id), clave, sellada.datos);
      return { ...(JSON.parse(new TextDecoder().decode(claro)) as Claro), bytes: sellada.datos.byteLength };
    } catch { return null; }
  }

  /** Más recientes primero. De paso borra las caducadas y las que pasan del tope. */
  async listar(): Promise<ResumenSesion[]> {
    const ids = (await this.backend.claves()).filter((k) => k.startsWith(SESION)).map((k) => k.slice(SESION.length));
    const abiertas = (await Promise.all(ids.map((id) => this.leer(id)))).filter((s): s is SesionGuardada => s !== null);
    const limite = (this.opciones.ahora ?? Date.now)() - this.opciones.historial.dias * 86_400_000;
    const vivas: ResumenSesion[] = [];
    for (const [i, { lineas: _lineas, ...resumen }] of abiertas.sort((a, b) => b.fecha - a.fecha).entries()) {
      if (resumen.fecha < limite || i >= (this.opciones.tope ?? 100)) await this.borrar(resumen.id);
      else vivas.push(resumen);
    }
    return vivas;
  }

  borrar = (id: string): Promise<void> => this.backend.borrar(SESION + id);

  /** Borra las sesiones y también la clave. */
  borrarTodo = async (): Promise<void> => { for (const k of await this.backend.claves()) await this.backend.borrar(k); };
}

/** Almacén por defecto. Sin IndexedDB, cada operación falla. */
function backendIndexedDB(): BackendRegistro {
  const pedir = <T>(modo: IDBTransactionMode, orden: (s: IDBObjectStore) => IDBRequest<T>) => new Promise<T>((ok, mal) => {
    const abrir = indexedDB.open("starseed.control-directo.registro", 1);
    abrir.onupgradeneeded = () => abrir.result.createObjectStore("v");
    abrir.onerror = () => mal(abrir.error);
    abrir.onsuccess = () => {
      const tx = abrir.result.transaction("v", modo);
      const p = orden(tx.objectStore("v"));
      tx.oncomplete = () => ok(p.result);
      tx.onabort = () => mal(tx.error);
      abrir.result.close(); // Se cierra al terminar la transacción.
    };
  });
  return {
    leer: (k) => pedir("readonly", (s) => s.get(k)),
    crear: async (k, v) => void (await pedir("readwrite", (s) => s.add(v, k))),
    escribir: async (k, v) => void (await pedir("readwrite", (s) => s.put(v, k))),
    borrar: async (k) => void (await pedir("readwrite", (s) => s.delete(k))),
    claves: async () => (await pedir("readonly", (s) => s.getAllKeys())).map(String),
  };
}
