export interface CriterioAparato {
  debe?: string[];
  deben_nativo?: string[];
  no_debe?: string[];
}

export interface CriteriosPrueba {
  [aparato: string]: CriterioAparato;
}

export interface OrdenPrueba {
  tipo: "prueba-control";
  origen: string;
  destino: string;
  duracion: number;
  fuente: "auto" | "malla" | "ble" | "wifi";
}

export interface PruebaBateria {
  id: string;
  bloque: string;
  ronda: number;
  titulo: string;
  aparatos: string[];
  antena: string;
  par: string;
  pasos: string[];
  manos: {
    persona: string[];
    direccion: OrdenPrueba[];
    pendiente_automatizar?: boolean;
  };
  criterios: CriteriosPrueba;
}

export interface BateriaPruebas {
  bateria: string;
  descripcion: string;
  pruebas: PruebaBateria[];
}

export interface RegistroNeurona {
  linea: string;
  timestamp?: Date;
}

export interface ResultadoPrueba {
  id: string;
  estado: "ok" | "parcial" | "fallido";
  aparatos: {
    [aparato: string]: {
      ok: boolean;
      coincidencias?: string[];
      faltantes?: string[];
      motivos?: string[];
    };
  };
  motivos_falla?: string[];
}

export interface ResumenBateria {
  bateria: string;
  total: number;
  ok: number;
  parcial: number;
  fallido: number;
  resultados: ResultadoPrueba[];
  tabla: string[][];
}

export interface CriterioEvaluacion {
  regex: RegExp;
  tipo: "debe";
  descripcion: string;
}

export interface CriterioTraduccion {
  origen: string;
  traduccion: string;
}

export const TRADUCCION_MOTIVOS: CriterioTraduccion[] = [
  { origen: "espera-permiso", traduccion: "enciende Control entre mis neuronas en {aparato}" },
  { origen: "sin-aparato", traduccion: "{aparato} no tiene vinculada a {otro}" },
  { origen: "sin-cuenta", traduccion: "{aparato} no tiene la sesión iniciada" },
  { origen: "pausa-local", traduccion: "{aparato} tiene el control en pausa" },
];

export function construirCriterios(criterios: CriteriosPrueba): CriterioEvaluacion[] {
  const resultados: CriterioEvaluacion[] = [];
  
  for (const [aparato, crit] of Object.entries(criterios)) {
    if (crit.debe) {
      for (const regexStr of crit.debe) {
        resultados.push({
          regex: new RegExp(regexStr),
          tipo: "debe",
          descripcion: `${aparato}: debe contener "${regexStr}"`,
        });
      }
    }
    if (crit.deben_nativo) {
      for (const regexStr of crit.deben_nativo) {
        resultados.push({
          regex: new RegExp(regexStr),
          tipo: "debe",
          descripcion: `${aparato} (nativo): debe contener "${regexStr}"`,
        });
      }
    }
    if (crit.no_debe) {
      for (const regexStr of crit.no_debe) {
        resultados.push({
          regex: new RegExp(regexStr),
          tipo: "debe",
          descripcion: `${aparato}: no debe contener "${regexStr}"`,
        });
      }
    }
  }
  
  return resultados;
}

export function extraerIdPrueba(linea: string): string | null {
  const match = linea.match(/prueba-control fin id=(\S+)/);
  return match ? match[1] : null;
}

export function extraerResultadoPrueba(linea: string): { ok: boolean; motivo?: string } | null {
  const match = linea.match(/prueba-control fin id=(\S+).*(ok=true|ok=false|motivo=(\S+))/);
  if (!match) return null;
  
  if (linea.includes("ok=true")) {
    return { ok: true };
  }
  
  const motivo_match = linea.match(/motivo=(\S+)/);
  return { ok: false, motivo: motivo_match ? motivo_match[1] : undefined };
}

export function buscarLineasPrueba(registros: RegistroNeurona[], idPrueba: string): RegistroNeurona[] {
  const regex = new RegExp(`prueba-control\\s+.*id=${idPrueba}|prueba-fin\\s+id=${idPrueba}`);
  return registros.filter(r => regex.test(r.linea));
}

export function evaluarCriteriosConId(
  registros: RegistroNeurona[],
  prueba: PruebaBateria,
  idPrueba: string
): ResultadoPrueba {
  const lineasEspecificas = registros.filter(r => 
    r.linea.includes(`id=${idPrueba}`) && 
    (r.linea.includes("prueba-control fin") || r.linea.includes("control-sesion") || 
     r.linea.includes("prueba-fin") || r.linea.includes("control-aviso"))
  );
  
  const lineasFiltradas: RegistroNeurona[] = [];
  for (const l of lineasEspecificas) {
    if (l.linea.includes("fin id=") || l.linea.includes(" inicio id=")) {
      if (l.linea.includes(idPrueba)) {
        lineasFiltradas.push(l);
      }
    }
  }
  
  const criterios = construirCriterios(prueba.criterios);
  
  const resultado: ResultadoPrueba = {
    id: idPrueba,
    estado: "ok",
    aparatos: {},
  };
  
  for (const aparato of prueba.aparatos) {
    resultado.aparatos[aparato] = { ok: true, coincidencias: [] };
  }
  
  const textoCompleto = lineasFiltradas.map(l => l.linea).join("\n");
  
  for (const crit of criterios) {
    const coincide = crit.regex.test(textoCompleto);
    const aparatoEnCrit = crit.descripcion.split(":")[0];
    
    if (crit.tipo === "debe") {
      if (!coincide) {
        if (!resultado.aparatos[aparatoEnCrit].ok) {
          resultado.aparatos[aparatoEnCrit].faltantes = 
            resultado.aparatos[aparatoEnCrit].faltantes || [];
          resultado.aparatos[aparatoEnCrit].faltantes!.push(crit.descripcion);
        } else {
          resultado.aparatos[aparatoEnCrit].faltantes = [crit.descripcion];
        }
        if (resultado.aparatos[aparatoEnCrit].ok) {
          resultado.aparatos[aparatoEnCrit].ok = false;
        }
      } else {
        if (!resultado.aparatos[aparatoEnCrit].coincidencias) {
          resultado.aparatos[aparatoEnCrit].coincidencias = [];
        }
        resultado.aparatos[aparatoEnCrit].coincidencias.push(crit.descripcion);
      }
    }
  }
  
  for (const [aparato, data] of Object.entries(resultado.aparatos)) {
    if (!data.ok) {
      if (resultado.estado === "ok") resultado.estado = "parcial";
    }
  }
  
  for (const aparato of prueba.aparatos) {
    if (!resultado.aparatos[aparato]) {
      resultado.aparatos[aparato] = { ok: false, faltantes: [`Sin registros para ${aparato}`] };
      resultado.estado = "fallido";
    }
  }
  
  return resultado;
}

export interface RegistroPorAparato {
  [aparato: string]: RegistroNeurona[];
}

export function agruparRegistrosPorAparato(
  registros: RegistroNeurona[],
  prueba: PruebaBateria
): RegistroPorAparato {
  const resultado: RegistroPorAparato = {};
  
  for (const aparato of prueba.aparatos) {
    resultado[aparato] = [];
  }
  
  for (const registro of registros) {
    for (const aparato of prueba.aparatos) {
      if (registro.linea.toLowerCase().includes(aparato) ||
          registro.linea.includes(`ble-enlace`) ||
          registro.linea.includes(`wifi-enlace`) ||
          registro.linea.includes(`malla-enlace`) ||
          (registro.linea.includes("prueba-control fin") && 
           (registro.linea.includes("origen=") || registro.linea.includes("destino=")))) {
        const yaContiene = resultado[aparato].some(r => r.linea === registro.linea);
        if (!yaContiene) {
          resultado[aparato].push(registro);
        }
      }
    }
  }
  
  return resultado;
}

export function filtrarPorIdPrueba(registros: RegistroNeurona[], idPrueba: string): RegistroNeurona[] {
  return registros.filter(r => 
    r.linea.includes(`id=${idPrueba}`) && 
    (r.linea.includes("fin id=") || r.linea.includes(" inicio id="))
  );
}

export function traducirMotivo(motivo: string, aparato: string, otroAparato?: string): string {
  const traduccion = TRADUCCION_MOTIVOS.find(m => m.origen === motivo);
  if (!traduccion) return motivo;
  
  let resultado = traduccion.traduccion;
  resultado = resultado.replace("{aparato}", aparato);
  resultado = resultado.replace("{otro}", otroAparato || "el otro");
  
  return resultado;
}