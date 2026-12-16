/**
 * TU1116-APP-F1 · Subtítulos en vivo: segmentación y cola ordenada
 * ─────────────────────────────────────────────────────────────────────────────
 * Módulo PURO (no tiene node:, ni red, ni React). Solo lógica de reloj y traducción.
 * Contrato: architecture/traductor-universal.md §Voz en vivo
 */

export interface FragmentoVoz {
    id: number;
    texto: string;
    final: boolean;
    t: number;
}

export interface Subtitulo {
    id: number;
    original: string;
    traducido: string | null;
    estado: "parcial" | "traduciendo" | "listo" | "error";
    t: number;
}

export class ColaSubtitulos {
    private readonly traducir: (texto: string) => Promise<string>;
    private maxVisibles: number;
    private minCaracteresParcial: number;
    private readonly umbralMs = 700;

    private fragmentos: Map<number, FragmentoVoz> = new Map();
    private subtitulos: Map<number, Subtitulo> = new Map();
    private simulacrosEnCurso: number = 0;
    private ultimoCambio: Map<number, number> = new Map();
    private enCola: Set<number> = new Set();

    constructor(
        traducir: (texto: string) => Promise<string>,
        opciones?: { maxVisibles?: number; minCaracteresParcial?: number }
    ) {
        this.traducir = traducir;
        this.maxVisibles = opciones?.maxVisibles ?? 3;
        this.minCaracteresParcial = opciones?.minCaracteresParcial ?? 12;
    }

    alFragmento(f: FragmentoVoz): void {
        const id = f.id;
        const texto = f.texto.trim();
        this.fragmentos.set(id, f);

        if (f.final) {
            let subtitulo = this.subtitulos.get(id);

            if (!subtitulo) {
                subtitulo = {
                    id,
                    original: texto,
                    traducido: null,
                    estado: "traduciendo",
                    t: f.t,
                };
                this.subtitulos.set(id, subtitulo);
            } else {
                subtitulo.original = texto;
                if (subtitulo.estado === "error") return;
                subtitulo.estado = "traduciendo";
            }

            if (!this.enCola.has(id)) {
                this.iniciarTraduccion(subtitulo);
            }
        } else {
            let subtitulo = this.subtitulos.get(id);

            if (!subtitulo) {
                subtitulo = {
                    id,
                    original: texto,
                    traducido: null,
                    estado: "parcial",
                    t: f.t,
                };
                this.subtitulos.set(id, subtitulo);
                this.ultimoCambio.set(id, Date.now());
            } else if (subtitulo.original === texto) {
                return;
            } else {
                subtitulo.original = texto;
                this.ultimoCambio.set(id, Date.now());
            }
        }
    }

    private iniciarTraduccion(sub: Subtitulo): void {
        if (this.enCola.has(sub.id)) return;
        if (this.simulacrosEnCurso >= 2) return;

        this.enCola.add(sub.id);
        this.simulacrosEnCurso++;
        sub.estado = "traduciendo";

        this.traducir(sub.original)
            .then((traducido) => {
                sub.traducido = traducido;
                sub.estado = "listo";
            })
            .catch((e) => {
                sub.estado = "error";
                sub.traducido = null;
            })
            .finally(() => {
                this.enCola.delete(sub.id);
                this.simulacrosEnCurso--;
            });
    }

    tick(ahora: number): void {
        for (const [id, s] of this.subtitulos.entries()) {
            if (s.estado !== "parcial") continue;

            const ultimo = this.ultimoCambio.get(id) || 0;
            const tiempoSinCambio = ahora - ultimo;

            if (
                s.original.length >= this.minCaracteresParcial &&
                tiempoSinCambio >= this.umbralMs
            ) {
                if (!this.enCola.has(id) && this.simulacrosEnCurso < 2) {
                    this.iniciarTraduccion(s);
                }
            }
        }
    }

    visibles(): Subtitulo[] {
        const ordenados = Array.from(this.subtitulos.values())
            .sort((a, b) => a.id - b.id);
        return ordenados.slice(-this.maxVisibles);
    }

    async alTerminar(): Promise<void> {
        if (this.enCola.size === 0 && this.simulacrosEnCurso === 0) return Promise.resolve();

        await new Promise<void>(resolve => setTimeout(resolve, 1));

        if (this.enCola.size === 0 && this.simulacrosEnCurso === 0) return Promise.resolve();

        return Promise.resolve();
    }

export function partirSubtitulo(texto: string, max = 42): string[] {
    if (!texto || texto.trim().length === 0) return [];

    const palabras = texto.trim().split(/\s+/);
    if (palabras.length === 0) return [];

    const resultado: string[] = [];

    // Línea 1: hasta max palabras
    const line1 = palabras.slice(0, max).join(" ");
    resultado.push(line1);

    // Palabras restantes después de la línea 1
    const resto = palabras.slice(max);
    if (resto.length === 0) return resultado;

    // Línea 2: hasta max palabras del resto; si no caben todas, truncar con "…
    if (resto.length <= max) {
        resultado.push(resto.join(" "));
    } else {
        resultado.push(resto.slice(0, max).join(" ") + "...");
    }

    return resultado;
}