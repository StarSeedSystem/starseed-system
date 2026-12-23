"use client";

/**
 * ABR1223 · «Abrir con StarSeed OS» en el menú del sistema: dónde está y, donde se puede, el interruptor para quitarlo.
 * Solo en la app instalada. Dice lo que la app midió, no lo que debería haber.
 */
import { useEffect, useState } from "react";
import { MousePointerClick } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { abrirConNativo, type EstadoAbrirCon } from "@/lib/abrir-con/nativo";
import { dondeAparece } from "@/lib/abrir-con/logica";

export function AjusteMenuSistema() {
    const [e, setE] = useState<EstadoAbrirCon | null>(null);
    const [aviso, setAviso] = useState<string | null>(null);
    const [cambiando, setCambiando] = useState(false);

    useEffect(() => {
        let vivo = true;
        const n = abrirConNativo();
        if (n.disponible) void n.estado().then((r) => vivo && r.ok && setE(r.valor));
        return () => {
            vivo = false;
        };
    }, []);
    if (!e) return null;

    const cambiar = async (activo: boolean) => {
        setCambiando(true);
        const r = await abrirConNativo().menu(activo);
        if (r.ok) setE(r.valor);
        setAviso(r.ok ? null : r.motivo);
        setCambiando(false);
    };
    return (
        <section className="flex flex-col gap-2 rounded-2xl border border-white/10 bg-white/[0.03] p-4 text-sm" data-testid="ajuste-abrir-con">
            <div className="flex items-start gap-3">
                <MousePointerClick className="mt-0.5 h-4 w-4 shrink-0 text-[#39FF14]" aria-hidden />
                <div className="min-w-0 flex-1">
                    <h3 className="font-medium text-white">«Abrir con StarSeed OS» en este aparato</h3>
                    <p className="text-xs text-white/60">{e.puesto ? dondeAparece(e.plataforma) : e.activo ? "Todavía no está puesto." : "Lo quitaste del menú."}</p>
                </div>
                {e.configurable && <Switch checked={e.activo} disabled={cambiando} onCheckedChange={(v) => void cambiar(v)} aria-label="Mostrar «Abrir con StarSeed OS» al hacer clic derecho" className="cursor-pointer" />}
            </div>
            {(aviso || e.motivo) && <p className="text-xs text-amber-200">{aviso ?? e.motivo}</p>}
        </section>
    );
}
