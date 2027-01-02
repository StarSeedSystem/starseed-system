import { describe, expect, it } from "vitest";
import { claseIp, controlDelRouter, leerStun, veredicto } from "../../../../servicios/nodo-encuentro/alcance.mjs";

// Direcciones de documentación (RFC 5737): no son de nadie.
const FUERA = "203.0.113.7";
const vista = (puerto: number, ip = FUERA) => ({ ip, puerto });

describe("alcance: ¿puede este aparato ser puente para otras redes?", () => {
  it("distingue pública, del operador y privada", () => {
    expect(["8.8.8.8", "100.64.0.1", "100.128.0.1", "172.31.0.1", "172.32.0.1", "192.168.0.1", "300.1.1.1", "x"].map(claseIp)).toEqual(["publica", "operador", "publica", "privada", "publica", "privada", null, null]);
  });
  it("lee la dirección de una respuesta STUN y solo la suya", () => {
    const id = Buffer.alloc(12, 7);
    const b = Buffer.alloc(32);
    b.writeUInt16BE(0x0101, 0); b.writeUInt16BE(12, 2); b.writeUInt32BE(0x2112a442, 4); id.copy(b, 8);
    b.writeUInt16BE(0x0020, 20); b.writeUInt16BE(8, 22); b[25] = 1;
    b.writeUInt16BE(5000 ^ 0x2112, 26); b.writeUInt32BE((0xcb007107 ^ 0x2112a442) >>> 0, 28);
    expect(leerStun(b, id)).toEqual(vista(5000));
    expect(leerStun(b, Buffer.alloc(12, 8))).toBeNull();
    expect(leerStun(b.subarray(0, 26), id)).toBeNull();
  });
  it("solo habla con el mismo router que contestó", () => {
    const xml = (url: string) => `<service><serviceType>urn:schemas-upnp-org:service:WANIPConnection:1</serviceType><controlURL>${url}</controlURL></service>`;
    expect(controlDelRouter(xml("/ctl"), "http://192.168.0.1:5000/d.xml")?.url).toBe("http://192.168.0.1:5000/ctl");
    expect(controlDelRouter(xml("http://198.51.100.1/ctl"), "http://192.168.0.1:5000/d.xml")).toBeNull();
  });
  it("dice «no» con dos routers y nunca promete un sí sin probarlo desde fuera", () => {
    const v = (router: { ip: string | null } | null, propias: string[] = [], vistas: unknown[] = [vista(1), vista(1)]) => veredicto({ vistas, router, propias } as never);
    expect(v({ ip: "192.168.1.5" })).toMatchObject({ puente: "no", router: "privada", directa: "facil" });
    expect(v({ ip: "100.70.0.2" }).puente).toBe("no");
    expect(v({ ip: FUERA }).puente).toBe("abriendo-puerto");
    expect(v(null).puente).toBe("por-comprobar");
    expect(v(null, [FUERA]).puente).toBe("probable");
    expect(v(null, [], [vista(1), vista(2)]).directa).toBe("dificil");
    expect(v(null, [], [null, null])).toMatchObject({ internet: false, puente: "no" });
  });
});
