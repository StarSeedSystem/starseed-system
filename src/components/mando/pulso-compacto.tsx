"use client";

/**
 * MGX1220P2 · Piezas del pulso compacto de MetaGenesis.
 *   · `usePulsoCompacto`: compacto por defecto, recordado en este navegador.
 *   · `BotonVerMedidores`: «Ver los N medidores» ⇄ «Ver solo los avisos».
 *   · `FamiliaPulso`: una familia de pastillas. Desplegada pinta lo mismo que antes; compacta,
 *     solo lo que está en aviso, en peligro o abierto, y «N van bien».
 * Lógica pura en `@/lib/mando/pulso-compacto`.
 */
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Eye, EyeOff } from "lucide-react";
import { CLAVE_PULSO_COMPACTO, repartirFamilia, textoResumenFamilia, textoVerTodos } from "@/lib/mando/pulso-compacto";
import { guardarPreferencia, leerPreferencia } from "@/lib/mando/preferencia-local";

export function usePulsoCompacto(): [boolean, () => void] {
    const [compacto, setCompacto] = useState(true);
    useEffect(() => {
        setCompacto(leerPreferencia(CLAVE_PULSO_COMPACTO, true));
    }, []);
    const alternar = useCallback(() => {
        setCompacto((antes) => {
            const ahora = !antes;
            guardarPreferencia(CLAVE_PULSO_COMPACTO, ahora);
            return ahora;
        });
    }, []);
    return [compacto, alternar];
}

export function BotonVerMedidores({
    compacto,
    total,
    alAlternar,
    controla,
}: {
    compacto: boolean;
    total: number;
    alAlternar: () => void;
    controla?: string;
}) {
    const Icono = compacto ? Eye : EyeOff;
    return (
        <button
            type="button"
            onClick={alAlternar}
            aria-expanded={!compacto}
            aria-controls={controla}
            data-testid="boton-ver-medidores"
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-sky-400/30 bg-sky-500/10 px-2.5 py-1 text-[11px] font-medium text-sky-100 transition-colors duration-200 hover:bg-sky-500/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300/80"
        >
            <Icono className="h-3.5 w-3.5" aria-hidden />
            {compacto ? textoVerTodos(total) : "Ver solo los avisos"}
        </button>
    );
}

export interface PastillaDeFamilia {
    /** La `key` de siempre (el título de la pastilla). */
    llave: string;
    tono?: string;
    abierto?: boolean;
    cargando?: boolean;
    nodo: ReactNode;
}

export function FamiliaPulso({
    id,
    titulo,
    items,
    extra,
    accion,
    panel,
    compacto,
}: {
    id: string;
    titulo: string;
    items: readonly PastillaDeFamilia[];
    /** Una pastilla con medida propia (IDEs): en compacto solo se ve si está abierta. */
    extra?: { nodo: ReactNode; abierto: boolean };
    /** Botón de la cabecera de la familia (p. ej. «Releer créditos»). */
    accion?: ReactNode;
    /** El detalle de la pastilla abierta, debajo de su familia. */
    panel?: ReactNode;
    compacto: boolean;
}) {
    const { visibles, bien, midiendo } = repartirFamilia(items, compacto);
    const conExtra = Boolean(extra) && (!compacto || Boolean(extra?.abierto));
    const resumen = compacto ? textoResumenFamilia(bien, midiendo) : "";
    return (
        <section aria-label={titulo} data-familia={id} className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between gap-2 px-0.5">
                <div className="flex items-center gap-2">
                    <h3 className="text-[10px] font-semibold uppercase tracking-[0.18em] text-white/45">{titulo}</h3>
                    {resumen ? (
                        <span data-testid={`pulso-bien-${id}`} className="text-[10px] text-emerald-200/80">
                            {resumen}
                        </span>
                    ) : null}
                </div>
                {accion}
            </div>
            {visibles.length > 0 || conExtra ? (
                <ul className="grid grid-cols-2 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                    {visibles.map((m) => (
                        <li key={m.llave}>{m.nodo}</li>
                    ))}
                    {conExtra ? <li>{extra?.nodo}</li> : null}
                </ul>
            ) : null}
            {panel ?? null}
        </section>
    );
}
