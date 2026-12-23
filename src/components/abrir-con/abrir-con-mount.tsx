"use client";

/**
 * ABR1223 · Montaje global de «Abrir con StarSeed OS»: cuando el sistema entrega un archivo (botón derecho, «Abrir con»,
 * «Compartir»), lleva a la ventana que lo enseña. No lee ni sube nada; sin archivos esperando, no hace nada.
 */
import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { abrirConNativo } from "@/lib/abrir-con/nativo";
import { escucharPwa, recogerDeLaApp } from "@/lib/abrir-con/entrada";
import { RUTA_ABRIR_CON } from "@/lib/abrir-con/logica";

export function AbrirConMount(): null {
    const router = useRouter();
    const ruta = usePathname();
    const enVentana = ruta === RUTA_ABRIR_CON;

    useEffect(() => {
        let vivo = true;
        let soltar = () => {};
        const abrir = () => {
            if (vivo && !enVentana) router.push(RUTA_ABRIR_CON);
        };
        const mirar = () => void recogerDeLaApp().then((n) => n > 0 && abrir());
        escucharPwa(abrir);
        const n = abrirConNativo();
        if (n.disponible) {
            mirar();
            void n.alLlegar(mirar).then((f) => (vivo ? (soltar = f) : f()));
        }
        // En el móvil la app puede volver del fondo sin que el evento llegara a la página.
        const alVolver = () => {
            if (n.disponible && document.visibilityState === "visible") mirar();
        };
        document.addEventListener("visibilitychange", alVolver);
        return () => {
            vivo = false;
            soltar();
            document.removeEventListener("visibilitychange", alVolver);
        };
    }, [router, enVentana]);
    return null;
}

export default AbrirConMount;
