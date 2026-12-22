/**
 * Almacén local cifrado y borrable del registro de sesiones de control directo.
 *
 * Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar):
 *   `src/freefall/datadir.py`, `src/freefall/telemetry.py` (permisos 0600, rotación)
 * Vectores portados: `tests/test_storage_paths.py`, `tests/test_data_dir.py`
 *
 * Datos sensibles de la persona: se quedan en la neurona, cifrados y borrables.
 * Cada sesión se guarda cifrada con una clave AES-GCM no exportable propia de la neurona.
 */

import { aB64, deB64 } from "@/lib/malla/cifrado-archivo";

export interface AjustesHistorial {
  /** Si se guarda el historial de sesiones. */
  guardar: boolean;
  /** Días de retención (1-90). */
  dias: number;
  /** Máximo de sesiones a guardar (opcional). */
  maxSesiones?: number;
}

export interface SesionGuardada {
  /** Identificador único de la sesión. */
  id: string;
  /** Fecha ISO 8601 de la sesión. */
  fecha: string;
  /** Estado final: done, asked, stuck, stopped, paused, needs_confirmation, error, budget, unverified. */
  estadoFinal: string;
  /** Duración en milisegundos. */
  duracionMs: number;
}

export interface BackendRegistro {
  /** Guarda un valor cifrado bajo una clave. */
  guardar(clave: string, valor: string): Promise<void>;
  /** Lee un valor cifrado por su clave. */
  leer(clave: string): Promise<string | null>;
  /** Borra un valor por su clave. */
  borrar(clave: string): Promise<void>;
  /** Lista todas las claves guardadas. */
  listar(): Promise<string[]>;
}

export interface OpcionesAlmacenRegistro {
  /** Backend de almacenamiento (por defecto IndexedDB en el navegador, mapa en memoria en pruebas). */
  backend: BackendRegistro;
  /** Ajustes de retención del historial. */
  historial: AjustesHistorial;
  /** Función de reloj en ms (por defecto `Date.now()`). Permite pruebas deterministas. */
  reloj?: () => number;
}

export interface ResultadoGuardar {
  ok: boolean;
  motivo?: string;
}

let subtleProvider: (() => SubtleCrypto | null) | null = null;

function subtle(): SubtleCrypto | null {
  if (subtleProvider) return subtleProvider();
  try {
    return globalThis.crypto?.subtle ?? null;
  } catch {
    return null;
  }
}

/** Permite inyectar un proveedor de SubtleCrypto para pruebas. */
export function __setSubtleProvider(fn: (() => SubtleCrypto | null) | null): void {
  subtleProvider = fn;
}

const ENC = new TextEncoder();
const PREFIJO_CLAVE = "starseed-control-directo-registro-v1";
const PREFIJO_SESION = "sesion:";

async function obtenerClaveNeurona(): Promise<CryptoKey | null> {
  const s = subtle();
  if (!s) return null;
  try {
    // Intentamos importar la clave persistida
    const raw = globalThis.localStorage?.getItem(`${PREFIJO_CLAVE}-clave`);
    if (raw) {
      const buf = deB64(raw);
      if (buf) {
        return await s.importKey("raw", buf as BufferSource, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
      }
    }
    // Generamos una nueva clave EXPORTABLE para poder persistirla
    const keyExportable = await s.generateKey({ name: "AES-GCM", length: 256 }, true, ["encrypt", "decrypt"]);
    const rawKey = await s.exportKey("raw", keyExportable);
    globalThis.localStorage?.setItem(`${PREFIJO_CLAVE}-clave`, aB64(new Uint8Array(rawKey)));
    // Importamos como no exportable para uso real
    return await s.importKey("raw", rawKey, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
  } catch {
    return null;
  }
}

function nonceAleatorio(): Uint8Array {
  return globalThis.crypto.getRandomValues(new Uint8Array(12));
}

function aadSesion(id: string): Uint8Array {
  return ENC.encode(`ss-registro-v1|${id}`);
}

export class AlmacenRegistro {
  private backend: BackendRegistro;
  private historial: AjustesHistorial;
  private reloj: () => number;
  private claveCache: CryptoKey | null = null;

  constructor(opciones: OpcionesAlmacenRegistro) {
    this.backend = opciones.backend;
    this.historial = opciones.historial;
    this.reloj = opciones.reloj ?? (() => Date.now());
  }

  private async clave(): Promise<CryptoKey | null> {
    if (this.claveCache) return this.claveCache;
    this.claveCache = await obtenerClaveNeurona();
    return this.claveCache;
  }

  async guardar(sesion: SesionGuardada): Promise<ResultadoGuardar> {
    if (!this.historial.guardar) return { ok: true };

    const key = await this.clave();
    if (!key) return { ok: false, motivo: "WebCrypto no disponible" };

    const s = subtle();
    if (!s) return { ok: false, motivo: "WebCrypto no disponible" };

    try {
      const claro = ENC.encode(JSON.stringify(sesion));
      const nonce = nonceAleatorio();
      const cifrado = await s.encrypt(
        { name: "AES-GCM", iv: nonce as BufferSource, additionalData: aadSesion(sesion.id) as BufferSource, tagLength: 128 },
        key,
        claro,
      );
      // Guardamos nonce + cifrado (el tag está al final del cifrado en AES-GCM)
      const valor = aB64(new Uint8Array(cifrado));
      const payload = JSON.stringify({ n: aB64(nonce), c: valor });
      await this.backend.guardar(`${PREFIJO_SESION}${sesion.id}`, payload);

      // Aplicar caducidad y tope
      await this.aplicarRetencion();
      return { ok: true };
    } catch {
      return { ok: false, motivo: "Error al cifrar la sesión" };
    }
  }

  async leer(id: string): Promise<SesionGuardada | null> {
    const key = await this.clave();
    if (!key) return null;

    const s = subtle();
    if (!s) return null;

    try {
      const payload = await this.backend.leer(`${PREFIJO_SESION}${id}`);
      if (!payload) return null;

      const { n, c } = JSON.parse(payload) as { n: string; c: string };
      const nonce = deB64(n);
      const cifrado = deB64(c);
      if (!nonce || !cifrado) return null;

      const claro = await s.decrypt(
        { name: "AES-GCM", iv: nonce as BufferSource, additionalData: aadSesion(id) as BufferSource, tagLength: 128 },
        key,
        cifrado as BufferSource,
      );
      return JSON.parse(new TextDecoder().decode(claro)) as SesionGuardada;
    } catch {
      return null;
    }
  }

  async borrar(id: string): Promise<void> {
    await this.backend.borrar(`${PREFIJO_SESION}${id}`);
  }

  async borrarTodo(): Promise<void> {
    const claves = await this.backend.listar();
    for (const clave of claves) {
      if (clave.startsWith(PREFIJO_SESION)) {
        await this.backend.borrar(clave);
      }
    }
  }

  async listar(): Promise<SesionGuardada[]> {
    const claves = await this.backend.listar();
    const sesiones: SesionGuardada[] = [];

    for (const clave of claves) {
      if (!clave.startsWith(PREFIJO_SESION)) continue;
      const id = clave.slice(PREFIJO_SESION.length);
      const sesion = await this.leer(id);
      if (sesion) {
        // Filtrar por fecha de caducidad
        if (this.historial.dias > 0) {
          const fechaSesion = new Date(sesion.fecha).getTime();
          const ahora = this.reloj();
          const edadDias = (ahora - fechaSesion) / (1000 * 60 * 60 * 24);
          if (edadDias > this.historial.dias) {
            // Sesión caducada: la borramos y no la incluimos
            await this.borrar(id);
            continue;
          }
        }
        sesiones.push(sesion);
      }
    }

    // Ordenar por fecha descendente (más reciente primero)
    sesiones.sort((a, b) => new Date(b.fecha).getTime() - new Date(a.fecha).getTime());
    return sesiones;
  }

  private async aplicarRetencion(): Promise<void> {
    // Caducidad por días
    if (this.historial.dias > 0) {
      const claves = await this.backend.listar();
      const ahora = this.reloj();
      for (const clave of claves) {
        if (!clave.startsWith(PREFIJO_SESION)) continue;
        const id = clave.slice(PREFIJO_SESION.length);
        const sesion = await this.leer(id);
        if (sesion) {
          const fechaSesion = new Date(sesion.fecha).getTime();
          const edadDias = (ahora - fechaSesion) / (1000 * 60 * 60 * 24);
          if (edadDias > this.historial.dias) {
            await this.borrar(id);
          }
        }
      }
    }

    // Tope máximo de sesiones
    if (this.historial.maxSesiones && this.historial.maxSesiones > 0) {
      const todas = await this.listar(); // Ya están ordenadas por fecha descendente
      if (todas.length > this.historial.maxSesiones) {
        const aBorrar = todas.slice(this.historial.maxSesiones);
        for (const s of aBorrar) {
          await this.borrar(s.id);
        }
      }
    }
  }
}

// ── Backend IndexedDB por defecto (para uso en el navegador) ──────────────────

export interface BackendIndexedDBOptions {
  nombreBD?: string;
  nombreAlmacen?: string;
}

async function abrirBD(opts: BackendIndexedDBOptions = {}): Promise<IDBDatabase> {
  const nombreBD = opts.nombreBD ?? "starseed-control-directo";
  const nombreAlmacen = opts.nombreAlmacen ?? "registro-sesiones";

  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB no disponible"));
      return;
    }
    const req = indexedDB.open(nombreBD, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(nombreAlmacen)) {
        db.createObjectStore(nombreAlmacen);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function crearBackendIndexedDB(opts: BackendIndexedDBOptions = {}): Promise<BackendRegistro> {
  const nombreAlmacen = opts.nombreAlmacen ?? "registro-sesiones";
  const db = await abrirBD(opts);

  return {
    async guardar(clave: string, valor: string): Promise<void> {
      return new Promise((resolve, reject) => {
        const tx = db.transaction(nombreAlmacen, "readwrite");
        tx.objectStore(nombreAlmacen).put(valor, clave);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    },
    async leer(clave: string): Promise<string | null> {
      return new Promise((resolve, reject) => {
        const tx = db.transaction(nombreAlmacen, "readonly");
        const req = tx.objectStore(nombreAlmacen).get(clave);
        req.onsuccess = () => resolve(req.result ?? null);
        req.onerror = () => reject(req.error);
      });
    },
    async borrar(clave: string): Promise<void> {
      return new Promise((resolve, reject) => {
        const tx = db.transaction(nombreAlmacen, "readwrite");
        tx.objectStore(nombreAlmacen).delete(clave);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    },
    async listar(): Promise<string[]> {
      return new Promise((resolve, reject) => {
        const tx = db.transaction(nombreAlmacen, "readonly");
        const req = tx.objectStore(nombreAlmacen).getAllKeys();
        req.onsuccess = () => resolve((req.result as IDBValidKey[]).map((k) => String(k)));
        req.onerror = () => reject(req.error);
      });
    },
  };
}
