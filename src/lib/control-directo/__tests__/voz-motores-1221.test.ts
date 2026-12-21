import { describe, it, expect } from "vitest";
import { motorOidoControl } from "../voz-motores";
import { MotorOidoId } from "../../aurora/stt-oss/motores-oido";

describe("motorOidoControl", () => {
  it("soloLocal:true y solo 'malla' disponible -> motor:null, faltaInstalar definido", () => {
    const ajustes = { soloLocal: true, idioma: "es" };
    const disponibles: MotorOidoId[] = ["malla"];
    const medidas = {};
    const resultado = motorOidoControl(ajustes, disponibles, medidas);
    expect(resultado.motor).toBeNull();
    expect(resultado.faltaInstalar).toBeDefined();
  });

  it("soloLocal:true con parakeet-v3 y whisper-web -> elige el más rápido", () => {
    const ajustes = { soloLocal: true, idioma: "es" };
    const disponibles: MotorOidoId[] = ["parakeet-v3", "whisper-web"]; // whisper-web es endpoint, no local
    const medidas = { "parakeet-v3": 100, "whisper-web": 50 };
    const resultado = motorOidoControl(ajustes, disponibles, medidas);
    // parakeet es local, whisper-web no.
    expect(resultado.motor).toBe("parakeet-v3");
  });

  it("soloLocal:false sin locales -> elige 'malla' o 'navegador'", () => {
    const ajustes = { soloLocal: false, idioma: "es" };
    const disponibles: MotorOidoId[] = ["malla", "navegador"];
    const medidas = { "malla": 200, "navegador": 100 };
    const resultado = motorOidoControl(ajustes, disponibles, medidas);
    expect(resultado.motor).toBe("navegador");
  });

  it("idioma 'en' no elige un motor que solo sabe español (si hubiera)", () => {
     // Ajustar disponibilidad para probar que no elige un motor solo 'es'
     const ajustes = { soloLocal: false, idioma: "en" };
     const disponibles: MotorOidoId[] = ["phonon-2"]; // phonon-2 sabe es/en
     const medidas = {};
     const resultado = motorOidoControl(ajustes, disponibles, medidas);
     expect(resultado.motor).toBe("phonon-2");
  });
});
