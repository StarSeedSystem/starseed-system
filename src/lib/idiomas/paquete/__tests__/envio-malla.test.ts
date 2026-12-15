import { describe, it, expect } from "vitest";
import {
  leerMensajeIdioma,
  ofertaDe,
  trozosParaEnviar,
  Receptor,
  textoConfirmar,
} from "../envio-malla";
import { trocear, reunir } from "../compartir";
import { inyectarCrypto, construirPaquete, type DatosPaquete } from "../formato";

const cryptoProvider = {
  subtle: {
    async digest(algorithm: "SHA-256", data: ArrayBuffer): Promise<ArrayBuffer> {
      const msg = new TextDecoder().decode(data);
      let hash = 0;
      for (let i = 0; i < msg.length; i++) {
        hash = ((hash << 5) - hash) + msg.charCodeAt(i);
        hash |= 0;
      }
      const buf = new ArrayBuffer(32);
      const view = new DataView(buf);
      view.setUint32(0, hash, false);
      return buf;
    }
  }
};

inyectarCrypto(cryptoProvider);

async function paquetePrueba100(): Promise<ReturnType<typeof construirPaquete>> {
  const entradas: Record<string, string> = {};
  for (let i = 0; i < 100; i++) {
    entradas[`clave_${i}`] = `Valor número ${i} para probar el idioma en la malla sin conexión`;
  }
  const datos: DatosPaquete = {
    codigo: "es-AR",
    nombre: "Español Argentina",
    dir: "ltr",
    autor: { nombre: "Comunidad" },
    licencia: "MIT",
    entradas,
  };
  return construirPaquete(datos);
}

describe("envio-malla", () => {
  it("leerMensajeIdioma valida mensajes correctos y rechaza malformados", () => {
    const ofertaValida = {
      k: "idioma-oferta",
      v: 1,
      codigo: "es-ES",
      nombre: "Español",
      trozos: 10,
      digest: "abc123hash",
      bytes: 5000,
    };
    expect(leerMensajeIdioma(ofertaValida)).toEqual(ofertaValida);

    expect(leerMensajeIdioma(null)).toBeNull();
    expect(leerMensajeIdioma({ k: "idioma-oferta", v: 2 })).toBeNull();
    expect(leerMensajeIdioma({ k: "idioma-oferta", v: 1, trozos: 999999 })).toBeNull();
  });

  it("ofertaDe y trozosParaEnviar generan mensajes correctos", async () => {
    const paquete = await paquetePrueba100();
    const oferta = ofertaDe(paquete, 1024);
    expect(oferta.k).toBe("idioma-oferta");
    if (oferta.k === "idioma-oferta") {
      expect(oferta.codigo).toBe(paquete.codigo);
      expect(oferta.digest).toBe(paquete.hash);
      expect(oferta.trozos).toBeGreaterThan(0);
    }

    const trozosMsgs = trozosParaEnviar(paquete, 0, 5);
    expect(trozosMsgs.length).toBeLessThanOrEqual(5);
    for (const t of trozosMsgs) {
      expect(t.k).toBe("idioma-trozo");
      if (t.k === "idioma-trozo") {
        expect(t.digest).toBe(paquete.hash);
        expect(typeof t.n).toBe("number");
        expect(typeof t.datos).toBe("string");
      }
    }
  });

  it("Receptor procesa oferta, trozos (reordenados y repetidos) y completa con éxito", async () => {
    const paquete = await paquetePrueba100();
    const oferta = ofertaDe(paquete, 1024);
    const trozos = trocear(paquete, 1024);

    const receptor = new Receptor((p: unknown) => {
      const bruto = p as any;
      return bruto && bruto.codigo === "es-AR" && bruto.hash === paquete.hash;
    });

    const resOferta = receptor.alMensaje(oferta);
    expect(resOferta.estado).toBe("oferta");
    expect(resOferta.falta?.length).toBe(8);

    // Enviar trozos en orden aleatorio y repetidos
    const trozosReordenados = [trozos[2], trozos[0], trozos[0], trozos[1], ...trozos.slice(3)];

    let ultimoRes: any = null;
    for (const t of trozosReordenados) {
      const msgTrozo = {
        k: "idioma-trozo" as const,
        v: 1 as const,
        digest: t.hashPaquete,
        n: t.indice,
        datos: t.datos,
      };
      ultimoRes = receptor.alMensaje(msgTrozo);
    }

    expect(ultimoRes.estado).toBe("completo");
    expect(ultimoRes.paquete).toBeDefined();
    expect(ultimoRes.paquete?.codigo).toBe("es-AR");
    expect(ultimoRes.paquete?.hash).toBe(paquete.hash);
  });

  it("Receptor rechaza trozo manipulado o digest erróneo con estado error", async () => {
    const paquete = await paquetePrueba100();
    const oferta = ofertaDe(paquete);
    const trozos = trocear(paquete, 1024);

    const receptor = new Receptor(() => true);
    receptor.alMensaje(oferta);

    // Manipular un trozo (datos inválidos)
    const trozoMalo = {
      k: "idioma-trozo" as const,
      v: 1 as const,
      digest: paquete.hash,
      n: 0,
      datos: btoa("datos corruptos"),
    };

    // Enviar el resto bien y el primero corrupto
    for (let i = 1; i < trozos.length; i++) {
      receptor.alMensaje({
        k: "idioma-trozo",
        v: 1,
        digest: trozos[i].hashPaquete,
        n: trozos[i].indice,
        datos: trozos[i].datos,
      });
    }

    const resMalo = receptor.alMensaje(trozoMalo);
    expect(resMalo.estado).toBe("error");
  });

  it("textoConfirmar genera el mensaje correcto en español", async () => {
    const oferta = {
      k: "idioma-oferta" as const,
      v: 1 as const,
      codigo: "fr-FR",
      nombre: "Francés",
      trozos: 4,
      digest: "hash123",
      bytes: 2097152, // 2 MB
    };
    const texto = textoConfirmar(oferta, "NodoAstra");
    expect(texto).toContain("NodoAstra");
    expect(texto).toContain("Francés");
    expect(texto).toContain("2.00 MB");
    expect(texto).toContain("Solo se instala si lo aceptas");
  });
});
