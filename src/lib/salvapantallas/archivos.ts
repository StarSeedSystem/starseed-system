"use client";
/**
 * Videos, fotos y programas del salvapantallas (SAL1224). Se guardan en IndexedDB de este aparato: no se suben a
 * ningún sitio ni viajan con la cuenta (otra neurona de la cuenta avisa de que el archivo está en otro aparato).
 */
import { useEffect, useState } from "react";
import type { MedioSalva } from "./config";

const BASE = "starseed-salvapantallas";
const TABLA = "archivos";
export const MAX_BYTES = 400 * 1024 * 1024;

function abrir(): Promise<IDBDatabase> {
    return new Promise((ok, mal) => {
        const p = indexedDB.open(BASE, 1);
        p.onupgradeneeded = () => p.result.createObjectStore(TABLA);
        p.onsuccess = () => ok(p.result);
        p.onerror = () => mal(p.error);
    });
}

async function operar<T>(modo: IDBTransactionMode, hacer: (t: IDBObjectStore) => IDBRequest<T>): Promise<T> {
    const bd = await abrir();
    try {
        return await new Promise<T>((ok, mal) => {
            const tx = bd.transaction(TABLA, modo);
            const p = hacer(tx.objectStore(TABLA));
            tx.oncomplete = () => ok(p.result);
            tx.onerror = tx.onabort = () => mal(tx.error ?? p.error);
        });
    } finally {
        bd.close();
    }
}

export async function guardarArchivo(f: File): Promise<MedioSalva> {
    if (f.size > MAX_BYTES) throw new Error("El archivo pesa más de 400 MB.");
    const id = crypto.randomUUID();
    try {
        await operar("readwrite", (t) => t.put(f, id));
    } catch {
        throw new Error("No cabe en este aparato. Libera espacio o elige uno más ligero.");
    }
    return { clase: "archivo", valor: id, nombre: f.name.slice(0, 200) };
}

export const leerArchivo = (id: string): Promise<Blob | undefined> => operar<Blob | undefined>("readonly", (t) => t.get(id));

export function borrarArchivo(id: string): void {
    void operar("readwrite", (t) => t.delete(id)).catch(() => undefined);
}

/** Dirección para pintar un medio: null mientras carga, "falta" si el archivo está en otro aparato. */
export function useDireccion(m: MedioSalva | null): string | null {
    const [url, setUrl] = useState<string | null>(null);
    const clase = m?.clase, valor = m?.valor;
    useEffect(() => {
        setUrl(null);
        if (!clase || !valor) return;
        if (clase === "enlace") { setUrl(valor); return; }
        let vivo = true, propia: string | null = null;
        leerArchivo(valor).then(
            (b) => { if (vivo) setUrl(b ? (propia = URL.createObjectURL(b)) : "falta"); },
            () => { if (vivo) setUrl("falta"); },
        );
        return () => { vivo = false; if (propia) URL.revokeObjectURL(propia); };
    }, [clase, valor]);
    return url;
}
