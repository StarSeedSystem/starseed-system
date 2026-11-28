export type PlantillaTipo = 'Educacion' | 'Cerebros';

export interface Plantilla {
  id: PlantillaTipo;
  nombre: string;
  descripcion: string;
}

export const plantillas: Record<PlantillaTipo, Plantilla> = {
  Educacion: {
    id: 'Educacion',
    nombre: 'Educación',
    descripcion: 'Rutas de aprendizaje y grupos de estudio.'
  },
  Cerebros: {
    id: 'Cerebros',
    nombre: 'Cerebros',
    descripcion: 'Memorias y archivos como recuerdos vivos.'
  }
};
