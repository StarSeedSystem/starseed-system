/**
 * MGX1220P1/P2 · Una preferencia de sí/no de MetaGenesis recordada en este navegador.
 * Sin almacenamiento (modo privado, cuota llena, servidor) se usa el valor por defecto y la
 * consola sigue funcionando: nunca lanza. PURO salvo `window.localStorage`; sin Node.
 */
export function leerPreferencia(clave: string, porDefecto: boolean): boolean {
    try {
        if (typeof window === "undefined") return porDefecto;
        const guardado = window.localStorage.getItem(clave);
        if (guardado === "1") return true;
        if (guardado === "0") return false;
        return porDefecto;
    } catch {
        return porDefecto;
    }
}

export function guardarPreferencia(clave: string, valor: boolean): void {
    try {
        if (typeof window === "undefined") return;
        window.localStorage.setItem(clave, valor ? "1" : "0");
    } catch {
        // Sin almacenamiento: la elección vale solo para esta visita.
    }
}
