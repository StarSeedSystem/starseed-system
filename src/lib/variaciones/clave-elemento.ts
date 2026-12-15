// Tipo para representar una clave canónica de elemento
// Formato: <familia>:<id>[#<parte>]
export type ClaveElemento = string;

// Crea una clave canónica a partir de familia, id y parte opcional
export function crearClave(familia: string, id: string, parte?: string): ClaveElemento {
  if (parte) {
    return `${familia}:${id}#${parte}` as ClaveElemento;
  }
  return `${familia}:${id}` as ClaveElemento;
}

// Lee y valida una clave canónica desde un string
export function leerClave(clave: string): ClaveElemento | null {
  // Validar formato: <familia>:<id>[#<parte>]
  // Familia e id deben ser kebab-case o con puntos, sin espacios
  const regex = /^([a-z0-9]+(?:[.-][a-z0-9]+)*):([a-z0-9]+(?:[.-][a-z0-9]+)*)(?:#([a-z0-9]+(?:[.-][a-z0-9]+)*))?$/;
  
  if (!regex.test(clave)) {
    return null;
  }
  
  return clave as ClaveElemento;
}

// Extrae la clave de un elemento del DOM buscando atributos específicos
export function claveDesdeElemento(
  el: Element | null,
  registros: Record<string, string> = {}
): ClaveElemento | null {
  if (!el) {
    return null;
  }

  // Pass 1: buscar data-ss-elemento en el elemento y ancestros (prioridad máxima)
  let current: Element | null = el;
  while (current) {
    const ssElemento = current.getAttribute('data-ss-elemento');
    if (ssElemento) {
      const clave = leerClave(ssElemento);
      if (clave) {
        return clave;
      }
    }
    current = current.parentElement;
  }

  // Pass 2: buscar data-dock-celda en el elemento o ancestros (closest)
  const dockCelda = el.closest('[data-dock-celda]');
  if (dockCelda) {
    const valor = dockCelda.getAttribute('data-dock-celda');
    if (valor && valor.length > 0 && valor.length <= 80) {
      return `dock:${encodeURIComponent(valor)}` as ClaveElemento;
    }
  }

  // Pass 3: otros atributos en el elemento y ancestros (orden original)
  current = el;
  while (current) {
    // data-widget-fn
    const widgetFn = current.getAttribute('data-widget-fn');
    if (widgetFn) {
      return crearClave('widget', widgetFn);
    }

    // data-widget-e
    const widgetE = current.getAttribute('data-widget-e');
    if (widgetE) {
      return crearClave('widget', widgetE);
    }

    // data-ss-background
    const ssBackground = current.getAttribute('data-ss-background');
    if (ssBackground) {
      return crearClave('fondo', ssBackground);
    }

    // data-ss-material
    const ssMaterial = current.getAttribute('data-ss-material');
    if (ssMaterial) {
      return crearClave('ajuste', ssMaterial);
    }

    // data-elemento
    const elemento = current.getAttribute('data-elemento');
    if (elemento) {
      return crearClave('widget', elemento);
    }

    current = current.parentElement;
  }

  return null;
}