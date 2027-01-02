"use client";
/**
 * Gráficas de una tabla arrastrando sus columnas, con graphic-walker (Kanaries, Apache-2.0).
 * Trabaja en el aparato sobre una copia de lo que se ve: no envía datos ni cambia la tabla.
 * Pesa varios MB, así que este archivo solo se carga al abrir el panel (ver `tabla-viva.tsx`).
 */
import * as Dialog from "@radix-ui/react-dialog";
import { GraphicWalker } from "@kanaries/graphic-walker";
import { X } from "lucide-react";
import type { DatosGrafica } from "@/lib/vivo/tabla/graficas";
import { GRAFICAS_ES } from "./graficas-es";
import css from "./tabla.module.css";

const IDIOMAS = { "es-ES": GRAFICAS_ES };
// Sin el logotipo (se descarga de un servidor ajeno) ni el botón de depuración.
const BARRA = { exclude: ["kanaries", "debug"] };

export default function PanelGraficas({ titulo, datos, alCerrar }: { titulo: string; datos: DatosGrafica; alCerrar: () => void }) {
    return (
        <Dialog.Root open onOpenChange={(a) => !a && alCerrar()}>
            <Dialog.Portal>
                <Dialog.Overlay className={css.velo} />
                <Dialog.Content className={`${css.modal} ${css.modalGraficas}`} data-testid="panel-graficas">
                    <div className={css.modalCabeza}>
                        <div>
                            <Dialog.Title className={css.modalTitulo}>Gráficas de {titulo}</Dialog.Title>
                            <Dialog.Description className={css.modalDescripcion}>
                                Arrastra columnas a los ejes para dibujar. Usa las filas que ves ahora y no cambia la tabla.
                            </Dialog.Description>
                        </div>
                        <Dialog.Close className={`${css.cerrar} ss-redondo`} aria-label="Cerrar">
                            <X size={18} aria-hidden="true" />
                        </Dialog.Close>
                    </div>
                    <div className={css.lienzoGraficas}>
                        <GraphicWalker
                            data={datos.filas}
                            fields={datos.campos}
                            appearance="dark"
                            i18nLang="es-ES"
                            i18nResources={IDIOMAS}
                            toolbar={BARRA}
                        />
                    </div>
                </Dialog.Content>
            </Dialog.Portal>
        </Dialog.Root>
    );
}
