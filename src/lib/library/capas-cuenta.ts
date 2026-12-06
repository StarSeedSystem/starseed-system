export type ProduccionStarSeedCapa = {
  id: string;
  nombre: string;
  proyectos: {
    id: string;
    nombre: string;
    etapas: string[];
    archivos: string[];
    carpeta: string;
    indice: string;
  }[];
};

export function registrarEntregaTaller(
  capa: ProduccionStarSeedCapa,
  proyectoId: string,
  etapa: string,
  archivos: string[],
  carpeta: string,
  indice: string
): ProduccionStarSeedCapa {
  const existe = capa.proyectos.some((p) => p.id === proyectoId);

  const proyectos = existe
    ? capa.proyectos.map((p) => {
        if (p.id === proyectoId) {
          const todasEtapas = [...p.etapas, etapa].filter((e, i, a) => a.indexOf(e) === i);
          const todosArchivos = [...p.archivos, ...archivos].filter((f, i, a) => a.indexOf(f) === i);
          return {
            ...p,
            etapas: todasEtapas,
            archivos: todosArchivos,
            carpeta,
            indice,
          };
        }
        return p;
      })
    : [
        ...capa.proyectos,
        {
          id: proyectoId,
          nombre: proyectoId,
          etapas: [etapa],
          archivos: [...archivos],
          carpeta,
          indice,
        },
      ];

  return { ...capa, proyectos };
}
