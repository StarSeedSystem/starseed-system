import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { estadoSincronia, leerCommitOracle, shaPublicado } from "../sincronia-canal-servidor";

let repo = "";
let home = "";
let prod = "";
let sha1 = "";
let sha2 = "";

const git = (...args: string[]) =>
    execFileSync("git", ["-c", "user.email=t@t", "-c", "user.name=t", "-c", "commit.gpgsign=false", ...args], { cwd: repo, encoding: "utf-8" }).trim();

const medios = async () => [{ id: "cloudroom", nombre: "Cloudroom", estado: "listo", capacidad: "100 agentes", detalle: "activo" }];

beforeAll(() => {
    repo = mkdtempSync(path.join(tmpdir(), "sinc-repo-"));
    home = mkdtempSync(path.join(tmpdir(), "sinc-home-"));
    prod = path.join(home, ".starseed", "produccion");
    mkdirSync(prod, { recursive: true });
    for (const d of ["scripts/puente", "src/components/mando", "architecture"]) mkdirSync(path.join(repo, d), { recursive: true });
    git("init", "-q");
    writeFileSync(path.join(repo, "scripts/puente/a.py"), "1");
    writeFileSync(path.join(repo, "src/components/mando/a.tsx"), "1");
    writeFileSync(path.join(repo, "architecture/c.md"), "1");
    git("add", "-A");
    git("commit", "-q", "-m", "uno");
    sha1 = git("rev-parse", "HEAD");
    writeFileSync(path.join(repo, "scripts/puente/a.py"), "2");
    git("add", "-A");
    git("commit", "-q", "-m", "dos");
    sha2 = git("rev-parse", "HEAD");
    // cambio sin guardar en la pantalla
    writeFileSync(path.join(repo, "src/components/mando/a.tsx"), "sin guardar");
    // publicado = el primer commit
    writeFileSync(path.join(prod, "autopublicar-estado.json"), JSON.stringify({ fase: "publicado", sha: sha1, historial: [{ sha: "f".repeat(40), resultado: "bloqueado" }, { sha: sha1, resultado: "publicado" }] }));
    // oracle.json con datos que NUNCA deben salir
    writeFileSync(path.join(home, ".starseed", "oracle.json"), JSON.stringify({
        host: "10.0.0.5", url: "https://abc-def.trycloudflare.com/salud",
        nodo: { leido: "2026-12-12T09:00:00Z", guardian: { sha: sha1, origen: "ssh://ubuntu@10.0.0.5/repo", asunto: "http://10.0.0.5:8080" } },
        servicios: [{ nombre: "x", detalle: "en 10.0.0.5" }],
    }));
});

afterAll(() => {
    rmSync(repo, { recursive: true, force: true });
    rmSync(home, { recursive: true, force: true });
});

const fila = (r: Awaited<ReturnType<typeof estadoSincronia>>, raiz: string, servidor: string) =>
    r.raices.find((x) => x.raizId === raiz)!.servidores.find((s) => s.servidor === servidor)!;

describe("estadoSincronia con un repo git temporal", () => {
    it("Mac, GitHub y A1 salen de git y de los archivos de estado", async () => {
        const r = await estadoSincronia("general", { raizRepo: repo, home, produccion: prod, medios });
        // puente: el último commit (dos) NO está en lo publicado (uno) → atrasado, 1 commit; A1 igual
        expect(fila(r, "puente", "mac").estado).toBe("al-dia");
        expect(fila(r, "puente", "github")).toMatchObject({ estado: "atrasado", enlace: expect.stringContaining("/tree/main/scripts/puente") });
        expect(fila(r, "puente", "github").detalle).toMatch(/1 commit de esta carpeta sin publicar/);
        expect(fila(r, "puente", "oracle").estado).toBe("atrasado");
        // pantalla: cambio sin guardar → Mac atrasada; su último commit es el primero → ya publicado
        expect(fila(r, "pantalla", "mac").estado).toBe("atrasado");
        expect(fila(r, "pantalla", "mac").detalle).toMatch(/1 archivo con cambios sin guardar/);
        expect(fila(r, "pantalla", "github").estado).toBe("al-dia");
        expect(fila(r, "pantalla", "oracle").estado).toBe("al-dia");
        // contratos: no cambió después del publicado
        expect(fila(r, "contratos", "github").estado).toBe("al-dia");
        expect(fila(r, "puente", "drive").estado).toBe("sin-copia");
        expect(fila(r, "puente", "maggabox").estado).toBe("sin-copia");
        expect(r.proceso.find((p) => p.servidor === "cloudroom")).toMatchObject({ estado: "listo", usoPrevisto: expect.any(String) });
        expect(r.proceso.find((p) => p.servidor === "colab")?.estado).toBe("sin-dato");
        expect(sha2).not.toBe(sha1);
    });

    it("sin archivos de estado: sin dato, no inventa", async () => {
        const vacio = mkdtempSync(path.join(tmpdir(), "sinc-vacio-"));
        try {
            const r = await estadoSincronia("general", { raizRepo: repo, home: vacio, produccion: path.join(vacio, "p"), medios: async () => null });
            expect(fila(r, "puente", "github").estado).toBe("sin-dato");
            expect(fila(r, "puente", "oracle").estado).toBe("sin-dato");
            expect(r.proceso.every((p) => p.estado === "sin-dato")).toBe(true);
        } finally {
            rmSync(vacio, { recursive: true, force: true });
        }
    });

    it("lo que git no contesta sale «sin dato»", async () => {
        const r = await estadoSincronia("general", { raizRepo: repo, home, produccion: prod, medios, git: async () => ({ codigo: -1, salida: "" }) });
        for (const s of ["mac", "github", "oracle"]) expect(fila(r, "puente", s).estado).toBe("sin-dato");
    });

    it("nunca aparece una IP ni una URL de túnel", async () => {
        for (const canal of ["principal", "general", "audiovisual", "contactos"] as const) {
            const r = await estadoSincronia(canal, { raizRepo: repo, home, produccion: prod, medios });
            const texto = JSON.stringify(r);
            expect(texto).not.toMatch(/\b\d{1,3}(\.\d{1,3}){3}\b/);
            expect(texto).not.toMatch(/trycloudflare|ngrok|ssh:\/\/|ubuntu@/);
            expect(texto).not.toMatch(/http:\/\//);
        }
    });

    it("canal con capa: lee el manifiesto; Drive en pausa", async () => {
        writeFileSync(path.join(prod, "manifiesto-produccion-starseed.json"), JSON.stringify({
            actualizado: "2026-12-11T08:00:00+00:00", nodos: { drive: true, maggabox: true },
            items: [{ tipo: "file", en_drive: true, en_maggabox: true, en_mac: true }, { tipo: "file", en_drive: false, en_maggabox: true, en_mac: false }],
        }));
        const r = await estadoSincronia("audiovisual", { raizRepo: repo, home, produccion: prod, medios });
        expect(fila(r, "entregas", "drive")).toMatchObject({ estado: "atrasado" });
        expect(fila(r, "entregas", "drive").detalle).toMatch(/en pausa desde el 12-12/);
        expect(fila(r, "entregas", "maggabox").estado).toBe("al-dia");
        expect(fila(r, "entregas", "github").estado).toBe("sin-copia");
        expect(fila(r, "entregas", "oracle").estado).toBe("sin-dato");
        expect(r.proceso.find((p) => p.servidor === "colab")?.usoPrevisto).toBeTruthy();
    });

    it("manifiesto ausente: Drive y Maggabox sin dato", async () => {
        rmSync(path.join(prod, "manifiesto-produccion-starseed.json"));
        const r = await estadoSincronia("audiovisual", { raizRepo: repo, home, produccion: prod, medios });
        expect(fila(r, "entregas", "drive").estado).toBe("sin-dato");
        expect(fila(r, "entregas", "maggabox").estado).toBe("sin-dato");
    });

    it("usa los prefijos del canal de contactos", async () => {
        const r = await estadoSincronia("contactos", { raizRepo: repo, home, produccion: prod, medios });
        // en el repo temporal no hay archivos con esos prefijos: nada que publicar
        expect(fila(r, "alcance", "github").estado).toBe("al-dia");
        expect(fila(r, "alcance", "github").detalle).toMatch(/Ningún cambio/);
    });
});

describe("lectores de estado", () => {
    it("shaPublicado toma el último «publicado» del historial", () => {
        expect(shaPublicado({ historial: [{ sha: "abcdef1", resultado: "publicado" }, { sha: "1234567", resultado: "bloqueado" }] })).toBe("abcdef1");
        expect(shaPublicado({ fase: "bloqueado", sha: "abcdef1" })).toBeNull();
        expect(shaPublicado(null)).toBeNull();
    });
    it("leerCommitOracle solo devuelve commit y fecha", () => {
        const r = leerCommitOracle({ nodo: { leido: "2026-12-12T09:00:00Z", guardian: { sha: "abcdef1", origen: "ssh://x@1.2.3.4" } } });
        expect(r).toEqual({ sha: "abcdef1", leido: "2026-12-12T09:00:00Z" });
        expect(leerCommitOracle({ nodo: { guardian: { sha: "no-es-sha" } } }).sha).toBeNull();
    });
});
