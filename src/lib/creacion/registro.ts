export interface HerramientaCreacion {
  id: string;
  nombre: string;
  icono: string;
  area: string;
  ruta?: string;
  ventana: boolean;
  origen: 'os' | 'biblioteca' | 'cuenta' | 'nodo-publico';
  visibilidad: 'privada' | 'publica' | 'malla';
  permisos: string[];
  ajustes: Record<string, any>;
}

export const cargarHerramienta = (id: string): void => {
  // Implementación perezosa
};

export const abrirHerramientaCreacion = (
  id: string,
  opciones: { ventana: boolean }
): void => {
  // Emitir evento starseed:creacion:abrir
};
