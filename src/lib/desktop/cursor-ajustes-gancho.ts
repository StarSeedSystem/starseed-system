"use client";
// El gancho de React de los ajustes del cursor, aparte de cursor-ajustes.ts
// para que ese módulo (que llega a una ruta del servidor por el control remoto)
// no importe React en el servidor: next build fallaba con useSyncExternalStore.
import { useSyncExternalStore } from "react";
import {
    AJUSTES_CURSOR_VACIO,
    leerAjustesCursor,
    suscribirAjustesCursor,
    type AlmacenAjustesCursor,
} from "@/lib/desktop/cursor-ajustes";

export function useAlmacenAjustesCursor(): AlmacenAjustesCursor {
    return useSyncExternalStore(suscribirAjustesCursor, leerAjustesCursor, () => AJUSTES_CURSOR_VACIO);
}
