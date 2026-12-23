import { describe, expect, it } from "vitest";
import { crearReparto, numeroDe } from "../../../../../deploy/internet-gratuito/reparto.mjs";
import { crearRitmo, minimoDe } from "../../../../../deploy/internet-gratuito/ritmo.mjs";

describe("INT1222-T · una cola por aparato", () => {
  const reparto = crearReparto({ bajada: "ss-gratis", subida: "ssg-sube" }, { invitado: 4000, instalado: 8000 });
  it("ninguna IP de invitado comparte cola con otra ni pisa las fijas", () => {
    const numeros = new Set<number>();
    for (let c = 1; c < 255; c++) for (let d = 0; d < 256; d++) numeros.add(numeroDe(`10.83.${c}.${d}`));
    expect(numeros.size).toBe(254 * 256);
    expect(Math.min(...numeros)).toBeGreaterThan(2);
    expect(Math.max(...numeros)).toBeLessThan(0xffff);
  });
  it("con StarSeed OS, el doble de turno y de tope, bajando y subiendo", () => {
    const sin = reparto.abrir("10.83.1.7", "invitado");
    const con = reparto.abrir("10.83.1.7", "instalado");
    expect(sin.filter((x) => x.includes("htb"))).toHaveLength(2);
    expect(sin[0]).toContain("ceil 4000kbit quantum 3000");
    expect(con[0]).toContain("ceil 8000kbit quantum 6000");
    expect(con.filter((x) => x.startsWith("filter")).map((x) => /match ip (\w+) 10\.83\.1\.7\/32/.exec(x)?.[1])).toEqual(["dst", "src"]);
  });
  it("al irse quita justo lo suyo", () => {
    expect(reparto.cerrar("10.83.1.7")).toContain("class del dev ss-gratis classid 1:107");
  });
  it("sin la interfaz de subida, solo reparte la bajada", () => {
    expect(crearReparto({ bajada: "ss-gratis", subida: null }, { invitado: 1, instalado: 1 }).total(500)).toHaveLength(1);
  });
});

describe("INT1222-T · primero la casa", () => {
  const nuevo = () => {
    let t = 0;
    const r = crearRitmo({ ahora: () => t });
    return { r, tanda: (ms: number | null, n = 1) => { for (let i = 0; i < n; i++) { t += 3000; r.anotar(ms); } } };
  };
  it("baja si la conexión se llena, y vuelve a subir poco a poco", () => {
    const { r, tanda } = nuevo();
    tanda(20, 5);
    expect(r.ofrece(6000)).toBe(6000);
    tanda(150);
    expect(r.ofrece(6000)).toBe(6000);
    tanda(150);
    expect(r.ofrece(6000)).toBe(3000);
    tanda(150, 10);
    expect(r.ofrece(6000)).toBe(minimoDe(6000));
    tanda(22);
    expect(r.ofrece(6000)).toBeLessThan(1000);
    tanda(22, 20);
    expect(r.ofrece(6000)).toBe(6000);
  });
  it("una descarga larga no pasa por normal", () => {
    const { r, tanda } = nuevo();
    tanda(20, 5);
    tanda(200, 600); // media hora
    expect(r.ofrece(6000)).toBe(minimoDe(6000));
  });
  it("si nadie contesta nunca, el límite se queda fijo; si deja de contestar, baja", () => {
    const { r, tanda } = nuevo();
    tanda(null, 10);
    expect(r.ofrece(6000)).toBe(6000);
    tanda(20);
    tanda(null, 3);
    expect(r.ofrece(6000)).toBeLessThan(6000);
  });
  it("lo que da por la app sale de lo mismo, sin bajar del mínimo", () => {
    const { r } = nuevo();
    expect(r.ofrece(6000, 2500)).toBe(3500);
    expect(r.ofrece(6000, 9000)).toBe(600);
  });
});
