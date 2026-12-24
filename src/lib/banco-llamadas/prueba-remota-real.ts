/** PSP1224A · `PruebasRemotas` conectada a esta app. Una por página. */

import { PruebasRemotas, type FichaPrueba } from "./prueba-remota";

const CLAVE = "starseed.banco.pruebas-remotas.v1";
let unica: PruebasRemotas | null = null;

/** ¿Es esta neurona? La lista de la cuenta la conoce por su id o por el de sincronización. */
export async function soyEstaNeurona(neurona: string): Promise<boolean> {
    return (await idsPropios()).has(neurona.toLowerCase());
}

async function idsPropios(): Promise<Set<string>> {
    const [{ thisDeviceId }, { neuronDeviceSyncId }] = await Promise.all([import("@/lib/neurons/neurons"), import("@/lib/network/identidad-dispositivo")]);
    return new Set([thisDeviceId(), neuronDeviceSyncId()].filter(Boolean).map((x) => x.toLowerCase()));
}

export async function pruebasRemotas(): Promise<PruebasRemotas> {
    const ids = await idsPropios();
    unica ??= new PruebasRemotas({
        ahora: () => Date.now(),
        soyYo: (n) => ids.has(n.toLowerCase()),
        enLlamada: async () => (await import("@/lib/llamadas/store")).leerLlamadas().activa !== null,
        ejecutar: async (o) => {
            const [{ correrAqui }, { anotarLlamada }] = await Promise.all([import("./app"), import("@/lib/llamadas/voz-datos/diagnostico")]);
            const fin = await correrAqui(o);
            anotarLlamada("banco", o.destino, fin.linea ?? "");
            return fin;
        },
        leerGuardadas: () => {
            try {
                return JSON.parse(window.localStorage.getItem(CLAVE) ?? "[]") as unknown;
            } catch {
                return [];
            }
        },
        guardar: (l: FichaPrueba[]) => {
            try {
                window.localStorage.setItem(CLAVE, JSON.stringify(l));
            } catch {
                /* sin disco: vale mientras la página siga abierta */
            }
        },
    });
    return unica;
}
