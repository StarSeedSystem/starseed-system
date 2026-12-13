import { describe, expect, it } from "vitest";
import {
    decidirDrive, decidirGithub, decidirMac, decidirMaggabox, decidirOracle, filasProceso, resumirManifiesto,
    sanearTexto, sinCopiaAqui, usoPrevisto, type MedidaRepo,
} from "../sincronia-canal";

const commit = { sha: "a".repeat(40), fecha: "2026-12-12T10:00:00+01:00" };

describe("decidirMac", () => {
    it("al día sin cambios pendientes", () => {
        const f = decidirMac({ ultimoCommit: commit, cambiosSinGuardar: 0 });
        expect(f.estado).toBe("al-dia");
        expect(f.cuando).toBe(commit.fecha);
    });
    it("atrasado con cambios sin guardar", () => {
        const f = decidirMac({ ultimoCommit: commit, cambiosSinGuardar: 2 });
        expect(f.estado).toBe("atrasado");
        expect(f.detalle).toMatch(/2 archivos con cambios sin guardar/);
    });
    it("sin dato si no se pudo leer nada", () => {
        expect(decidirMac({ ultimoCommit: null, cambiosSinGuardar: null }).estado).toBe("sin-dato");
    });
});

describe("decidirGithub", () => {
    const pub = (p: Partial<MedidaRepo["publicado"]>) => ({ ultimoCommit: commit, publicado: { sha: "b".repeat(40), esAncestro: true, sinPublicar: 0, ...p } });
    it("al día si el último commit es antecesor del publicado", () => {
        expect(decidirGithub(pub({}), "https://x/y").estado).toBe("al-dia");
    });
    it("atrasado con la cuenta de commits sin publicar", () => {
        const f = decidirGithub(pub({ esAncestro: false, sinPublicar: 3 }), "https://x/y");
        expect(f.estado).toBe("atrasado");
        expect(f.detalle).toMatch(/3 commits de esta carpeta sin publicar/);
        expect(f.enlace).toBe("https://x/y");
    });
    it("sin dato si no hay registro de lo publicado o no se pudo comparar", () => {
        expect(decidirGithub(pub({ sha: null }), "u").estado).toBe("sin-dato");
        expect(decidirGithub(pub({ esAncestro: null }), "u").estado).toBe("sin-dato");
    });
});

describe("decidirOracle", () => {
    const o = (p: Partial<MedidaRepo["oracle"]>) => ({ ultimoCommit: commit, oracle: { sha: "c".repeat(40), leido: "2026-12-12T09:00:00Z", esAncestro: true, sinCopiar: 0, ...p } });
    it("al día, atrasado y sin dato", () => {
        expect(decidirOracle(o({})).estado).toBe("al-dia");
        const a = decidirOracle(o({ esAncestro: false, sinCopiar: 1 }));
        expect(a.estado).toBe("atrasado");
        expect(a.detalle).toMatch(/1 commit de esta carpeta/);
        expect(decidirOracle(o({ sha: null })).estado).toBe("sin-dato");
        expect(decidirOracle(o({ esAncestro: null })).estado).toBe("sin-dato");
    });
    it("avisa de que la lectura puede estar vieja", () => {
        expect(decidirOracle(o({})).detalle).toMatch(/puede estar vieja/);
    });
});

describe("capa: Drive y Maggabox desde el manifiesto", () => {
    const manifiesto = {
        actualizado: "2026-12-10T08:00:00+00:00",
        nodos: { drive: true, maggabox: true },
        items: [
            { tipo: "folder", en_drive: true, en_maggabox: true, en_mac: true },
            { tipo: "file", en_drive: true, en_maggabox: true, en_mac: true },
            { tipo: "file", en_drive: false, en_maggabox: true, en_mac: false },
        ],
    };
    it("resume el manifiesto", () => {
        const r = resumirManifiesto(manifiesto)!;
        expect(r).toMatchObject({ archivos: 2, carpetas: 1, enDrive: 2, enMaggabox: 3, enMac: 2 });
        expect(resumirManifiesto({})).toBeNull();
        expect(resumirManifiesto(null)).toBeNull();
    });
    it("Drive dice que está en pausa y cuenta lo copiado", () => {
        const f = decidirDrive(resumirManifiesto(manifiesto));
        expect(f.estado).toBe("atrasado");
        expect(f.detalle).toMatch(/en pausa desde el 12-12; última copia anotada 2026-12-10: 2 de 3 elementos/);
    });
    it("Maggabox al día si tiene todo; sin dato si no se alcanzó", () => {
        expect(decidirMaggabox(resumirManifiesto(manifiesto)).estado).toBe("al-dia");
        expect(decidirMaggabox(resumirManifiesto({ ...manifiesto, nodos: { maggabox: false } })).estado).toBe("sin-dato");
    });
    it("sin manifiesto: sin dato (no se inventa)", () => {
        expect(decidirDrive(null).estado).toBe("sin-dato");
        expect(decidirDrive(null).detalle).toMatch(/en pausa desde el 12-12/);
        expect(decidirMaggabox(null).estado).toBe("sin-dato");
    });
    it("para el repo: sin copia aquí", () => {
        expect(sinCopiaAqui("drive").estado).toBe("sin-copia");
        expect(sinCopiaAqui("maggabox").estado).toBe("sin-copia");
    });
});

describe("proceso", () => {
    const medios = [
        { id: "cloudroom", nombre: "Cloudroom", estado: "listo", capacidad: "100 agentes", detalle: "ok" },
        { id: "oracle", nombre: "Oracle", estado: "usable", capacidad: "4 GB", detalle: "vivo" },
    ];
    it("uso previsto por canal", () => {
        expect(usoPrevisto("audiovisual", "colab")).toMatch(/GPU/);
        expect(usoPrevisto("audiovisual", "oracle")).toBeTruthy();
        expect(usoPrevisto("audiovisual", "maggabox")).toBeTruthy();
        for (const s of ["mac", "oracle", "cloudroom", "nube-gh"]) expect(usoPrevisto("general", s)).toBeTruthy();
        expect(usoPrevisto("contactos", "mac")).toBeTruthy();
        expect(usoPrevisto("principal", "oracle")).toBeTruthy();
        expect(usoPrevisto("contactos", "colab")).toBeUndefined();
    });
    it("estados reales y sin dato donde no hay medio", () => {
        const f = filasProceso("general", medios);
        expect(f.find((x) => x.servidor === "cloudroom")).toMatchObject({ estado: "listo", usoPrevisto: expect.any(String) });
        expect(f.find((x) => x.servidor === "colab")).toMatchObject({ estado: "sin-dato" });
        expect(f.every((x) => x.papel === "proceso")).toBe(true);
        expect(filasProceso("general", null).every((x) => x.estado === "sin-dato")).toBe(true);
    });
});

describe("sanearTexto", () => {
    it("quita IPs y URLs de túnel", () => {
        const t = sanearTexto("a 10.20.30.40 y https://abc.trycloudflare.com/x y http://1.2.3.4:80");
        expect(t).not.toMatch(/10\.20|trycloudflare|1\.2\.3\.4|https?:/);
    });
});
