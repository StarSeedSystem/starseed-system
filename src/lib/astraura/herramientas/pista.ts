/**
 * Reúne las herramientas de verdad (secciones del OS, red propia, Biblioteca y MetaGenesis) y pregunta a las
 * capas pequeñas cuál pide la frase. Todo se carga a demanda y cualquier fallo devuelve "": el turno sigue igual.
 */
import { elegirHerramienta, HERRAMIENTAS_RED, navegar, pistaParaPrompt, type HerramientaOs, type Motor } from "./elegir";

/** El servidor de IA de esta neurona pregunta a su Laya y, si no está, a la de otro nodo de la persona. */
const PUERTAS = ["http://127.0.0.1:4480/v1/systemone", "http://127.0.0.1:4483/v1/systemone"];

export const conLaya = (pedir: typeof fetch = fetch): Motor => async (frase, opciones) => {
    const { puntoDecision, conOpciones } = await import("@/lib/astraura/laya/puntos-decision");
    const { construirPeticion } = await import("@/lib/jev/decisiones");
    const punto = puntoDecision("reflejo.herramienta");
    if (!punto) return null;
    const preguntas = conOpciones(punto, "herramienta", Object.fromEntries(opciones.map((h) => [h.id, h.para])));
    const cuerpo = JSON.stringify(construirPeticion(frase, preguntas));
    for (const url of PUERTAS) {
        try {
            const r = await pedir(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: cuerpo });
            if (!r.ok) continue;
            const d = (await r.json())?.answers?.herramienta;
            if (typeof d?.choice === "string" && typeof d.answer_confidence === "number") return { id: d.choice, confianza: d.answer_confidence };
        } catch { /* la siguiente puerta */ }
    }
    return null;
};

const conNeedle: Motor = async (frase, opciones) => {
    const { decidirConNeedle } = await import("@/lib/astraura/needle3-client");
    const d = await decidirConNeedle("local", frase, opciones.map((h) => ({ name: h.id, description: h.para, parameters: { type: "object" as const, properties: {} } })));
    const id = d.ok ? d.llamadas?.[0]?.nombre : undefined;
    return id && typeof d.confianza === "number" ? { id, confianza: d.confianza } : null;
};

export async function reunirHerramientas(): Promise<HerramientaOs[]> {
    const [acciones, biblioteca, temas] = await Promise.all([
        import("@/lib/aurora/actions").catch(() => null),
        import("@/lib/library/packages").catch(() => null),
        import("@/lib/mando/metagenesis-temas").catch(() => null),
    ]);
    const os = (acciones?.OS_ROUTES ?? []).map((r): HerramientaOs => ({ id: `os-${r.path.slice(1).replace(/\W+/g, "-")}`, nombre: r.label, para: `Abrir la sección ${r.label}`, claves: r.keys, directiva: navegar(r.path), origen: "os" }));
    const metagenesis = (temas?.SECCIONES_METAGENESIS ?? []).map((s): HerramientaOs => ({ id: `mg-${s.id}`, nombre: `MetaGenesis ${s.etiqueta}`, para: `Abrir ${s.etiqueta} en MetaGenesis`, claves: [`${s.etiqueta} de MetaGenesis`], directiva: navegar(`/metagenesis?pestana=${s.id}`), origen: "metagenesis" }));
    let paquetes: HerramientaOs[] = [];
    try {
        paquetes = (biblioteca?.allPackages() ?? []).filter((p) => !p.comingSoon).map((p) => {
            const ruta = typeof p.payload?.route === "string" && p.payload.route.startsWith("/") ? p.payload.route : `/library?q=${encodeURIComponent(p.name)}`;
            return { id: `bib-${p.id}`, nombre: p.name, para: p.description.slice(0, 140), claves: [], directiva: navegar(ruta), origen: "biblioteca" as const };
        });
    } catch { /* sin Biblioteca en este medio */ }
    return [...HERRAMIENTAS_RED, ...os, ...metagenesis, ...paquetes];
}

let reunidas: { t: number; lista: HerramientaOs[] } | null = null;

export async function pistaHerramientas(frase: string): Promise<string> {
    if (typeof window === "undefined" || !frase.trim()) return "";
    try {
        if (!reunidas || Date.now() - reunidas.t > 60_000) reunidas = { t: Date.now(), lista: await reunirHerramientas() };
        return pistaParaPrompt(await elegirHerramienta(frase, reunidas.lista, { needle: conNeedle, laya: conLaya() }));
    } catch {
        return "";
    }
}
