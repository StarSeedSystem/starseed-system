export interface AccionHistorial {
  id: string;
  tipo: "ruta" | "ventana" | "seccion" | "accion";
  etiqueta: string;
  deshacer?: () => void;
  rehacer?: () => void;
}

export interface OpcionesHistorial {
  maxTam?: number;
}

export interface HistorialAcciones {
  registrar(accion: Omit<AccionHistorial, "id">): void;
  atras(): AccionHistorial | null;
  deshacer(): boolean;
  rehacer(): boolean;
  actual(): AccionHistorial | null;
  elementos(): AccionHistorial[];
}

export function crearHistorialAcciones(opciones: OpcionesHistorial = {}): HistorialAcciones {
  const maxTam = opciones.maxTam || 50;
  let pila: AccionHistorial[] = [];
  let indiceActual = -1;

  return {
    registrar(accionData) {
      const nueva: AccionHistorial = {
        id: Math.random().toString(36).substring(2, 9),
        ...accionData,
      };

      // Sin duplicar entradas seguidas iguales
      if (
        indiceActual >= 0 &&
        pila[indiceActual].tipo === nueva.tipo &&
        pila[indiceActual].etiqueta === nueva.etiqueta
      ) {
        return;
      }

      // Rama nueva tras deshacer borra el rehacer (corta la pila hacia adelante)
      pila = pila.slice(0, indiceActual + 1);
      pila.push(nueva);

      if (pila.length > maxTam) {
        pila.shift();
      } else {
        indiceActual++;
      }
    },
    atras() {
      if (indiceActual > 0) {
        indiceActual--;
        return pila[indiceActual];
      }
      return null;
    },
    deshacer() {
      if (indiceActual >= 0 && pila[indiceActual]?.deshacer) {
        pila[indiceActual].deshacer!();
        return true;
      }
      return false;
    },
    rehacer() {
      if (indiceActual >= 0 && pila[indiceActual]?.rehacer) {
        pila[indiceActual].rehacer!();
        return true;
      }
      return false;
    },
    actual() {
      if (indiceActual >= 0 && indiceActual < pila.length) {
        return pila[indiceActual];
      }
      return null;
    },
    elementos() {
      return [...pila];
    },
  };
}
