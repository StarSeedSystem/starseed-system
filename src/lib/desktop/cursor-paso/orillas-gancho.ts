"use client";
// El gancho de React de las orillas, aparte de orillas.ts para que ese módulo
// (que recibir.ts lleva a una ruta del servidor) no importe React en el servidor.
import { useSyncExternalStore } from "react";
import { ORILLAS_VACIAS, leerOrillas, suscribirOrillas, type AlmacenOrillas } from "./orillas";

export function useOrillas(): AlmacenOrillas {
    return useSyncExternalStore(suscribirOrillas, leerOrillas, () => ORILLAS_VACIAS);
}
