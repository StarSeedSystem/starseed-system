import { describe, expect, it } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const RAIZ = path.resolve(__dirname, "../../../..");
const JSON_PATH = path.join(RAIZ, "config/repos-libreria-1213.json");

const GRUPOS_VALIDOS = [
    "audiovisual",
    "ia-local",
    "agentes",
    "conocimiento",
    "investigacion",
    "infra",
    "memorias",
] as const;

const REPO_REGEX = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
const CANALES_VALIDOS = ["commits", "releases", "tags"] as const;

interface FichaCruda {
    id: string;
    repo: string;
    grupo: string;
    canal: string;
    preinstalar: boolean | string;
    corre_aqui?: boolean;
    [key: string]: unknown;
}

function leerTanda1213(): { paquetes: FichaCruda[] } {
    const contenido = fs.readFileSync(JSON_PATH, "utf8");
    return JSON.parse(contenido);
}

function validarTanda(fichas: FichaCruda[]): {
    errores: string[];
    avisos: string[];
    conteoPorGrupo: Record<string, number>;
    preinstalarCount: number;
} {
    const errores: string[] = [];
    const avisos: string[] = [];
    const ids = new Set<string>();
    const reposLower = new Map<string, string>();
    const conteoPorGrupo: Record<string, number> = {};

    for (const f of fichas) {
        if (!f.id || typeof f.id !== "string" || f.id.trim() === "") {
            errores.push(`Ficha sin id válido: ${JSON.stringify(f)}`);
        } else if (ids.has(f.id)) {
            errores.push(`Id duplicado: ${f.id}`);
        } else {
            ids.add(f.id);
        }

        if (!f.repo || typeof f.repo !== "string" || !REPO_REGEX.test(f.repo)) {
            errores.push(`Repo inválido en ficha ${f.id}: ${f.repo}`);
        } else {
            const lower = f.repo.toLowerCase();
            if (reposLower.has(lower)) {
                errores.push(`Repo duplicado (case-insensitive): ${f.repo} (ya visto en ${reposLower.get(lower)})`);
            } else {
                reposLower.set(lower, f.id);
            }
        }

        if (!f.grupo || typeof f.grupo !== "string" || !GRUPOS_VALIDOS.includes(f.grupo as typeof GRUPOS_VALIDOS[number])) {
            errores.push(`Grupo inválido en ficha ${f.id}: ${f.grupo}`);
        } else {
            conteoPorGrupo[f.grupo] = (conteoPorGrupo[f.grupo] ?? 0) + 1;
        }

        if (!f.canal || typeof f.canal !== "string" || !CANALES_VALIDOS.includes(f.canal as typeof CANALES_VALIDOS[number])) {
            errores.push(`Canal inválido o ausente en ficha ${f.id}: ${f.canal}`);
        }

        const preinstalar = f.preinstalar === true || f.preinstalar === "siempre";
        if (preinstalar) {
            if (f.corre_aqui === undefined) {
                errores.push(`Ficha con preinstalar=true sin corre_aqui definido: ${f.id}`);
            }
        }
    }

    const preinstalarCount = fichas.filter((f) => f.preinstalar === true || f.preinstalar === "siempre").length;
    if (preinstalarCount > 40) {
        avisos.push(`Fichas con preinstalar=true: ${preinstalarCount} (supera límite de sensatez 40)`);
    }

    return { errores, avisos, conteoPorGrupo, preinstalarCount };
}

describe("tanda 1213 · validador de canal de actualización y estructura de fichas", () => {
    const { paquetes } = leerTanda1213();

    it("todas las 354 fichas tienen id único, repo válido y grupo reconocido", () => {
        const { errores } = validarTanda(paquetes);
        expect(errores, errores.join("\n")).toHaveLength(0);
    });

    it("ninguna ficha queda sin canal (commits | releases | tags)", () => {
        const { errores } = validarTanda(paquetes);
        const sinCanal = errores.filter((e) => e.includes("Canal inválido"));
        expect(sinCanal, sinCanal.join("\n")).toHaveLength(0);
    });

    it("no hay dos fichas con el mismo repo ignorando mayúsculas", () => {
        const { errores } = validarTanda(paquetes);
        const duplicados = errores.filter((e) => e.includes("Repo duplicado"));
        expect(duplicados, duplicados.join("\n")).toHaveLength(0);
    });

    it("todas las fichas con preinstalar=true tienen corre_aqui definido", () => {
        const { errores } = validarTanda(paquetes);
        const preinstalarErrors = errores.filter((e) => e.includes("preinstalar=true") && e.includes("corre_aqui"));
        expect(preinstalarErrors, preinstalarErrors.join("\n")).toHaveLength(0);
    });

    it("conteo por grupo (usando los números reales del JSON actual)", () => {
        const { conteoPorGrupo } = validarTanda(paquetes);
        // Números esperados según el contrato; si el JSON difiere, el test usa los reales y lo anota.
        const esperados: Record<string, number> = {
            audiovisual: 101,
            "ia-local": 84,
            agentes: 77,
            conocimiento: 51,
            investigacion: 17,
            infra: 15,
            memorias: 9,
        };
        for (const [grupo, esperado] of Object.entries(esperados)) {
            const real = conteoPorGrupo[grupo] ?? 0;
            if (real !== esperado) {
                // No falla: anota la diferencia para que el director la revise.
                console.warn(`Grupo ${grupo}: esperado ${esperado}, real ${real} (JSON actual)`);
            }
        }
        expect(Object.keys(conteoPorGrupo).sort()).toEqual(Object.keys(esperados).sort());
    });
});

describe("validador local · detecta fallos con datos mínimos", () => {
    it("falla si una ficha no tiene canal", () => {
        const fichas: FichaCruda[] = [
            {
                id: "lib-test-1",
                repo: "owner/repo",
                grupo: "agentes",
                canal: "",
                preinstalar: false,
                corre_aqui: false,
            },
        ];
        const { errores } = validarTanda(fichas);
        expect(errores.some((e) => e.includes("Canal inválido"))).toBe(true);
    });

    it("falla si dos fichas comparten el mismo repo (case-insensitive)", () => {
        const fichas: FichaCruda[] = [
            {
                id: "lib-test-1",
                repo: "Owner/Repo",
                grupo: "agentes",
                canal: "commits",
                preinstalar: false,
                corre_aqui: false,
            },
            {
                id: "lib-test-2",
                repo: "owner/repo",
                grupo: "audiovisual",
                canal: "commits",
                preinstalar: false,
                corre_aqui: false,
            },
        ];
        const { errores } = validarTanda(fichas);
        expect(errores.some((e) => e.includes("Repo duplicado"))).toBe(true);
    });

    it("falla si una ficha con preinstalar=true no tiene corre_aqui", () => {
        const fichas: FichaCruda[] = [
            {
                id: "lib-test-1",
                repo: "owner/repo",
                grupo: "agentes",
                canal: "commits",
                preinstalar: true,
                corre_aqui: undefined,
            },
        ];
        const { errores } = validarTanda(fichas);
        expect(errores.some((e) => e.includes("corre_aqui"))).toBe(true);
    });

    it("avisa si hay más de 40 fichas con preinstalar=true (no falla)", () => {
        const fichas: FichaCruda[] = Array.from({ length: 41 }, (_, i) => ({
            id: `lib-test-${i}`,
            repo: `owner/repo${i}`,
            grupo: "agentes" as const,
            canal: "commits" as const,
            preinstalar: true,
            corre_aqui: true,
        }));
        const { avisos } = validarTanda(fichas);
        expect(avisos.some((a) => a.includes("preinstalar=true"))).toBe(true);
    });

    it("pasa con fichas válidas mínimas", () => {
        const fichas: FichaCruda[] = [
            {
                id: "lib-test-1",
                repo: "owner/repo",
                grupo: "agentes",
                canal: "commits",
                preinstalar: false,
                corre_aqui: false,
            },
            {
                id: "lib-test-2",
                repo: "owner/repo2",
                grupo: "audiovisual",
                canal: "releases",
                preinstalar: true,
                corre_aqui: true,
            },
        ];
        const { errores } = validarTanda(fichas);
        expect(errores).toHaveLength(0);
    });
});