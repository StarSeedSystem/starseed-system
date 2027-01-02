"use client";

/** useAportaciones — el almacén de aportaciones del Hub en React, al día entre pestañas y aparatos. */
import { useCallback, useEffect, useRef, useState } from "react";
import { uidActual } from "@/lib/consumo/usuario";
import {
    actualizarAportaciones, APORTACIONES_EVENT, APORTACIONES_KEY, aportacionesVacias, leerAportaciones, type Aportaciones,
} from "./aportaciones";

const SYNC_APPLY_EVENT = "starseed:sync:apply";

export function useAportaciones() {
    const [datos, setDatos] = useState<Aportaciones>(() => aportacionesVacias());
    const uid = useRef<string | null>(null);

    useEffect(() => {
        let vivo = true;
        const releer = () => { if (vivo) setDatos(leerAportaciones(uid.current)); };
        const deOtraPestana = (e: StorageEvent) => { if (e.key === null || e.key === APORTACIONES_KEY) releer(); };
        // Primero se sabe de quién es la sesión: así nunca se pinta lo de otra cuenta.
        void uidActual().catch(() => null).then((id) => { uid.current = id; releer(); });
        window.addEventListener(APORTACIONES_EVENT, releer);
        window.addEventListener(SYNC_APPLY_EVENT, releer);
        window.addEventListener("storage", deOtraPestana);
        return () => {
            vivo = false;
            window.removeEventListener(APORTACIONES_EVENT, releer);
            window.removeEventListener(SYNC_APPLY_EVENT, releer);
            window.removeEventListener("storage", deOtraPestana);
        };
    }, []);

    const cambiar = useCallback((cambio: (a: Aportaciones) => Aportaciones) => {
        const nuevo = actualizarAportaciones(uid.current, cambio);
        setDatos(nuevo);
        return nuevo;
    }, []);

    return { datos, cambiar };
}
