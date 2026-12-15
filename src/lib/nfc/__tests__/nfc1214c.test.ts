import { describe, it, expect } from "vitest";
import {
  puntoDeEncuentro,
  puntosVisibles,
  fusionarPuntos,
  type PosicionExacta,
  type PuntoEncuentro,
} from "../ubicacion-encuentro";
import type { RegistroEncuentro } from "../encuentros";
import type { ViaAcercar } from "../respaldo";

const registroBase: RegistroEncuentro = {
  id: "enc1",
  neuronaId: "neurona-1",
  relacion: "cuenta_nueva",
  via: "nfc",
  en: 1_000_000,
  automaticas: [],
  ofrecidas: [],
  hechas: [],
  ubicacion: "publica",
};

const posicionValida: PosicionExacta = {
  lat: 40.4168,
  lon: -3.7038,
  precisionM: 10,
  en: 1_000_000,
};

describe("ubicacion-encuentro", () => {
  describe("puntoDeEncuentro", () => {
    it("devuelve null si ubicacion es 'no'", () => {
      const r: RegistroEncuentro = { ...registroBase, ubicacion: "no" };
      expect(puntoDeEncuentro(r, posicionValida, "recibido")).toBeNull();
    });

    it("devuelve null si pos es null", () => {
      expect(puntoDeEncuentro(registroBase, null, "recibido")).toBeNull();
    });

    it("devuelve null si lat está fuera de rango [-90, 90]", () => {
      const pos: PosicionExacta = { ...posicionValida, lat: 91 };
      expect(puntoDeEncuentro(registroBase, pos, "recibido")).toBeNull();
      const pos2: PosicionExacta = { ...posicionValida, lat: -91 };
      expect(puntoDeEncuentro(registroBase, pos2, "recibido")).toBeNull();
    });

    it("devuelve null si lon está fuera de rango [-180, 180]", () => {
      const pos: PosicionExacta = { ...posicionValida, lon: 181 };
      expect(puntoDeEncuentro(registroBase, pos, "recibido")).toBeNull();
      const pos2: PosicionExacta = { ...posicionValida, lon: -181 };
      expect(puntoDeEncuentro(registroBase, pos2, "recibido")).toBeNull();
    });

    it("devuelve null si lat o lon son NaN", () => {
      const pos: PosicionExacta = { ...posicionValida, lat: NaN };
      expect(puntoDeEncuentro(registroBase, pos, "recibido")).toBeNull();
      const pos2: PosicionExacta = { ...posicionValida, lon: NaN };
      expect(puntoDeEncuentro(registroBase, pos2, "recibido")).toBeNull();
    });

    it("devuelve null si la posición tiene más de 120 s de antigüedad respecto a r.en", () => {
      const pos: PosicionExacta = { ...posicionValida, en: 1_000_000 + 121_000 };
      expect(puntoDeEncuentro(registroBase, pos, "recibido")).toBeNull();
      const pos2: PosicionExacta = { ...posicionValida, en: 1_000_000 - 121_000 };
      expect(puntoDeEncuentro(registroBase, pos2, "recibido")).toBeNull();
    });

    it("devuelve PuntoEncuentro válido con todos los campos correctos para 'recibido'", () => {
      const punto = puntoDeEncuentro(registroBase, posicionValida, "recibido");
      expect(punto).not.toBeNull();
      expect(punto!.id).toBe("enc1:recibido");
      expect(punto!.neuronaId).toBe("neurona-1");
      expect(punto!.lat).toBe(40.4168);
      expect(punto!.lon).toBe(-3.7038);
      expect(punto!.en).toBe(1_000_000);
      expect(punto!.via).toBe("nfc");
      expect(punto!.visibilidad).toBe("publica");
      expect(punto!.origen).toBe("medida");
    });

    it("devuelve PuntoEncuentro válido para 'emitido'", () => {
      const punto = puntoDeEncuentro(registroBase, posicionValida, "emitido");
      expect(punto).not.toBeNull();
      expect(punto!.id).toBe("enc1:emitido");
    });

    it("respeta visibilidad 'privada' del registro", () => {
      const r: RegistroEncuentro = { ...registroBase, ubicacion: "privada" };
      const punto = puntoDeEncuentro(r, posicionValida, "recibido");
      expect(punto).not.toBeNull();
      expect(punto!.visibilidad).toBe("privada");
    });

    it("dos llamadas iguales dan el mismo id", () => {
      const p1 = puntoDeEncuentro(registroBase, posicionValida, "recibido");
      const p2 = puntoDeEncuentro(registroBase, posicionValida, "recibido");
      expect(p1?.id).toBe(p2?.id);
    });

    it("acepta lat/lon en los bordes exactos [-90,90] y [-180,180]", () => {
      const pos1: PosicionExacta = { ...posicionValida, lat: 90, lon: 180 };
      const pos2: PosicionExacta = { ...posicionValida, lat: -90, lon: -180 };
      expect(puntoDeEncuentro(registroBase, pos1, "recibido")).not.toBeNull();
      expect(puntoDeEncuentro(registroBase, pos2, "recibido")).not.toBeNull();
    });

    it("acepta posición con exactamente 120 s de diferencia", () => {
      const pos: PosicionExacta = { ...posicionValida, en: 1_000_000 + 120_000 };
      expect(puntoDeEncuentro(registroBase, pos, "recibido")).not.toBeNull();
      const pos2: PosicionExacta = { ...posicionValida, en: 1_000_000 - 120_000 };
      expect(puntoDeEncuentro(registroBase, pos2, "recibido")).not.toBeNull();
    });
  });

  describe("puntosVisibles", () => {
    const puntoPrivado: PuntoEncuentro = {
      id: "p1",
      neuronaId: "n1",
      lat: 1,
      lon: 1,
      en: 1,
      via: "nfc",
      visibilidad: "privada",
      origen: "medida",
    };
    const puntoPublico: PuntoEncuentro = {
      id: "p2",
      neuronaId: "n2",
      lat: 2,
      lon: 2,
      en: 2,
      via: "ble",
      visibilidad: "publica",
      origen: "medida",
    };

    it("'yo' ve privados y públicos", () => {
      const res = puntosVisibles([puntoPrivado, puntoPublico], "yo");
      expect(res).toHaveLength(2);
      expect(res.map((p) => p.id)).toEqual(["p1", "p2"]);
    });

    it("'otro' solo ve públicos", () => {
      const res = puntosVisibles([puntoPrivado, puntoPublico], "otro");
      expect(res).toHaveLength(1);
      expect(res[0].id).toBe("p2");
    });

    it("devuelve array vacío si no hay puntos que coincidan", () => {
      expect(puntosVisibles([puntoPrivado], "otro")).toEqual([]);
      expect(puntosVisibles([], "yo")).toEqual([]);
    });

    it("no muta el array original", () => {
      const arr = [puntoPrivado, puntoPublico];
      puntosVisibles(arr, "otro");
      expect(arr).toHaveLength(2);
    });
  });

  describe("fusionarPuntos", () => {
    const a: PuntoEncuentro = {
      id: "a",
      neuronaId: "n1",
      lat: 1,
      lon: 1,
      en: 1000,
      via: "nfc",
      visibilidad: "publica",
      origen: "medida",
    };
    const b: PuntoEncuentro = {
      id: "b",
      neuronaId: "n2",
      lat: 2,
      lon: 2,
      en: 2000,
      via: "ble",
      visibilidad: "publica",
      origen: "medida",
    };
    const c: PuntoEncuentro = {
      id: "c",
      neuronaId: "n3",
      lat: 3,
      lon: 3,
      en: 3000,
      via: "qr",
      visibilidad: "privada",
      origen: "medida",
    };

    it("une sin repetir id", () => {
      const res = fusionarPuntos([a, b], [b, c]);
      expect(res.map((p) => p.id)).toEqual(["c", "b", "a"]);
    });

    it("ordena por en más reciente primero", () => {
      const res = fusionarPuntos([a], [b]);
      expect(res[0].id).toBe("b");
      expect(res[1].id).toBe("a");
    });

    it("recorta a max (por defecto 200)", () => {
      const muchos = Array.from({ length: 250 }, (_, i) => ({
        ...a,
        id: `p${i}`,
        en: i,
      }));
      const res = fusionarPuntos(muchos, []);
      expect(res).toHaveLength(200);
      expect(res[0].id).toBe("p249");
    });

    it("respeta max personalizado", () => {
      const res = fusionarPuntos([a, b, c], [], 2);
      expect(res).toHaveLength(2);
      expect(res.map((p) => p.id)).toEqual(["c", "b"]);
    });

    it("no muta los arrays de entrada", () => {
      const arr1 = [a];
      const arr2 = [b];
      fusionarPuntos(arr1, arr2);
      expect(arr1).toHaveLength(1);
      expect(arr2).toHaveLength(1);
    });

    it("maneja arrays vacíos", () => {
      expect(fusionarPuntos([], [])).toEqual([]);
      expect(fusionarPuntos([a], [])).toHaveLength(1);
      expect(fusionarPuntos([], [b])).toHaveLength(1);
    });
  });
});
