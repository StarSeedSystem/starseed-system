/*
Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar)
*/
import { MOTORES_OIDO, MotorOidoId, MotorOido } from "../aurora/stt-oss/motores-oido";

export interface AjustesVozControl {
  soloLocal: boolean;
  idioma: string;
}

export interface ResultadoMotorOidoControl {
  motor: MotorOidoId | null;
  motivo: string;
  faltaInstalar?: string;
}

export function motorOidoControl(
  ajustes: AjustesVozControl,
  disponibles: MotorOidoId[],
  medidas: Record<string, number>
): ResultadoMotorOidoControl {
  const { soloLocal, idioma } = ajustes;

  // Filtrado de motores según soloLocal
  let candidatos = MOTORES_OIDO.filter((m) => disponibles.includes(m.id));

  if (soloLocal) {
    candidatos = candidatos.filter(
      (m) => m.tipo === "local" || m.tipo === "navegador"
    );
  }

  // Filtrado por idioma
  candidatos = candidatos.filter(
    (m) => m.idiomas.includes("*") || m.idiomas.includes(idioma)
  );

  if (candidatos.length === 0) {
    // Si no hay candidatos, necesitamos determinar cuál falta según la política
    // En un escenario real, esto vendría de un catálogo de dependencias
    const falta = soloLocal ? "parakeet-v3" : "malla"; 
    return {
      motor: null,
      motivo: "No hay motores disponibles que cumplan los criterios.",
      faltaInstalar: falta,
    };
  }

  // Selección: Medidas (latencia) como prioridad
  candidatos.sort((a, b) => {
    const latenciaA = medidas[a.id] ?? Infinity;
    const latenciaB = medidas[b.id] ?? Infinity;
    return latenciaA - latenciaB;
  });

  const elegido = candidatos[0];
  return {
    motor: elegido.id,
    motivo: `Elegido ${elegido.id} (latencia: ${medidas[elegido.id] ?? 'n/a'})`,
  };
}
