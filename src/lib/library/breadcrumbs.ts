export interface BreadcrumbItem {
  id: string | null;
  name: string;
}

export function migasDeRuta(ruta: string): BreadcrumbItem[] {
  const breadcrumbs: BreadcrumbItem[] = [{ id: null, name: "Producción StarSeed" }];
  if (!ruta) return breadcrumbs;

  const partes = ruta.split("/").filter(Boolean);
  let rutaAcumulada = "";
  for (const parte of partes) {
    rutaAcumulada = rutaAcumulada ? `${rutaAcumulada}/${parte}` : parte;
    breadcrumbs.push({ id: rutaAcumulada, name: parte });
  }
  return breadcrumbs;
}

export function rutaDeArchivo(carpeta: string, archivo: string): string {
  if (archivo.includes("/")) return archivo;
  if (!carpeta) return archivo;
  return `${carpeta}/${archivo}`;
}
