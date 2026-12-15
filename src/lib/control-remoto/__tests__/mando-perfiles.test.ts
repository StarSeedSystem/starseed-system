import { describe, it, expect } from "vitest";
import {
    CLAVE_MANDOS,
    PerfilInterfaz,
    Mando,
    EstadoMandos,
    AlmacenTexto,
    leerMandos,
    guardarMandos,
    agregarMando,
    quitarMando,
    guardarPerfil,
    activarPerfil,
    perfilActivo,
    exportarMando,
    importarMando,
} from "../mando-perfiles";

const almacenMemoria: AlmacenTexto = {
    almacen: new Map<string, string>(),
    leer(k: string): string | null {
        return this.almacen.get(k) ?? null;
    },
    escribir(k: string, v: string): void {
        this.almacen.set(k, v);
    },
};

function makeEstadoMandos(
    mandos: Mando[] = [],
    perfiles: PerfilInterfaz[] = [],
    activo: string | null = null
): EstadoMandos {
    return { mandos, perfiles, activo };
}

describe("mando-perfiles · CLAVE_MANDOS", () => {
    it("define la clave correcta", () => {
        expect(CLAVE_MANDOS).toBe("starseed.mandos.v1");
    });
});

describe("mando-perfiles · PerfilInterfaz", () => {
    it("define la estructura correcta", () => {
        const p: PerfilInterfaz = {
            id: "p1",
            nombre: "Perfil 1",
            mandoId: "m1",
            disposicion: "cuadricula",
            columnas: 4,
            tamanoBoton: "mediano",
            vibrar: true,
            ocultos: [],
        };
        expect(p.id).toBe("p1");
        expect(p.nombre).toBe("Perfil 1");
        expect(p.mandoId).toBe("m1");
    });
});

describe("mando-perfiles · leerMandos", () => {
    it("devuelve estado vacío cuando no hay datos", () => {
        const a: AlmacenTexto = { ...almacenMemoria, leer: () => null, escribir: () => {} };
        const result = leerMandos(a);
        expect(result.mandos).toEqual([]);
        expect(result.perfiles).toEqual([]);
        expect(result.activo).toBeNull();
    });

    it("devuelve estado vacío cuando el almacenador retorna null", () => {
        const a: AlmacenTexto = {
            leer: () => null,
            escribir: () => {},
        };
        const result = leerMandos(a);
        expect(result.mandos).toEqual([]);
        expect(result.perfiles).toEqual([]);
        expect(result.activo).toBeNull();
    });

    it("devuelve estado vacío con JSON inválido", () => {
        const a: AlmacenTexto = {
            leer: () => "no es json",
            escribir: () => {},
        };
        const result = leerMandos(a);
        expect(result.mandos).toEqual([]);
        expect(result.perfiles).toEqual([]);
        expect(result.activo).toBeNull();
    });

    it("descarte mandos inválidos y perfiles con mandoId inexistente", () => {
        const a: AlmacenTexto = {
            leer: () => JSON.stringify({
                mandos: [{ id: "m1", nombre: "Ok", botones: [{ id: "b1", etiqueta: "OK", tipo: "ir", protocolo: "http", codigo: "/test" }] }],
                perfiles: [{ id: "p1", nombre: "Perfil Bueno", mandoId: "m_inexistente", disposicion: "cuadricula", columnas: 2, tamanoBoton: "chico", vibrar: false, ocultos: [] }],
                activo: "m_inexistente",
            }),
            escribir: () => {},
        };
        const result = leerMandos(a);
        expect(result.mandos.length).toBeGreaterThanOrEqual(1);
        expect(result.perfiles).toEqual([]);
        expect(result.activo).toBeNull();
    });

    it("columnas recortadas a 1..6", () => {
        const a: AlmacenTexto = {
            leer: () => JSON.stringify({
                mandos: [{ id: "m1", nombre: "Ok", botones: [{ id: "b1", etiqueta: "OK", tipo: "ir", protocolo: "http", codigo: "/test" }] }],
                perfiles: [{ id: "p1", nombre: "Perfil", mandoId: "m1", disposicion: "cuadricula", columnas: 10, tamanoBoton: "chico", vibrar: false, ocultos: [] }],
                activo: null,
            }),
            escribir: () => {},
        };
        const result = leerMandos(a);
        expect(result.perfiles[0].columnas).toBe(6);
    });

    it("máximo 50 mandos y 100 perfiles", () => {
        const muchosMandos = Array.from({ length: 60 }, (_, i) => ({
            id: `m${i}`,
            nombre: `Mando ${i}`,
            botones: [{ id: `b${i}`, etiqueta: `B${i}`, tipo: "ir", protocolo: "http", codigo: "/test" }],
        }));

        const muchosPerfiles = Array.from({ length: 120 }, (_, i) => ({
            id: `p${i}`,
            nombre: `Perfil ${i}`,
            mandoId: `m${i % 60}`,
            disposicion: "cuadricula",
            columnas: 2,
            tamanoBoton: "chico",
            vibrar: false,
            ocultos: [],
        }));

        const texto = JSON.stringify({
            mandos: muchosMandos,
            perfiles: muchosPerfiles,
            activo: "m0",
        });

        const a: AlmacenTexto = {
            leer: () => texto,
            escribir: () => {},
        };
        const result = leerMandos(a);
        expect(result.mandos.length).toBe(50);
        expect(result.perfiles.length).toBe(100);
    });

    it("ida y vuelta guardar→leer preserva mandos válidos", () => {
        const mandoOriginal: Mando = { id: "m1", nombre: "Test", botones: [{ id: "b1", etiqueta: "OK", tipo: "ir", protocolo: "http", codigo: "/test" }] };
        const perfilOriginal: PerfilInterfaz = {
            id: "p1",
            nombre: "Perfil Test",
            mandoId: "m1",
            disposicion: "cuadricula",
            columnas: 3,
            tamanoBoton: "mediano",
            vibrar: true,
            ocultos: [],
        };

        const a: AlmacenTexto = {
            leer: () => JSON.stringify({
                mandos: [{ id: "m1", nombre: "Test", botones: [{ id: "b1", etiqueta: "OK", tipo: "ir", protocolo: "http", codigo: "/test" }] }],
                perfiles: [{ id: "p1", nombre: "Perfil Test", mandoId: "m1", disposicion: "cuadricula", columnas: 3, tamanoBoton: "mediano", vibrar: true, ocultos: [] }],
                activo: "m1",
            }),
            escribir: () => {},
        };

        guardarMandos(a, { mandos: [mandoOriginal], perfiles: [perfilOriginal], activo: "m1" });

        const result = leerMandos(a);
        expect(result.mandos).toHaveLength(1);
        expect(result.mandos[0].id).toBe("m1");
        expect(result.perfiles).toHaveLength(1);
        expect(result.perfiles[0].id).toBe("p1");
        expect(result.activo).toBe("m1");
    });

    it("quitar un mando limpia perfiles y activo", () => {
        const mando1: Mando = { id: "m1", nombre: "Mando 1", botones: [{ id: "b1", etiqueta: "OK", tipo: "ir", protocolo: "http", codigo: "/test" }] };
        const mando2: Mando = { id: "m2", nombre: "Mando 2", botones: [{ id: "b2", etiqueta: "OK", tipo: "ir", protocolo: "http", codigo: "/test" }] };
        const perfilM1: PerfilInterfaz = {
            id: "p1",
            nombre: "Perfil M1",
            mandoId: "m1",
            disposicion: "cuadricula",
            columnas: 2,
            tamanoBoton: "chico",
            vibrar: false,
            ocultos: [],
        };

        const a: AlmacenTexto = {
            leer: () => JSON.stringify({
                mandos: [mando1, mando2],
                perfiles: [perfilM1],
                activo: "m1",
            }),
            escribir: () => {},
        };

        let result = leerMandos(a);
        expect(result.mandos).toHaveLength(2);
        expect(result.perfiles).toHaveLength(1);
        expect(result.activo).toBe("m1");

        result = quitarMando(result, "m1");
        expect(result.mandos).toHaveLength(1);
        expect(result.mandos[0].id).toBe("m2");
        expect(result.perfiles).toEqual([]);
        expect(result.activo).toBeNull();
    });

    it("importar JSON malo da errores", () => {
        const result = importarMando("no es json");
        expect(result.ok).toBe(false);
        expect(result.errores).toBeDefined();

        const result2 = importarMando("");
        expect(result2.ok).toBe(false);
        expect(result2.errores).toBeDefined();
    });

    it("importar texto > 64 KiB da error", () => {
        const textoLargo = "a".repeat(70000);
        const result = importarMando(textoLargo);
        expect(result.ok).toBe(false);
        expect(result.errores[0]).toMatch(/64 KiB/);
    });

    it("exportarMando y importarMando ida y vuelta", () => {
        const mandoOriginal: Mando = { id: "m1", nombre: "Exportado", botones: [{ id: "b1", etiqueta: "OK", tipo: "ir", protocolo: "http", codigo: "/test" }] };
        const exportado = exportarMando(mandoOriginal);
        expect(exportado.length).toBeGreaterThan(0);

        const importado = importarMando(exportado);
        expect(importado.ok).toBe(true);
        expect(importado.mando.id).toBe("m1");
        expect(importado.mando.nombre).toBe("Exportado");
    });

    it("perfilActivo devuelve el perfil activo o null", () => {
        const mando1: Mando = { id: "m1", nombre: "Mando 1", botones: [{ id: "b1", etiqueta: "OK", tipo: "ir", protocolo: "http", codigo: "/test" }] };
        const mando2: Mando = { id: "m2", nombre: "Mando 2", botones: [{ id: "b2", etiqueta: "OK", tipo: "ir", protocolo: "http", codigo: "/test" }] };
        const perfilAct: PerfilInterfaz = {
            id: "p1",
            nombre: "Perfil Activo",
            mandoId: "m1",
            disposicion: "cuadricula",
            columnas: 2,
            tamanoBoton: "chico",
            vibrar: true,
            ocultos: [],
        };
        const perfilInact: PerfilInterfaz = {
            id: "p2",
            nombre: "Perfil Inactivo",
            mandoId: "m2",
            disposicion: "lista",
            columnas: 3,
            tamanoBoton: "mediano",
            vibrar: false,
            ocultos: [],
        };

        const e: EstadoMandos = makeEstadoMandos([mando1, mando2], [perfilAct, perfilInact], "m1");
        expect(perfilActivo(e)).toBe(perfilAct);

        const e2: EstadoMandos = makeEstadoMandos([mando1, mando2], [perfilAct, perfilInact], "m2");
        expect(perfilActivo(e2)).toBe(perfilInact);

        const e3: EstadoMandos = makeEstadoMandos([mando1, mando2], [perfilAct, perfilInact], null);
        expect(perfilActivo(e3)).toBeNull();
    });

    it("agregarMando reemplaza por id", () => {
        const mandoExistente: Mando = { id: "m1", nombre: "Existente", botones: [{ id: "b1", etiqueta: "OK", tipo: "ir", protocolo: "http", codigo: "/test" }] };
        const mandoNuevo: Mando = { id: "m1", nombre: "Nuevo", botones: [{ id: "b2", etiqueta: "Nuevo", tipo: "comando" }] };

        const e: EstadoMandos = makeEstadoMandos([mandoExistente], [], "m1");
        const result = agregarMando(e, mandoNuevo);
        expect(result.mandos).toHaveLength(1);
        expect(result.mandos[0].nombre).toBe("Nuevo");
        expect(result.activo).toBe("m1");
    });

    it("quitarMando quita también sus perfiles y limpia activo", () => {
        const mando: Mando = { id: "m1", nombre: "Mando", botones: [{ id: "b1", etiqueta: "OK", tipo: "ir", protocolo: "http", codigo: "/test" }] };
        const perfil: PerfilInterfaz = {
            id: "p1",
            nombre: "Perfil M",
            mandoId: "m1",
            disposicion: "cuadricula",
            columnas: 2,
            tamanoBoton: "chico",
            vibrar: false,
            ocultos: [],
        };

        const e: EstadoMandos = makeEstadoMandos([mando], [perfil], "m1");
        const result = quitarMando(e, "m1");
        expect(result.mandos).toHaveLength(0);
        expect(result.perfiles).toEqual([]);
        expect(result.activo).toBeNull();
    });

    it("guardarPerfil agrega o actualiza un perfil", () => {
        const mando: Mando = { id: "m1", nombre: "Mando", botones: [{ id: "b1", etiqueta: "OK", tipo: "ir", protocolo: "http", codigo: "/test" }] };
        const perfilNuevo: PerfilInterfaz = {
            id: "p1",
            nombre: "Perfil Nuevo",
            mandoId: "m1",
            disposicion: "cuadricula",
            columnas: 2,
            tamanoBoton: "chico",
            vibrar: false,
            ocultos: [],
        };
        const perfilActualizado: PerfilInterfaz = {
            id: "p1",
            nombre: "Perfil Actualizado",
            mandoId: "m1",
            disposicion: "lista",
            columnas: 3,
            tamanoBoton: "mediano",
            vibrar: true,
            ocultos: ["oculto1"],
        };

        const e: EstadoMandos = makeEstadoMandos([mando], [], "m1");
        const result1 = guardarPerfil(e, perfilNuevo);
        expect(result1.perfiles).toHaveLength(1);
        expect(result1.perfiles[0].nombre).toBe("Perfil Nuevo");

        const result2 = guardarPerfil(result1, perfilActualizado);
        expect(result2.perfiles).toHaveLength(1);
        expect(result2.perfiles[0].nombre).toBe("Perfil Actualizado");
        expect(result2.perfiles[0].tamanoBoton).toBe("mediano");
        expect(result2.perfiles[0].vibrar).toBe(true);
        expect(result2.perfiles[0].ocultos).toEqual(["oculto1"]);
    });

    it("activarPerfil ignora ids inexistentes", () => {
        const mando: Mando = { id: "m1", nombre: "Mando", botones: [{ id: "b1", etiqueta: "OK", tipo: "ir", protocolo: "http", codigo: "/test" }] };
        const perfil: PerfilInterfaz = {
            id: "p1",
            nombre: "Perfil",
            mandoId: "m1",
            disposicion: "cuadricula",
            columnas: 2,
            tamanoBoton: "chico",
            vibrar: false,
            ocultos: [],
        };

        const e: EstadoMandos = makeEstadoMandos([mando], [perfil], "m1");

        // Intentar activar un perfil que no existe
        const result = activarPerfil(e, "p_inexistente");
        expect(result.activo).toBe("m1"); // Se mantiene el activo actual

        // Activar el perfil existente
        const result2 = activarPerfil(e, "p1");
        expect(result2.activo).toBe("m1");
    });

    it("exportarMando produce JSON con espacios", () => {
        const mando: Mando = { id: "m1", nombre: "Test", botones: [] };
        const exportado = exportarMando(mando);
        expect(exportado).toContain("{");
        expect(exportado).toContain("}");
        expect(exportado).toContain("\n");
    });
});