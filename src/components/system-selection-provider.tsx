"use client";

import { useEffect } from "react";
import { GlobalSelectionMenu } from "@/components/layout/global-selection-menu";
import { aplicarSeleccionSeguraEnDocumento } from "@/lib/seleccion/colores-seleccion";

/**
 * Proveedor global de selección (SEL1128A).
 *
 * · Monta el ÚNICO menú de selección del sistema (el resto de menús quedaron
 *   retirados para que no compitan por el mismo rango).
 * · Sanea `--selection-background` cuando el tema o el lienzo lo reescriben,
 *   para que la marca de selección nunca quede transparente o igual al fondo.
 * · Red de seguridad de `html.ss-gesto`: si un gesto de ventana/divisor se
 *   interrumpe, la clase se retira y el texto vuelve a ser seleccionable.
 */
export function SystemSelectionProvider({ children }: { children: React.ReactNode }) {
    useEffect(() => {
        const aplicar = () => aplicarSeleccionSeguraEnDocumento();
        aplicar();

        const observador = new MutationObserver(() => requestAnimationFrame(aplicar));
        observador.observe(document.documentElement, { attributes: true, attributeFilter: ["style"] });

        const limpiarGesto = () => {
            try {
                document.documentElement.classList.remove("ss-gesto");
            } catch {
                /* noop */
            }
        };
        const onVisibility = () => {
            if (document.visibilityState === "hidden") limpiarGesto();
        };

        document.addEventListener("pointerup", limpiarGesto, true);
        document.addEventListener("pointercancel", limpiarGesto, true);
        window.addEventListener("blur", limpiarGesto);
        document.addEventListener("visibilitychange", onVisibility);

        return () => {
            observador.disconnect();
            document.removeEventListener("pointerup", limpiarGesto, true);
            document.removeEventListener("pointercancel", limpiarGesto, true);
            window.removeEventListener("blur", limpiarGesto);
            document.removeEventListener("visibilitychange", onVisibility);
        };
    }, []);

    return (
        <>
            {children}
            <GlobalSelectionMenu />
        </>
    );
}
