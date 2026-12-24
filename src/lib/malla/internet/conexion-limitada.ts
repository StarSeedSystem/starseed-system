import { EstadoConexion, FuenteLimitada } from './tipos';

type EntradaClasificacion = {
  declarada?: boolean | null;
  /** «No es de pago» se dijo estando en una red de pago (`esRedDePago`): vale también ahí. */
  declaradaEnDePago?: boolean;
  nativaMedida?: boolean | null;
  tipo?: string;
  saveData?: boolean;
  effectiveType?: string;
};

type ResultadoClasificacion = {
  estado: EstadoConexion;
  fuente: FuenteLimitada;
  motivo: string;
};

/** El sistema o el navegador dicen que esta red tiene límite, o son datos móviles. */
export function esRedDePago(red: { nativaMedida?: boolean | null; tipo?: string }): boolean {
  return red.nativaMedida === true || red.tipo === 'cellular';
}

export function clasificarConexion(entrada: EntradaClasificacion): ResultadoClasificacion {
  if (entrada.declarada !== null && entrada.declarada !== undefined) {
    if (entrada.declarada === true) {
      return {
        estado: 'limitada',
        fuente: 'declarada',
        motivo: 'La persona declaró que es conexión limitada',
      };
    }
    // INT1222-Z · Se guarda una vez por aparato: dicho en el Wi-Fi de casa, no puede gastar los datos móviles al salir.
    if (entrada.declarada === false && (entrada.declaradaEnDePago || !esRedDePago(entrada))) {
      return {
        estado: 'no-limitada',
        fuente: 'declarada',
        motivo: 'La persona declaró que la conexión no es limitada',
      };
    }
  }

  if (entrada.nativaMedida !== null && entrada.nativaMedida !== undefined) {
    if (entrada.nativaMedida === true) {
      return {
        estado: 'limitada',
        fuente: 'nativa',
        motivo: 'La marca de red indica conexión limitada',
      };
    }
    // Un «sin límite» del sistema no tapa los datos móviles ni el ahorro de datos: ahí manda lo prudente.
    if (entrada.nativaMedida === false && entrada.tipo !== 'cellular' && entrada.saveData !== true) {
      return {
        estado: 'no-limitada',
        fuente: 'nativa',
        motivo: 'La marca de red indica conexión no limitada',
      };
    }
  }

  const tipo = entrada.tipo;
  const saveData = entrada.saveData;
  const effectiveType = entrada.effectiveType;

  const tiposLimitados = ['cellular'];
  const tiposNoLimitados = ['wifi', 'ethernet'];
  const tiposLimitadosEf = ['slow-2g', '2g'];

  if (tipo !== undefined && tipo !== null) {
    if (tiposLimitados.includes(tipo)) {
      return {
        estado: 'limitada',
        fuente: 'navegador',
        motivo: 'El tipo de conexión indica limitación (celular)',
      };
    }
    if (tiposNoLimitados.includes(tipo)) {
      if (saveData === true) {
        return {
          estado: 'limitada',
          fuente: 'navegador',
          motivo: 'Modo ahorro de datos activado',
        };
      }
      return {
        estado: 'no-limitada',
        fuente: 'navegador',
        motivo: 'Conexión por WiFi o Ethernet',
      };
    }
  }

  if (saveData === true) {
    return {
      estado: 'limitada',
      fuente: 'navegador',
      motivo: 'Modo ahorro de datos activado',
    };
  }

  if (effectiveType !== undefined && effectiveType !== null) {
    if (tiposLimitadosEf.includes(effectiveType)) {
      return {
        estado: 'limitada',
        fuente: 'navegador',
        motivo: 'Tipo de conectividad efectiva es 2G',
      };
    }
  }

  return {
    estado: 'desconocida',
    fuente: 'ninguna',
    motivo: 'No hay señal suficiente para determinar si la conexión es limitada',
  };
}