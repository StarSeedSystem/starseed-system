"use client";

/**
 * MGX1220P1 · Franja plegable «Dirección ahora» (aprobada por Maggasukha el 20-12).
 * ─────────────────────────────────────────────────────────────────────────────
 * Reúne arriba de MetaGenesis lo que dirige ahora mismo: «MetaGenesis autónoma» (va fuera de la
 * puerta remota: funciona sin la Mac), «Reactivar directores» y el «Chat de la dirección» (son de
 * la consola, `CentroMando`, y necesitan su conexión). Para no mover su lógica, la consola los
 * pinta en la franja por un portal (`EnFranjaDireccion`); sin franja salen donde siempre.
 *
 * Abierta la primera vez y recordada después. Plegar OCULTA (`hidden`), nunca desmonta: el chat
 * sigue recibiendo mensajes y la autónoma sigue sondeando.
 * Plan: architecture/metagenesis-rediseno-1220.md §4.
 */
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ChevronDown } from "lucide-react";
import { guardarPreferencia, leerPreferencia } from "@/lib/mando/preferencia-local";

export const CLAVE_FRANJA_DIRECCION = "starseed.metagenesis.franja-direccion";

type LugarFranja = "reactivador" | "chat";
type Destinos = Record<LugarFranja, HTMLElement | null>;
type Registro = (lugar: LugarFranja, nodo: HTMLElement | null) => void;

const ContextoDestinos = createContext<Destinos | null>(null);
const ContextoRegistro = createContext<Registro | null>(null);

/** Envuelve la página: la franja y la consola comparten dónde se pinta cada pieza. */
export function ProveedorFranjaDireccion({ children }: { children: ReactNode }) {
    const [destinos, setDestinos] = useState<Destinos>({ reactivador: null, chat: null });
    const [registrar] = useState<Registro>(() => (lugar: LugarFranja, nodo: HTMLElement | null) =>
        setDestinos((d) => (d[lugar] === nodo ? d : { ...d, [lugar]: nodo })),
    );
    return (
        <ContextoRegistro.Provider value={registrar}>
            <ContextoDestinos.Provider value={destinos}>{children}</ContextoDestinos.Provider>
        </ContextoRegistro.Provider>
    );
}

/**
 * Lo que la consola manda a la franja. Sin proveedor (otros usos, pruebas) se pinta en su sitio;
 * con proveedor, dentro de la franja en cuanto esta existe.
 */
export function EnFranjaDireccion({ lugar, children }: { lugar: LugarFranja; children: ReactNode }) {
    const destinos = useContext(ContextoDestinos);
    if (!destinos) return <>{children}</>;
    const destino = destinos[lugar];
    return destino ? createPortal(children, destino) : null;
}

export function FranjaDireccionAhora({ children }: { children: ReactNode }) {
    const registrar = useContext(ContextoRegistro);
    const [abierta, setAbierta] = useState(true);
    useEffect(() => {
        setAbierta(leerPreferencia(CLAVE_FRANJA_DIRECCION, true));
    }, []);
    const alternar = () =>
        setAbierta((antes) => {
            guardarPreferencia(CLAVE_FRANJA_DIRECCION, !antes);
            return !antes;
        });
    const accion = abierta ? "Plegar" : "Desplegar";
    return (
        <section
            aria-labelledby="franja-direccion-titulo"
            data-testid="franja-direccion"
            className="mb-5 rounded-2xl border border-sky-400/20 bg-[#0A0F1D]/80 shadow-lg"
        >
            <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5">
                <div>
                    <h2 id="franja-direccion-titulo" className="text-sm font-semibold text-sky-100">
                        Dirección ahora
                    </h2>
                    <p className="text-[11px] text-slate-400">
                        MetaGenesis autónoma, reactivar directores y el chat de la dirección.
                    </p>
                </div>
                <button
                    type="button"
                    onClick={alternar}
                    aria-expanded={abierta}
                    aria-controls="franja-direccion-contenido"
                    aria-label={`${accion} «Dirección ahora»`}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-sky-400/30 bg-sky-500/10 px-2.5 py-1 text-[11px] font-medium text-sky-100 transition-colors duration-200 hover:bg-sky-500/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300/80"
                >
                    <ChevronDown
                        className={`h-3.5 w-3.5 transition-transform duration-200 ${abierta ? "rotate-180" : ""}`}
                        aria-hidden
                    />
                    {accion}
                </button>
            </div>
            <div id="franja-direccion-contenido" hidden={!abierta} className="space-y-4 px-4 pb-4">
                {children}
                <div ref={registrar ? (n) => registrar("reactivador", n) : undefined} />
                <div ref={registrar ? (n) => registrar("chat", n) : undefined} />
            </div>
        </section>
    );
}
