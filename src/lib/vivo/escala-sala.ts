export const MAX_HABLANTES = 4;
export const MAX_CON_VIDEO = 8;

export type Rol = "habla" | "mira";

export interface Participante {
  id: string;
  rol: Rol;
  conVideo: boolean;
  levantoMano?: number;
}

export function modoDeSala(n: number): "reunion" | "evento" {
  return n <= 8 ? "reunion" : "evento";
}

export function asignarRoles(
  ps: readonly Participante[],
  anfitrion: string
): Participante[] {
  const n = ps.length;
  if (modoDeSala(n) === "reunion") {
    return ps.map((p) => ({ ...p, rol: "habla" as Rol, conVideo: true }));
  }

  // Evento: Máximo 4 hablantes. Anfitrión siempre habla.
  const result: Participante[] = [];
  
  // Identificar quiénes ya hablan (o anfitrión)
  // Como no podemos saber quién hablaba antes (la firma no lo dice), 
  // debemos asumir que en el primer llamado todos son "mira" salvo el anfitrión.
  
  // O quizás la lógica es: el anfitrión SIEMPRE habla.
  
  const anfitrionP = ps.find(p => p.id === anfitrion);
  const otros = ps.filter(p => p.id !== anfitrion);
  
  const hablantes: Participante[] = [];
  if (anfitrionP) hablantes.push({ ...anfitrionP, rol: "habla" as Rol, conVideo: true });
  
  // Completar hasta 4 con otros
  for (const p of otros) {
    if (hablantes.length < MAX_HABLANTES) {
      hablantes.push({ ...p, rol: "habla" as Rol, conVideo: true });
    } else {
      result.push({ ...p, rol: "mira" as Rol, conVideo: false });
    }
  }
  
  return [...hablantes, ...result];
}

export function darLaPalabra(
  ps: readonly Participante[],
  id: string,
  anfitrionId: string
): { ps: Participante[]; cedeA?: string } {
  const hablantes = ps.filter((p) => p.rol === "habla");
  
  if (hablantes.length < MAX_HABLANTES) {
    return { ps: ps.map(p => p.id === id ? {...p, rol: "habla" as Rol, conVideo: true} : p) };
  }
  
  const candidatosACeder = hablantes.filter(p => p.id !== anfitrionId);
  const aCeder = candidatosACeder[0];
  
  if (!aCeder) {
    return { ps: [...ps] };
  }
  
  const newPs = ps.map(p => {
    if (p.id === aCeder.id) return {...p, rol: "mira" as Rol, conVideo: false};
    if (p.id === id) return {...p, rol: "habla" as Rol, conVideo: true};
    return p;
  });
  
  return { ps: newPs, cedeA: aCeder.id };
}

export function levantarMano(
  ps: readonly Participante[],
  id: string,
  ahora: number
): Participante[] {
  return ps.map(p => p.id === id ? {...p, levantoMano: ahora} : p);
}

export function manosLevantadas(ps: readonly Participante[]): string[] {
  return ps
    .filter(p => p.levantoMano !== undefined)
    .sort((a, b) => (a.levantoMano! - b.levantoMano!))
    .map(p => p.id);
}

export function textoModo(n: number): string {
  if (modoDeSala(n) === "reunion") return `Reunión de ${n}.`;
  return `Evento: hablan 4, el resto mira.`;
}
