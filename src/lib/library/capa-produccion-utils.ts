export interface BreadcrumbItem {
  id: string | null;
  name: string;
}

export function migasDeRuta(ruta: string): BreadcrumbItem[] {
  const migas: BreadcrumbItem[] = [{ id: null, name: "Producción StarSeed" }];
  if (!ruta) return migas;
  const partes = ruta.split("/").filter(Boolean);
  let rutaAcumulada = "";
  for (const parte of partes) {
    rutaAcumulada = rutaAcumulada ? `${rutaAcumulada}/${parte}` : parte;
    migas.push({ id: rutaAcumulada, name: parte });
  }
  return migas;
}

export function rutaDeArchivo(carpeta: string, archivo: string): string {
  if (archivo.includes("/")) return archivo;
  return carpeta ? `${carpeta}/${archivo}` : archivo;
}
