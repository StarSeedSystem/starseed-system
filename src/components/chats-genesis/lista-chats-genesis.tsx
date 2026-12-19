"use client";

/**
 * Chats de Genesis · la columna de chats (GEN1113D · 2026-11-13, contrato §2.3)
 * ─────────────────────────────────────────────────────────────────────────────
 * Tres grupos: MetaGenesis (solo miembros: Dirección y los Puentes de Telegram), Genesis (mi
 * cuenta) y PoliGenesis (mis grupos y páginas con rango ≥ 2). En pantalla ancha es una columna;
 * por debajo de `lg` es UN botón con el chat actual que abre la lista completa (MenuListaMovil),
 * nunca una tira que se corte. Esconder una entrada es comodidad: quien decide es la puerta.
 *
 * GEN1114F: los nombres salen del catálogo de la Mac (`nombreDeChat`); sin catálogo se ve el nombre de
 * GEN1113 con la marca «nombre provisional» y la lista dice desde cuándo falta el catálogo. La lista
 * de móvil va en la hoja de Genesis, que deja libre el carril de los botones flotantes.
 */

import { useSyncExternalStore, type ComponentType } from "react";
import { BellRing, Bot, Building2, Code2, ListTodo, MessageSquare, MessagesSquare, Send, UserCog, Users, Users2 } from "lucide-react";

import { nombreDeChat, type CatalogoCanon } from "@/lib/chats-genesis/canon";
import type { VinculoChat } from "@/lib/chats-genesis/tipos";
import { cn } from "@/lib/utils";

import { MenuListaHoja } from "./menu-lista-hoja";

// ── Ancho de pantalla (las pruebas lo simulan con matchMedia) ────────────────

/** ¿La ventana mide al menos `minPx`? En el servidor y sin matchMedia se toma «estrecha». */
export function usePantallaAncha(minPx: number): boolean {
    const consulta = `(min-width: ${minPx}px)`;
    return useSyncExternalStore(
        (avisar) => {
            if (typeof window === "undefined" || typeof window.matchMedia !== "function") return () => {};
            const mq = window.matchMedia(consulta);
            mq.addEventListener?.("change", avisar);
            return () => mq.removeEventListener?.("change", avisar);
        },
        () => typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia(consulta).matches,
        () => false,
    );
}

export const ANCHO_LG = 1024;
export const ANCHO_SM = 640;

// ── Entradas ─────────────────────────────────────────────────────────────────

export type GrupoChats = "metagenesis" | "genesis" | "poligenesis";

export interface EntradaChat {
    id: string;
    grupo: GrupoChats;
    etiqueta: string;
    ayuda: string;
    icono: ComponentType<{ className?: string }>;
    acento: string;
    /** Subtítulo dentro del grupo («Puentes de Telegram»). */
    seccion?: string;
    /** GEN1114F: el nombre aún no lo ha publicado la Mac (es el de GEN1113). */
    provisional?: boolean;
}

export interface EntidadLista {
    id: string;
    nombre: string;
    tipo: "pagina" | "grupo";
    rango: number;
}

export interface AccesoMeta {
    miembro: boolean;
    dueno: boolean;
}

export const NOMBRE_GRUPO: Record<GrupoChats, string> = {
    metagenesis: "MetaGenesis",
    genesis: "Genesis (mi cuenta)",
    poligenesis: "PoliGenesis",
};

export const ID_DIRECCION = "direccion";
export const ID_AGENTE_GENESIS = "genesis:agente";

/** IDs de las tres entradas principales de nivel (GEN1217A). */
export const ID_GENESIS_INICIO = "genesis:inicio";
export const ID_POLIGENESIS_INICIO = "poligenesis:inicio";
export const ID_METAGENESIS_CONSOLA = "metagenesis:consola";

/**
 * Los tres puentes. GEN1114F: sin nombre aquí; el nombre es el del catálogo (`nombreDeChat` con su clave de
 * transporte) y, sin catálogo, el de GEN1113 marcado como provisional (`ALIAS_GEN1113`, de la biblioteca).
 */
export const PUENTES = [
    { puente: "hermes-avisos", ayuda: "Dirección general · enjambre, puertas y @starseed_puente_bot en Hermes", icono: Send, soloDueno: true },
    { puente: "peticiones", ayuda: "Producción audiovisual, diseño profesional, NotebookLM y promoción/contactos (@StarSeed_Design_bot)", icono: ListTodo, soloDueno: true },
    { puente: "avisos-directores", ayuda: "Solo lectura: los avisos de los directores", icono: BellRing, soloDueno: false },
] as const;

export const TEXTO_MARCA_PROVISIONAL = "nombre provisional";

export const TEXTO_SIN_META = "MetaGenesis es para cuentas con acceso; lo da un dueño en Ajustes › Accesos.";
export const TEXTO_GENESIS_VACIO = "Aún no has llevado ningún chat a Genesis. Desde Chats: menú del chat › Llevar a Genesis.";
export const TEXTO_FASE_2 = "Los bots con personalidad llegan en la fase 2.";
export const TEXTO_POLI_VACIO = "Ningún grupo ni página tiene chats de Genesis todavía.";

function enGenesis(v: VinculoChat, nivel: VinculoChat["nivel"], entidad?: string): boolean {
    return v.en.includes("genesis") && v.nivel === nivel && (entidad === undefined || v.entidad === entidad);
}

function tituloDe(v: VinculoChat): string {
    if (v.titulo && v.titulo.trim() !== "") return v.titulo;
    if (v.fuente.tipo === "telegram-sincronizado") return "Chat de Telegram";
    return "Chat de Astraura";
}

/** Id de la entrada de un vínculo: el propio id del vínculo («astraura:…», «tg:…»). */
export function idDeEntradaVinculo(v: VinculoChat): string {
    return `v:${v.id}`;
}

/** Las entradas de la lista, en orden (puro). `acceso` null = no se pudo comprobar. */
export function entradasDeLista(acceso: AccesoMeta | null, entidades: readonly EntidadLista[], vinculos: readonly VinculoChat[], catalogo: CatalogoCanon | null = null): EntradaChat[] {
    const salida: EntradaChat[] = [];

    // GEN1217A: tres entradas principales de nivel (Genesis, PoliGenesis, MetaGenesis)
    salida.push({
        id: ID_GENESIS_INICIO,
        grupo: "genesis",
        etiqueta: "Genesis (mi cuenta)",
        ayuda: "Tu cuenta: perfil, páginas, apariencia, dock, tableros y agentes.",
        icono: UserCog,
        acento: "text-emerald-300",
    });
    salida.push({
        id: ID_POLIGENESIS_INICIO,
        grupo: "poligenesis",
        etiqueta: "PoliGenesis",
        ayuda: "Los grupos y páginas que gestionas, con su rol y su modo de gobierno.",
        icono: Users2,
        acento: "text-fuchsia-300",
    });
    if (acceso?.miembro) {
        salida.push({
            id: ID_METAGENESIS_CONSOLA,
            grupo: "metagenesis",
            etiqueta: "MetaGenesis",
            ayuda: "El código del OS: olas, enjambre, publicación. Solo desarrolladores.",
            icono: Code2,
            acento: "text-violet-300",
        });
    }

    if (acceso?.miembro) {
        const dir = nombreDeChat(catalogo, "direccion");
        salida.push({ id: ID_DIRECCION, grupo: "metagenesis", etiqueta: dir.nombre, provisional: dir.provisional, ayuda: "Dirección · Todo · Conversación · Informes · Enjambre · Usos", icono: MessagesSquare, acento: "text-violet-300" });
        for (const p of PUENTES) {
            if (p.soloDueno && !acceso.dueno) continue;
            const n = nombreDeChat(catalogo, `puente:${p.puente}`);
            salida.push({ id: `puente:${p.puente}`, grupo: "metagenesis", seccion: "Puentes de Telegram", etiqueta: n.nombre, provisional: n.provisional, ayuda: p.ayuda, icono: p.icono, acento: p.soloDueno ? "text-sky-300" : "text-amber-300" });
        }
        for (const v of vinculos.filter((x) => enGenesis(x, "metagenesis"))) {
            salida.push({ id: idDeEntradaVinculo(v), grupo: "metagenesis", seccion: "Chats vinculados", etiqueta: tituloDe(v), ayuda: "Chat de Astraura vinculado a MetaGenesis", icono: MessageSquare, acento: "text-violet-200" });
        }
    }
    salida.push({ id: ID_AGENTE_GENESIS, grupo: "genesis", etiqueta: "Agente de Mi Genesis", ayuda: "Propone cambios de tu cuenta con vista previa", icono: Bot, acento: "text-emerald-300" });
    for (const v of vinculos.filter((x) => enGenesis(x, "genesis"))) {
        salida.push({ id: idDeEntradaVinculo(v), grupo: "genesis", etiqueta: tituloDe(v), ayuda: v.en.includes("chats") ? "También en Chats" : "Solo en Genesis", icono: MessageSquare, acento: "text-emerald-200" });
    }
    for (const e of entidades.filter((x) => x.rango >= 2)) {
        const n = vinculos.filter((x) => enGenesis(x, "poligenesis", e.id)).length;
        salida.push({
            id: `poli:${e.id}`,
            grupo: "poligenesis",
            etiqueta: e.nombre,
            ayuda: `${e.tipo === "grupo" ? "Grupo" : "Página"} · ${n === 0 ? "sin chats todavía" : n === 1 ? "1 chat" : `${n} chats`}`,
            icono: e.tipo === "grupo" ? Users : Building2,
            acento: "text-fuchsia-300",
        });
        for (const v of vinculos.filter((x) => enGenesis(x, "poligenesis", e.id))) {
            salida.push({ id: idDeEntradaVinculo(v), grupo: "poligenesis", etiqueta: tituloDe(v), ayuda: `Chat de ${e.nombre}`, icono: MessageSquare, acento: "text-fuchsia-200" });
        }
    }
    return salida;
}

// ── Componente ───────────────────────────────────────────────────────────────

export interface ListaChatsGenesisProps {
    acceso: AccesoMeta | null;
    /** Mientras se pregunta por el acceso (no se dice «sin acceso» antes de saberlo). */
    comprobandoAcceso: boolean;
    entidades: readonly EntidadLista[];
    vinculos: readonly VinculoChat[];
    valor: string;
    onElegir: (id: string) => void;
    onReintentarAcceso?: () => void;
    /** GEN1114F: el catálogo de nombres de la Mac (null = no hay). */
    catalogo?: CatalogoCanon | null;
    /** GEN1114F: por qué no hay catálogo y desde cuándo («Sin catálogo de la Mac desde…»), o null. */
    avisoCatalogo?: string | null;
}

/** Líneas que explican lo que falta en cada grupo (puro). */
export function avisosDeLista(p: Pick<ListaChatsGenesisProps, "acceso" | "comprobandoAcceso" | "entidades" | "vinculos">): Record<GrupoChats, string[]> {
    const meta: string[] = [];
    if (p.comprobandoAcceso) meta.push("Comprobando tu acceso a MetaGenesis…");
    else if (p.acceso === null) meta.push("No se pudo comprobar tu acceso a MetaGenesis (sin sesión o sin red).");
    else if (!p.acceso.miembro) meta.push(TEXTO_SIN_META);
    const gen = p.vinculos.some((v) => enGenesis(v, "genesis")) ? [TEXTO_FASE_2] : [TEXTO_GENESIS_VACIO, TEXTO_FASE_2];
    const poli = p.vinculos.some((v) => enGenesis(v, "poligenesis")) ? [] : [TEXTO_POLI_VACIO];
    if (p.entidades.filter((e) => e.rango >= 2).length === 0) poli.push("No colaboras ni gestionas ningún grupo o página.");
    return { metagenesis: meta, genesis: gen, poligenesis: poli };
}

const GRUPOS: GrupoChats[] = ["metagenesis", "genesis", "poligenesis"];

export function ListaChatsGenesis(props: ListaChatsGenesisProps) {
    const ancha = usePantallaAncha(ANCHO_LG);
    const entradas = entradasDeLista(props.acceso, props.entidades, props.vinculos, props.catalogo ?? null);
    const avisos = avisosDeLista(props);
    if (props.acceso?.miembro && props.avisoCatalogo) avisos.metagenesis.push(props.avisoCatalogo);
    const reintentar = !props.comprobandoAcceso && props.acceso === null && props.onReintentarAcceso;

    if (!ancha) {
        return (
            <div data-testid="lista-chats-genesis" data-modo="menu" className="flex min-w-0 shrink-0 flex-col gap-1.5">
                <MenuListaHoja
                    titulo="Chats de Genesis"
                    opciones={entradas.map((e) => ({ id: e.id, label: e.etiqueta, hint: `${e.provisional ? `(${TEXTO_MARCA_PROVISIONAL}) · ` : ""}${NOMBRE_GRUPO[e.grupo]}${e.seccion ? ` · ${e.seccion}` : ""} · ${e.ayuda}`, icon: e.icono, accent: e.acento }))}
                    valor={props.valor}
                    onCambiar={props.onElegir}
                />
                {avisos.metagenesis.length > 0 ? (
                    <p className="flex flex-wrap items-center gap-2 px-1 text-[11.5px] leading-snug text-white/50">
                        {avisos.metagenesis.join(" ")}
                        {reintentar ? <BotonReintentar onClick={props.onReintentarAcceso!} /> : null}
                    </p>
                ) : null}
            </div>
        );
    }

    return (
        <nav
            data-testid="lista-chats-genesis"
            data-modo="columna"
            aria-label="Chats de Genesis"
            className="flex w-72 shrink-0 flex-col gap-3 overflow-y-auto rounded-xl border border-white/10 bg-background/40 p-2 min-h-0"
        >
            {GRUPOS.map((g) => {
                const propias = entradas.filter((e) => e.grupo === g);
                // Sin acceso, el grupo MetaGenesis no se pinta: solo su línea.
                if (g === "metagenesis" && propias.length === 0) {
                    return (
                        <p key={g} className="flex flex-wrap items-center gap-2 px-2 text-[11.5px] leading-snug text-white/45">
                            {avisos.metagenesis.join(" ")}
                            {reintentar ? <BotonReintentar onClick={props.onReintentarAcceso!} /> : null}
                        </p>
                    );
                }
                let seccionPrevia: string | undefined;
                return (
                    <section key={g} role="group" aria-label={NOMBRE_GRUPO[g]} className="flex flex-col gap-0.5">
                        <h3 className="px-2 pb-1 text-xs font-semibold text-cyan-100">{NOMBRE_GRUPO[g]}</h3>
                        {propias.map((e) => {
                            const cabecera = e.seccion && e.seccion !== seccionPrevia ? e.seccion : null;
                            seccionPrevia = e.seccion;
                            return (
                                <div key={e.id} className="flex flex-col">
                                    {cabecera ? <h4 className="px-2 pb-0.5 pt-1.5 text-[10.5px] font-medium uppercase tracking-wide text-white/35">{cabecera}</h4> : null}
                                    <BotonEntrada entrada={e} activa={e.id === props.valor} onElegir={props.onElegir} />
                                </div>
                            );
                        })}
                                {g === "metagenesis" && props.avisoCatalogo ? (
                            <p className="px-2 pt-1 text-[11px] leading-snug text-amber-200/70">{props.avisoCatalogo}</p>
                        ) : null}
                        {g !== "metagenesis" && avisos[g].map((t) => (
                            <p key={t} className="px-2 pt-1 text-[11px] leading-snug text-white/40">{t}</p>
                        ))}
                    </section>
                );
            })}
        </nav>
    );
}

function BotonEntrada({ entrada, activa, onElegir }: { entrada: EntradaChat; activa: boolean; onElegir: (id: string) => void }) {
    const Icono = entrada.icono;
    return (
        <button
            type="button"
            aria-current={activa ? "true" : undefined}
            onClick={() => onElegir(entrada.id)}
            className={cn(
                "flex w-full min-w-0 cursor-pointer items-center gap-2.5 rounded-lg px-2 py-1.5 text-left transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/40",
                activa ? "bg-white/[0.08] text-white" : "text-white/70 hover:bg-white/[0.05] hover:text-white",
            )}
        >
            <span className="grid size-8 shrink-0 place-items-center rounded-lg border border-white/10 bg-white/[0.03]">
                <Icono className={cn("size-4", entrada.acento)} />
            </span>
            <span className="min-w-0 flex-1">
                <span className="block break-words text-[13px] font-medium leading-snug [overflow-wrap:anywhere]">{entrada.etiqueta}</span>
                {entrada.provisional ? (
                    <span data-testid="marca-provisional-lista" className="mt-0.5 inline-block rounded border border-amber-400/30 bg-amber-500/10 px-1 py-px text-[10px] leading-tight text-amber-100/90">{TEXTO_MARCA_PROVISIONAL}</span>
                ) : null}
                <span className="block break-words text-[11px] leading-snug text-white/40">{entrada.ayuda}</span>
            </span>
        </button>
    );
}

function BotonReintentar({ onClick }: { onClick: () => void }) {
    return (
        <button type="button" onClick={onClick} className="cursor-pointer rounded-md border border-white/15 px-2 py-0.5 text-[11px] text-white/70 hover:bg-white/10 hover:text-white">
            Reintentar
        </button>
    );
}
