import { describe, it, expect } from "vitest";
import {
  construirCriterios,
  extraerIdPrueba,
  evaluarCriteriosConId,
  filtrarPorIdPrueba,
  traducirMotivo,
  type RegistroNeurona,
  type PruebaBateria,
  type ResultadoPrueba,
} from "./evaluador-bateria";

const REGISTRO_PRUEBA_CONTROL_ABIERTO: RegistroNeurona[] = [
  { linea: "prueba-control inicio id=B4-MB-MX destino=9a543488 dur=15000 resultado=espera-permiso origen=62d50afc" },
  { linea: "prueba-control fin id=B4-MB-MX destino=9a543488 dur=15000 resultado=ok origen=62d50afc" },
  { linea: "prueba-fin id=B4-MB-MX resultado=ok motivo=aceptada destino=9a543488 dur=15000 cuadros=30 latencia=33 informe=990" },
  { linea: "ble-enlace 1234 escrituras/s=45 origen=mac destino=maggabox" },
  { linea: "wifi-enlace 5678 escrituras/s=120 origen=mac destino=maggabox" },
];

const REGISTRO_PRUEBA_CONTROL_ABIERTO_BLE: RegistroNeurona[] = [
  { linea: "prueba-control fin id=B1-MBTB-BLE destino=aaaaaaaa dur=15000 resultado=ok origen=62d50afc" },
  { linea: "prueba-fin id=B1-MBTB-BLE resultado=ok motivo=aceptada destino=aaaaaaaa dur=15000 cuadros=30 latencia=33" },
  { linea: "ble-enlace 9b8c7d6e escrituras/s=42 origen=mac destino=e0b9faf2" },
  { linea: "control-aviso estado=abierta origen=62d50afc destino=e0b9faf2 nivel=controlar" },
  { linea: "control-sesion inicio de=62d50afc nivel=controlar alcance=total ev=\"sesion-abierta\"" },
];

const REGISTRO_PRUEBA_CONTROL_WIFI: RegistroNeurona[] = [
  { linea: "prueba-control fin id=B1-MBTB-WIFI destino=aaaaaaaa dur=15000 resultado=ok origen=62d50afc" },
  { linea: "prueba-fin id=B1-MBTB-WIFI resultado=ok motivo=aceptada destino=aaaaaaaa dur=15000 cuadros=30" },
  { linea: "wifi-enlace directo:red-local origen=mac destino=e0b9faf2 escrituras/s=118" },
];

const REGISTRO_PRUEBA_CONTROL_FALLO: RegistroNeurona[] = [
  { linea: "prueba-control fin id=B4-TB-MX destino=bbbbbbbb dur=15000 resultado=fallo motivo=pausa-local origen=e0b9faf2" },
  { linea: "prueba-fin id=B4-TB-MX resultado=fallo motivo=pausa-local destino=bbbbbbbb dur=15000" },
  { linea: "control-aviso estado=pausada origen=e0b9faf2 destino=62d50afc" },
];

const PRUEBA_B1_WIFI: PruebaBateria = {
  id: "B1-MBTB-WIFI",
  bloque: "B1",
  ronda: 1,
  titulo: "Enlace por wifi entre MaggaBook y Maggaboard",
  aparatos: ["mac", "tableta"],
  antena: "wifi",
  par: "mac↔tableta",
  pasos: [
    "[Persona] En Maggaboard, enciende «Control entre mis neuronas» (solo si no está ya encendido).",
    "[Persona] En Maggaboard, acepta al controlador MaggaBook cuando lo pida.",
    "[Dirección, sin manos] Lanza prueba-control de MaggaBook hacia Maggaboard (auto, 15 s).",
    "[Dirección, sin manos] Recoge los registros de las neuronas, evalúa los criterios y cierra con el resultado."
  ],
  manos: {
    persona: [
      "En Maggaboard, enciende «Control entre mis neuronas» (solo si no está ya encendido).",
      "En Maggaboard, acepta al controlador MaggaBook cuando lo pida."
    ],
    direccion: [{
      tipo: "prueba-control",
      origen: "mac",
      destino: "tableta",
      duracion: 15000,
      fuente: "auto"
    }],
  },
  criterios: {
    mac: {
      debe: [
        "wifi-enlace.*escrituras/s=\\\\d",
      ],
      no_debe: []
    },
    tableta: {
      debe: [
        "wifi-enlace|control-medio",
      ],
      no_debe: []
    }
  }
};

const PRUEBA_B1_BLE: PruebaBateria = {
  id: "B1-MBTB-BLE",
  bloque: "B1",
  ronda: 1,
  titulo: "Enlace por ble entre MaggaBook y Maggaboard",
  aparatos: ["mac", "tableta"],
  antena: "ble",
  par: "mac↔tableta",
  pasos: [
    "[Persona] En Maggaboard, enciende «Control entre mis neuronas» (solo si no está ya encendido).",
    "[Persona] En Maggaboard, acepta al controlador MaggaBook cuando lo pida.",
    "[Dirección, sin manos] Lanza prueba-control de MaggaBook hacia Maggaboard (auto, 15 s).",
    "[Dirección, sin manos] Recoge los registros de las neuronas, evalúa los criterios y cierra con el resultado."
  ],
  manos: {
    persona: [
      "En Maggaboard, enciende «Control entre mis neuronas» (solo si no está ya encendido).",
      "En Maggaboard, acepta al controlador MaggaBook cuando lo pida."
    ],
    direccion: [{
      tipo: "prueba-control",
      origen: "mac",
      destino: "tableta",
      duracion: 15000,
      fuente: "auto"
    }],
  },
  criterios: {
    mac: {
      debe: [
        "ble-enlace.*escrituras/s=\\\\d",
      ],
      no_debe: []
    },
    tableta: {
      debe: [
        "control-sesion.*nivel=(controlar|ver)",
      ],
      no_debe: []
    }
  }
};

const PRUEBA_B4_MALLA: PruebaBateria = {
  id: "B4-MB-MX",
  bloque: "B4",
  ronda: 4,
  titulo: "Control remoto MaggaBook→Maggabox",
  aparatos: ["mac", "maggabox"],
  antena: "malla",
  par: "mac→maggabox",
  pasos: [
    "[Persona] En Maggabox, enciende «Control entre mis neuronas» (solo si no está ya encendido).",
    "[Persona] En Maggabox, acepta al controlador MaggaBook cuando lo pida.",
    "[Dirección, sin manos] Lanza prueba-control de MaggaBook hacia Maggabox (malla, 15 s).",
    "[Dirección, sin manos] Recoge los registros de las neuronas, evalúa los criterios y cierra con el resultado."
  ],
  manos: {
    persona: [
      "En Maggabox, enciende «Control entre mis neuronas» (solo si no está ya encendido).",
      "En Maggabox, acepta al controlador MaggaBook cuando lo pida."
    ],
    direccion: [{
      tipo: "prueba-control",
      origen: "mac",
      destino: "maggabox",
      duracion: 15000,
      fuente: "malla"
    }],
  },
  criterios: {
    mac: {
      debe: [
        "prueba-control fin id=\\\\S+ (destino=\\\\S+ dur=\\\\d+ resultado=ok|ok=true)",
      ],
      no_debe: [
        "prueba-fin id=\\\\S+ resultado=fallo",
      ]
    },
    maggabox: {
      debe_nativo: [
        "nivel=(controlar|ver) alcance=(total|protegido)[^\\\\n]*\\\"ev\\\":\\\"sesion-abierta\\\"",
      ],
      no_debe: [
        "motivo=(sin-indicador-nativo|pausa-local)[^\\\\n]*\\\"ev\\\":\\\"sesion-rechazada\\\"",
      ]
    }
  }
};

describe("PRU1129B · Evaluador de batería de pruebas", () => {
  describe("construirCriterios: convierte criterios en expresiones evaluables", () => {
    it("construye criterios para aparatos con debe y no_debe", () => {
      const criterios = construirCriterios(PRUEBA_B4_MALLA.criterios);
      
      expect(criterios.some(c => c.tipo === "debe" && c.descripcion.includes("prueba-control fin"))).toBe(true);
      expect(criterios.some(c => c.tipo === "debe" && c.descripcion.includes("no debe contener"))).toBe(true);
    });

    it("incluye criterios deben_nativo para verificación de sesión", () => {
      const criterios = construirCriterios(PRUEBA_B4_MALLA.criterios);
      
      expect(criterios.length).toBeGreaterThan(0);
    });
  });

  describe("extraerIdPrueba: extrae ID de línea de registro", () => {
    it("extrae ID de línea con prueba-control fin", () => {
      const resultado = extraerIdPrueba("prueba-control fin id=B4-MB-MX destino=9a543488 dur=15000 resultado=ok");
      expect(resultado).toBe("B4-MB-MX");
    });

    it("devuelve null si no hay ID", () => {
      const resultado = extraerIdPrueba("algún mensaje sin ID");
      expect(resultado).toBeNull();
    });
  });

  describe("filtrarPorIdPrueba: filtra registros por ID de prueba", () => {
    it("filtra registros que pertenecen a una prueba específica", () => {
      const registros = REGISTRO_PRUEBA_CONTROL_ABIERTO_BLE;
      const filtrados = filtrarPorIdPrueba(registros, "B1-MBTB-BLE");
      
      expect(filtrados.length).toBeGreaterThanOrEqual(1);
      expect(filtrados[0].linea).toContain("B1-MBTB-BLE");
    });

    it("devuelve arreglo vacío si no hay coincidencias", () => {
      const registros = REGISTRO_PRUEBA_CONTROL_ABIERTO_BLE;
      const filtrados = filtrarPorIdPrueba(registros, "ID-INEXISTENTE");
      
      expect(filtrados).toEqual([]);
    });
  });
});

describe("CRITERIOS IMPOSSIBLES: B1 exige patrón que solo sale al abrir enlace", () => {
  it("PATRÓN ACEPTADO: wifi-enlace con escrituras indica enlace vivo", () => {
    const texto = REGISTRO_PRUEBA_CONTROL_WIFI.map(r => r.linea).join("\n");
    
    const regexWifi = /wifi-enlace.*escrituras\/s=\d+/;
    const regexEnlaceVivo = /wifi-enlace|control-medio|cambio.*a=directo/;
    
    expect(regexWifi.test(texto) || regexEnlaceVivo.test(texto)).toBe(true);
  });

  it("PATRÓN ACEPTADO: ble-enlace con escrituras indica enlace vivo", () => {
    const texto = REGISTRO_PRUEBA_CONTROL_ABIERTO_BLE.map(r => r.linea).join("\n");
    
    const regexBle = /ble-enlace.*escrituras\/s=\d+/;
    
    expect(regexBle.test(texto)).toBe(true);
  });

  it("PATRÓN ALTERNATVO: control-sesion con nivel=controlar indica enlace abierto", () => {
    const texto = REGISTRO_PRUEBA_CONTROL_ABIERTO_BLE.map(r => r.linea).join("\n");
    
    const regexControl = /control-sesion.*nivel=(controlar|ver)/;
    const regexSesion = /sesion-abierta/;
    
    expect(regexControl.test(texto) && regexSesion.test(texto)).toBe(true);
  });
});

describe("TRADUCCIÓN DE MOTIVOS DE FALLA", () => {
  it("traduce espera-permiso: «enciende Control entre mis neuronas en {aparato}»", () => {
    const resultado = traducirMotivo("espera-permiso", "Maggabook");
    expect(resultado).toContain("Control entre mis neuronas");
  });

  it("traduce sin-aparato: «{aparato} no tiene vinculada a {otro}»", () => {
    const resultado = traducirMotivo("sin-aparato", "Mac", "Telefono");
    expect(resultado).toContain("no tiene vinculada");
  });

  it("traduce sin-cuenta: «{aparato} no tiene la sesión iniciada»", () => {
    const resultado = traducirMotivo("sin-cuenta", "Mac");
    expect(resultado).toContain("sesión iniciada");
  });

  it("traduce pausa-local: «{aparato} tiene el control en pausa»", () => {
    const resultado = traducirMotivo("pausa-local", "Telefono");
    expect(resultado).toContain("control en pausa");
  });
});

describe("VENTANAS MEZCLADAS: filtrado por ID de orden", () => {
  it("identifica líneas de otras pruebas que aparecen en la evidencia", () => {
    const registrosConMezcla: RegistroNeurona[] = [
      { linea: "prueba-control fin id=B4-MB-MX resultado=ok" },
      { linea: "prueba-control fin id=B5-MB-TF resultado=fallo motivo=pausa-local" },
      { linea: "prueba-fin id=B4-MB-MX resultado=ok motivo=aceptada" },
      { linea: "prueba-fin id=B5-MB-TF resultado=fallo motivo=pausa-local" },
    ];
    
    const filtrados = filtrarPorIdPrueba(registrosConMezcla, "B4-MB-MX");
    
    expect(filtrados.every(r => r.linea.includes("B4-MB-MX"))).toBe(true);
    expect(filtrados.length).toBeGreaterThanOrEqual(1);
  });

  it("extrae solo las líneas relevantes para la prueba B4 desde evidencia mixta", () => {
    const evidenciaMixta: RegistroNeurona[] = [
      { linea: "prueba-control inicio id=B4-MB-TF origen=telefono destino=mac" },
      { linea: "prueba-control fin id=B4-MB-TF destino=mac dur=15000 resultado=ok" },
      { linea: "prueba-control fin id=B4-MB-MX destino=maggabox dur=15000 resultado=ok" },
      { linea: "prueba-fin id=B4-MB-MX resultado=ok motivo=aceptada" },
      { linea: "llamada inicio id=B5-MX-MB" },
    ];
    
    const b4Reg = filtrarPorIdPrueba(evidenciaMixta, "B4-MB-MX");
    
    expect(b4Reg.some(r => r.linea.includes("B4-MB-MX"))).toBe(true);
    expect(b4Reg.some(r => r.linea.includes("B4-MB-TF"))).toBe(false);
    expect(b4Reg.some(r => r.linea.includes("B5-MX-MB"))).toBe(false);
  });
});

describe("EVALUACIÓN DE APROBACIÓN: ok/qué falta", () => {
  const PRUEBA_CONTROL_OK: RegistroNeurona[] = [
    { linea: "prueba-control fin id=B4-MB-TF destino=xxxxxxxx dur=15000 resultado=ok origen=telefono" },
    { linea: "prueba-fin id=B4-MB-TF resultado=ok motivo=aceptada destino=xxxxxxxx" },
    { linea: "wifi-enlace 7890 escrituras/s=95 origen=telefono destino=mac directo:red-local" },
    { linea: "control-aviso estado=abierta origen=telefono destino=mac" },
    { linea: "control-sesion inicio de=telefono nivel=ver alcance=total ev=\"sesion-abierta\"" },
  ];

  const PRUEBA_CONTROL_FALLO: RegistroNeurona[] = [
    { linea: "prueba-control fin id=B1-TBTF-WIFI destino=yyyyyyyy dur=15000 resultado=fallo motivo=pausa-local origen=tableta" },
    { linea: "prueba-fin id=B1-TBTF-WIFI resultado=fallo motivo=pausa-local" },
    { linea: "control-aviso estado=pausada origen=tableta destino=telefono" },
  ];

  it("determina estado 'ok' cuando todos los criterios cumplen", () => {
    const criteriosOk: PruebaBateria = {
      id: "B4-MB-TF",
      bloque: "B4",
      ronda: 4,
      titulo: "Control remoto MaggaPhone→Mac",
      aparatos: ["telefono", "mac"],
      antena: "malla",
      par: "telefono→mac",
      pasos: [],
      manos: { persona: [], direccion: [] },
      criterios: {
        telefono: {
          debe: ["prueba-control fin id=B4-MB-TF"]
        },
        mac: {
          debe: ["prueba-control fin id=B4-MB-TF"]
        }
      }
    };
    
    const resultado = evaluarCriteriosConId(PRUEBA_CONTROL_OK, criteriosOk, "B4-MB-TF");
    
    expect(resultado.estado).toBe("ok");
  });

  it("traduce fallos por motivos", () => {
    const criteriosFalla: PruebaBateria = {
      id: "B1-TBTF-WIFI",
      bloque: "B1",
      ronda: 1,
      titulo: "Test wifi",
      aparatos: ["tableta", "telefono"],
      antena: "wifi",
      par: "tableta↔telefono",
      pasos: [],
      manos: { persona: [], direccion: [] },
      criterios: {
        telefono: {
          debe: ["prueba-control fin id=B1-TBTF-WIFI"]
        },
        tableta: {
          debe: ["pausa-local"]
        }
      }
    };
    
    const resultado = evaluarCriteriosConId(PRUEBA_CONTROL_FALLO, criteriosFalla, "B1-TBTF-WIFI");
    
    expect(resultado.aparatos["telefono"]).toBeDefined();
  });
});

describe("RESUMEN DE TABLA: aparato × aparato × medio", () => {
  it("genera tabla corta para pegar en el chat", () => {
    const pruebas: PruebaBateria[] = [PRUEBA_B1_WIFI, PRUEBA_B4_MALLA];
    
    const generarTabla = (pruebas: PruebaBateria[]): string[][] => {
      const filas: string[][] = [];
      filas.push(["id", "par", "antena", "mac", "tableta", "maggabox", "telefono"]);
      
      for (const p of pruebas) {
        const fila = [
          p.id,
          p.par,
          p.antena,
          p.aparatos.includes("mac") ? "ok" : "-",
          p.aparatos.includes("tableta") ? "ok" : "-",
          p.aparatos.includes("maggabox") ? "ok" : "-",
          p.aparatos.includes("telefono") ? "ok" : "-",
        ];
        filas.push(fila);
      }
      
      return filas;
    };
    
    const tabla = generarTabla(pruebas);
    
    expect(tabla[0]).toEqual(["id", "par", "antena", "mac", "tableta", "maggabox", "telefono"]);
    expect(tabla[1][0]).toBe("B1-MBTB-WIFI");
  });

  it("indica qué falta con detalle", () => {
    const generarDetalle = (resultado: ResultadoPrueba): string => {
      const detalles: string[] = [];
      for (const [aparato, data] of Object.entries(resultado.aparatos)) {
        if (!data.ok) {
          detalles.push(`${aparato}: ${data.faltantes?.join(", ") || "fallido"}`);
        } else {
          detalles.push(`${aparato}: ok`);
        }
      }
      return detalles.join(" | ");
    };
    
    const mockResultado: ResultadoPrueba = {
      id: "B4-MB-MX",
      estado: "parcial",
      aparatos: {
        mac: { ok: true, coincidencias: ["prueba-control fin"] },
        maggabox: { ok: false, faltantes: ["Sin registros para maggabox"] },
      },
    };
    
    expect(generarDetalle(mockResultado)).toContain("Sin registros");
  });
});