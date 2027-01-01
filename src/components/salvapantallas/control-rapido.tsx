"use client";
/** Bloqueo automático y salvapantallas en el Centro de Control (SAL1224). */
import { MonitorPlay, Play } from "lucide-react";
import { FilaAcceso } from "@/components/layout/trinity/logic/fila-acceso";
import { FilaInterruptor } from "@/components/layout/trinity/logic/fila-interruptor";
import { cambiarTiempos, useSalva, verSalvapantallas } from "@/lib/salvapantallas/almacen";
import { TIPOS } from "@/lib/salvapantallas/config";
import { avisoTiempos } from "@/lib/salvapantallas/inactividad";
import { SelectorMinutos } from "./selector-minutos";

const LOGIC = "border-white/10 bg-white/[0.04] text-amber-50 hover:border-amber-300/30";

export function ControlRapidoPantalla({ onAjustes, onVer }: { onAjustes: () => void; /** Cierra el Centro de Control antes de mostrarlo. */ onVer: () => void }) {
    const { tiempos, diseno } = useSalva();
    const aviso = avisoTiempos(tiempos);
    return (
        <div className="space-y-2" data-testid="control-pantalla">
            <FilaInterruptor
                etiqueta="Bloqueo automático"
                descripcion={tiempos.bloqueo ? "La pantalla descansa cuando no la usas" : "La pantalla sigue encendida mientras StarSeed está a la vista"}
                marcado={tiempos.bloqueo}
                onCambio={(bloqueo) => cambiarTiempos({ bloqueo })}
                testId="interruptor-bloqueo"
            />
            {tiempos.bloqueo && (
                <SelectorMinutos etiqueta="Apagar la pantalla" valor={tiempos.apagarMin} conAparato className={LOGIC}
                    onCambio={(apagarMin) => cambiarTiempos({ apagarMin })} testId="tiempo-bloqueo" />
            )}
            <FilaInterruptor
                etiqueta="Salvapantallas"
                descripcion={TIPOS.find((t) => t.id === diseno.tipo)?.frase}
                marcado={tiempos.salvapantallas}
                onCambio={(salvapantallas) => cambiarTiempos({ salvapantallas })}
                testId="interruptor-salvapantallas"
            />
            {tiempos.salvapantallas && (
                <SelectorMinutos etiqueta="Mostrarlo tras" valor={tiempos.esperaMin} className={LOGIC}
                    onCambio={(esperaMin) => cambiarTiempos({ esperaMin })} testId="tiempo-salvapantallas" />
            )}
            {aviso && <p role="status" className="px-1 text-[11px] leading-snug text-amber-200">{aviso}</p>}
            <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,10.5rem),1fr))] gap-2">
                <FilaAcceso icono={Play} titulo="Ver ahora" onClick={() => { onVer(); verSalvapantallas(); }} testId="ver-salvapantallas" />
                <FilaAcceso icono={MonitorPlay} titulo="Personalizar" etiqueta="Personalizar el salvapantallas" onClick={onAjustes} testId="fila-salvapantallas" />
            </div>
        </div>
    );
}
