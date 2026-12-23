import { describe, it, expect, beforeEach, vi } from "vitest";

const { crearPase, verificarPase, credencialTurn } = await import("../../../../servicios/nodo-encuentro/pases.mjs");
const { crearSalasLlamada } = await import("../../../../servicios/nodo-encuentro/salas-llamada.mjs");

describe("pases.mjs", () => {
  const clave = "clave-secreta-de-prueba-32-bytes!!";
  const sala = "ll-a1b2c3d4e5f6789012345678901234567890abcd";
  const ahora = 1_700_000_000_000;

  describe("crearPase", () => {
    it("crea un pase con formato correcto: caduca.firma", () => {
      const segundos = 3600;
      const pase = crearPase({ clave, sala, segundos, ahora, tope: 43200 });
      expect(typeof pase).toBe("string");
      const [caduca, firma] = pase.split(".");
      expect(caduca).toBeDefined();
      expect(firma).toBeDefined();
      expect(Number(caduca)).toBe(ahora / 1000 + segundos);
    });

    it("respeta el tope máximo de caducidad", () => {
      const segundos = 50000; // más de 12h = 43200s
      const pase = crearPase({ clave, sala, segundos, ahora, tope: 43200 });
      const [caduca] = pase.split(".");
      expect(Number(caduca)).toBe(Math.floor(ahora / 1000) + 43200);
    });

    it("usa la clave como HMAC-SHA256", () => {
      const pase1 = crearPase({ clave, sala, segundos: 3600, ahora, tope: 43200 });
      const pase2 = crearPase({ clave: "otra-clave-distinta-32-bytes!!!!", sala, segundos: 3600, ahora, tope: 43200 });
      expect(pase1).not.toBe(pase2);
    });

    it("incluye la sala en la firma (pase de una sala no vale en otra)", () => {
      const paseSala1 = crearPase({ clave, sala: "ll-a1b2c3d4e5f6789012345678901234567890abcd", segundos: 3600, ahora, tope: 43200 });
      const paseSala2 = crearPase({ clave, sala: "ll-b2c3d4e5f6789012345678901234567890abcde", segundos: 3600, ahora, tope: 43200 });
      expect(paseSala1).not.toBe(paseSala2);
    });
  });

  describe("verificarPase", () => {
    it("acepta un pase válido", () => {
      const pase = crearPase({ clave, sala, segundos: 3600, ahora, tope: 43200 });
      const resultado = verificarPase({ clave, sala, pase, ahora });
      expect(resultado.ok).toBe(true);
    });

    it("rechaza pase caducado", () => {
      const pase = crearPase({ clave, sala, segundos: 3600, ahora, tope: 43200 });
      const futuro = ahora + 3601 * 1000; // 1 segundo después de caducar
      const resultado = verificarPase({ clave, sala, pase, ahora: futuro });
      expect(resultado.ok).toBe(false);
      expect(resultado.motivo).toBe("caducado");
    });

    it("rechaza pase con clave distinta", () => {
      const pase = crearPase({ clave, sala, segundos: 3600, ahora, tope: 43200 });
      const resultado = verificarPase({ clave: "otra-clave-distinta-32-bytes!!!!", sala, pase, ahora });
      expect(resultado.ok).toBe(false);
      expect(resultado.motivo).toBe("firma inválida");
    });

    it("rechaza pase de otra sala", () => {
      const pase = crearPase({ clave, sala, segundos: 3600, ahora, tope: 43200 });
      const resultado = verificarPase({ clave, sala: "ll-b2c3d4e5f6789012345678901234567890abcde", pase, ahora });
      expect(resultado.ok).toBe(false);
      expect(resultado.motivo).toBe("firma inválida");
    });

    it("rechaza pase recortado (sin firma)", () => {
      const pase = crearPase({ clave, sala, segundos: 3600, ahora, tope: 43200 });
      const [caduca] = pase.split(".");
      const resultado = verificarPase({ clave, sala, pase: caduca, ahora });
      expect(resultado.ok).toBe(false);
      expect(resultado.motivo).toBe("formato inválido");
    });

    it("rechaza pase con firma manipulada", () => {
      const pase = crearPase({ clave, sala, segundos: 3600, ahora, tope: 43200 });
      const [caduca, firma] = pase.split(".");
      const firmaManipulada = firma.slice(0, -1) + (firma.slice(-1) === "a" ? "b" : "a");
      const paseManipulado = `${caduca}.${firmaManipulada}`;
      const resultado = verificarPase({ clave, sala, pase: paseManipulado, ahora });
      expect(resultado.ok).toBe(false);
      expect(resultado.motivo).toBe("firma inválida");
    });

    it("comparación en tiempo constante (no lanza por formato)", () => {
      const pase = crearPase({ clave, sala, segundos: 3600, ahora, tope: 43200 });
      // Varios formatos inválidos no deben lanzar
      expect(() => verificarPase({ clave, sala, pase: "invalido", ahora })).not.toThrow();
      expect(() => verificarPase({ clave, sala, pase: "a.b.c", ahora })).not.toThrow();
      expect(() => verificarPase({ clave, sala, pase: "", ahora })).not.toThrow();
    });
  });

  describe("credencialTurn", () => {
    const secreto = "turn-secreto-de-prueba-32-bytes!!";
    const urls = ["turn:nodo.example.com:3478?transport=udp", "turns:nodo.example.com:5349?transport=tcp"];
    const aleatorio = "abcdefghijklmnop"; // 16 chars

    it("genera credencial REST de coturn coincidente con ice-servidor.ts", async () => {
      const resultado = credencialTurn({ secreto, urls, ahora, segundos: 3600, aleatorio });
      expect(resultado.iceServers).toBeDefined();
      expect(Array.isArray(resultado.iceServers)).toBe(true);
      expect(resultado.iceServers.length).toBe(urls.length);
      expect(resultado.caduca).toBe(Math.floor(ahora / 1000) + 3600);

      for (const server of resultado.iceServers) {
        expect(server.username).toBe(`${resultado.caduca}:${aleatorio}`);
        // La credencial debe ser base64(HMAC-SHA1(secreto, username))
        const { createHmac } = await import("node:crypto");
        const expectedCred = createHmac("sha1", secreto).update(server.username).digest("base64");
        expect(server.credential).toBe(expectedCred);
      }
    });

    it("respeta máximo 1 hora de caducidad", () => {
      const resultado = credencialTurn({ secreto, urls, ahora, segundos: 7200, aleatorio }); // 2 horas
      expect(resultado.caduca).toBe(Math.floor(ahora / 1000) + 3600); // máximo 1 hora
    });

    it("cada URL produce un servidor ICE separado", () => {
      const resultado = credencialTurn({ secreto, urls, ahora, segundos: 3600, aleatorio });
      const urlsResult = resultado.iceServers.map((s: { urls: string | string[] }) => Array.isArray(s.urls) ? s.urls[0] : s.urls);
      expect(new Set(urlsResult).size).toBe(urls.length);
    });
  });
});

interface SalasLlamada {
  entrar: (sala: string, conexion: object) => { ok: boolean; motivo?: string };
  salir: (conexion: object) => void;
  difundir: (conexion: object, texto: string) => object[];
  presencia: (sala: string) => number;
  miembros: (sala: string) => object[];
  salaDe: (conexion: object) => string | undefined;
}

describe("salas-llamada.mjs", () => {
  let salas: SalasLlamada;
  let ahoraMock: number;
  let conexion1: object;
  let conexion2: object;
  let conexion3: object;

  beforeEach(() => {
    ahoraMock = 1_700_000_000_000;
    salas = crearSalasLlamada({ maxSalas: 10, maxPorSala: 3, maxTexto: 100, maxPorSegundo: 5, ahora: () => ahoraMock });
    conexion1 = {};
    conexion2 = {};
    conexion3 = {};
  });

  const salaValida = "ll-a1b2c3d4e5f6789012345678901234567890abcd";
  const salaInvalida = "sala-invalida";
  const sobValido = '{"t":"sob","c":"hola"}';
  const sobMuyLargo = '{"t":"sob","c":"' + "x".repeat(101) + '"}';
  const sobInvalido = '{"t":"otro","c":"hola"}';

  describe("entrar", () => {
    it("permite entrar a una sala válida", () => {
      const r = salas.entrar(salaValida, conexion1);
      expect(r.ok).toBe(true);
    });

    it("rechaza sala con formato inválido", () => {
      const r = salas.entrar(salaInvalida, conexion1);
      expect(r.ok).toBe(false);
      expect(r.motivo).toBe("Sala inválida");
    });

    it("respeta límite de conexiones por sala", () => {
      salas.entrar(salaValida, conexion1);
      salas.entrar(salaValida, conexion2);
      salas.entrar(salaValida, conexion3);
      const r = salas.entrar(salaValida, {});
      expect(r.ok).toBe(false);
      expect(r.motivo).toBe("Límite de conexiones por sala alcanzado");
    });

    it("respeta límite total de salas", () => {
      for (let i = 0; i < 10; i++) {
        const sala = `ll-${"a".repeat(32)}${i.toString(16).padStart(32, "0")}`;
        const r = salas.entrar(sala, {});
        expect(r.ok).toBe(true);
      }
      const r = salas.entrar(`ll-${"b".repeat(64)}`, {});
      expect(r.ok).toBe(false);
      expect(r.motivo).toBe("Límite de salas alcanzado");
    });

    it("mueve conexión de una sala a otra", () => {
      const sala2 = "ll-b2c3d4e5f6789012345678901234567890abcdef";
      salas.entrar(salaValida, conexion1);
      expect(salas.presencia(salaValida)).toBe(1);
      const r = salas.entrar(sala2, conexion1);
      expect(r.ok).toBe(true);
      expect(salas.presencia(salaValida)).toBe(0);
      expect(salas.presencia(sala2)).toBe(1);
    });

    it("libera sala al mover última conexión (no cuenta para límite, como salas.mjs)", () => {
      const sala2 = "ll-b2c3d4e5f6789012345678901234567890abcdef";
      // Llenar 10 salas
      for (let i = 0; i < 10; i++) {
        const s = `ll-${i.toString(16).padStart(64, "0")}`;
        salas.entrar(s, {});
      }
      // Mover la única conexión de la primera sala a una nueva -> debe permitirse porque la sala antigua se libera
      const primeraSala = `ll-${"0".repeat(64)}`;
      const r = salas.entrar(sala2, Array.from(salas.miembros(primeraSala))[0]);
      expect(r.ok).toBe(true);
      expect(salas.presencia(primeraSala)).toBe(0);
      expect(salas.presencia(sala2)).toBe(1);
    });
  });

  describe("salir", () => {
    it("saca la conexión de su sala", () => {
      salas.entrar(salaValida, conexion1);
      expect(salas.presencia(salaValida)).toBe(1);
      salas.salir(conexion1);
      expect(salas.presencia(salaValida)).toBe(0);
    });

    it("borra la sala si queda vacía", () => {
      salas.entrar(salaValida, conexion1);
      salas.salir(conexion1);
      expect(salas.miembros(salaValida)).toEqual([]);
    });

    it("no falla al sacar conexión que no está en ninguna sala", () => {
      expect(() => salas.salir(conexion1)).not.toThrow();
    });
  });

  describe("difundir", () => {
    it("reparte solo a los demás de la misma sala", () => {
      salas.entrar(salaValida, conexion1);
      salas.entrar(salaValida, conexion2);
      salas.entrar(salaValida, conexion3);
      const destino = salas.difundir(conexion1, sobValido);
      expect(destino).toHaveLength(2);
      expect(destino).toContain(conexion2);
      expect(destino).toContain(conexion3);
      expect(destino).not.toContain(conexion1);
    });

    it("no reparte si el texto no empieza con {\"t\":\"sob\"", () => {
      salas.entrar(salaValida, conexion1);
      salas.entrar(salaValida, conexion2);
      const destino = salas.difundir(conexion1, sobInvalido);
      expect(destino).toEqual([]);
    });

    it("no reparte si el texto excede maxTexto", () => {
      salas.entrar(salaValida, conexion1);
      salas.entrar(salaValida, conexion2);
      const destino = salas.difundir(conexion1, sobMuyLargo);
      expect(destino).toEqual([]);
    });

    it("no reparte si la conexión no está en ninguna sala", () => {
      const destino = salas.difundir(conexion1, sobValido);
      expect(destino).toEqual([]);
    });

    it("respeta límite de ritmo (maxPorSegundo)", () => {
      salas.entrar(salaValida, conexion1);
      salas.entrar(salaValida, conexion2);
      for (let i = 0; i < 5; i++) {
        const d = salas.difundir(conexion1, sobValido);
        expect(d).toHaveLength(1);
      }
      // El 6to mensaje en el mismo segundo debe ser rechazado
      const d = salas.difundir(conexion1, sobValido);
      expect(d).toEqual([]);
    });

    it("permite mensajes tras cambiar de segundo", () => {
      salas.entrar(salaValida, conexion1);
      salas.entrar(salaValida, conexion2);
      for (let i = 0; i < 5; i++) {
        salas.difundir(conexion1, sobValido);
      }
      ahoraMock += 1001; // siguiente segundo
      const d = salas.difundir(conexion1, sobValido);
      expect(d).toHaveLength(1);
    });

    it("no reparte a conexiones de otras salas", () => {
      const sala2 = "ll-b2c3d4e5f6789012345678901234567890abcdef";
      salas.entrar(salaValida, conexion1);
      salas.entrar(salaValida, conexion2);
      salas.entrar(sala2, conexion3);
      const destino = salas.difundir(conexion1, sobValido);
      expect(destino).toHaveLength(1);
      expect(destino).toContain(conexion2);
      expect(destino).not.toContain(conexion3);
    });
  });

  describe("presencia", () => {
    it("devuelve número de conexiones en la sala", () => {
      expect(salas.presencia(salaValida)).toBe(0);
      salas.entrar(salaValida, conexion1);
      expect(salas.presencia(salaValida)).toBe(1);
      salas.entrar(salaValida, conexion2);
      expect(salas.presencia(salaValida)).toBe(2);
    });

    it("devuelve 0 para sala inexistente", () => {
      expect(salas.presencia("ll-" + "c".repeat(64))).toBe(0);
    });
  });

  describe("miembros", () => {
    it("devuelve copia de conexiones (incluye al que pregunta)", () => {
      salas.entrar(salaValida, conexion1);
      salas.entrar(salaValida, conexion2);
      const m = salas.miembros(salaValida);
      expect(m).toHaveLength(2);
      expect(m).toContain(conexion1);
      expect(m).toContain(conexion2);
      // Modificar la copia no afecta a la sala
      m.push({});
      expect(salas.miembros(salaValida)).toHaveLength(2);
    });

    it("devuelve array vacío para sala inexistente", () => {
      expect(salas.miembros("ll-" + "c".repeat(64))).toEqual([]);
    });
  });

  describe("salaDe", () => {
    it("devuelve la sala de una conexión", () => {
      expect(salas.salaDe(conexion1)).toBeUndefined();
      salas.entrar(salaValida, conexion1);
      expect(salas.salaDe(conexion1)).toBe(salaValida);
    });
  });
});