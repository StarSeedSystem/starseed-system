export const PARA_CARPETA: Record<string, string> = {
  "boveda": "Bóveda de MetaGenesis (imágenes, estados, secretos)",
  "codigos": "Espejos de repositorios y proyectos en desarrollo",
  "medios": "Archivos multimedia, recursos audiovisuales y librerías",
  "respaldos": "Copias de seguridad del sistema y datos vitales",
  "trabajo": "Volumen de trabajo activo y espejos temporales",
  "cerebros": "Datos, modelos y estados de aprendizaje",
};

export interface ExplicacionUsoDrive {
  resumen: string;
  filas: { nombre: string; bytes: number; porcentaje: number; para: string }[];
  sinMedir: number;
  avisos: string[];
}

export function explicarUsoDrive(entrada: {
  cuota?: { usado: number; total: number } | null;
  carpetas?: { nombre: string; bytes: number }[];
}): ExplicacionUsoDrive {
  if (!entrada.cuota || entrada.cuota.total === 0) {
    return {
      resumen: "No se pudo medir la cuota del Drive; se muestra solo lo que ocupan las carpetas conocidas.",
      filas: [],
      sinMedir: 0,
      avisos: [],
    };
  }

  const { usado, total } = entrada.cuota;
  const porc = Math.round((usado / total) * 100);
  const usadoF = usado / 1024 / 1024 / 1024 / 1024;
  const totalF = total / 1024 / 1024 / 1024 / 1024;

  const resumen = `Usas ${usadoF.toFixed(1).replace('.', ',')} TB de ${totalF.toFixed(0).replace('.', ',')} TB (${porc} %).`;

  const carpetas = entrada.carpetas ?? [];
  const validas = carpetas.filter((c) => typeof c.bytes === "number" && c.bytes >= 0);
  const sumaTotal = validas.reduce((acc, c) => acc + c.bytes, 0);
  const ordenadas = [...validas].sort((a, b) => b.bytes - a.bytes);
  const visibles = ordenadas.slice(0, 12);
  const resto = ordenadas.slice(12);
  const filas = visibles.map((c) => ({
    nombre: c.nombre,
    bytes: c.bytes,
    porcentaje: sumaTotal === 0 ? 0 : (c.bytes / sumaTotal) * 100,
    para: PARA_CARPETA[c.nombre] ?? "Sin descripción todavía",
  }));
  if (resto.length > 0) {
    const bytesResto = resto.reduce((acc, c) => acc + c.bytes, 0);
    filas.push({
      nombre: "Otras",
      bytes: bytesResto,
      porcentaje: sumaTotal === 0 ? 0 : (bytesResto / sumaTotal) * 100,
      para: "Resto de carpetas sin detalle",
    });
  }

  const avisos: string[] = [];
  if (usado / total >= 0.9) {
    avisos.push("El Drive está casi lleno.");
  }
  if (sumaTotal > usado) {
    avisos.push("Las carpetas suman más de lo que dice la cuota; revisa la medición.");
  }

  return {
    resumen,
    filas,
    sinMedir: carpetas.length - validas.length,
    avisos,
  };
}
