export interface EsquemaCampo {
  tipo: 'string' | 'number' | 'boolean' | 'array' | 'object';
  obligatorio?: boolean;
  items?: EsquemaCampo;
  propiedades?: Record<string, EsquemaCampo>;
}

export interface ResultadoValidacion<T> {
  datos: T;
  errores: string[];
}

export function validarSchema<T>(
  datos: unknown,
  esquema: Record<string, EsquemaCampo>
): ResultadoValidacion<T> {
  const errores: string[] = [];
  
  function validarValor(
    valor: unknown,
    schema: EsquemaCampo,
    ruta: string
  ): boolean {
    const tipoValido = (
      (schema.tipo === 'string' && typeof valor === 'string') ||
      (schema.tipo === 'number' && typeof valor === 'number') ||
      (schema.tipo === 'boolean' && typeof valor === 'boolean') ||
      (schema.tipo === 'array' && Array.isArray(valor)) ||
      (schema.tipo === 'object' && typeof valor === 'object' && valor !== null && !Array.isArray(valor))
    );
    
    if (!tipoValido) {
      errores.push(`Campo "${ruta}" tiene tipo incorrecto`);
      return false;
    }
    
    if (schema.tipo === 'array' && schema.items && Array.isArray(valor)) {
      valor.forEach((item, indice) => {
        validarValor(item, schema.items!, `${ruta}[${indice}]`);
      });
    }
    
    if (schema.tipo === 'object' && schema.propiedades && typeof valor === 'object' && valor !== null && !Array.isArray(valor)) {
      const obj = valor as Record<string, unknown>;
      for (const [propClave, propSchema] of Object.entries(schema.propiedades)) {
        if (propSchema.obligatorio && obj[propClave] === undefined) {
          errores.push(`Campo "${ruta}.${propClave}" es obligatorio`);
          continue;
        }
        if (obj[propClave] !== undefined && propSchema.tipo !== undefined) {
          validarValor(obj[propClave], propSchema, `${ruta}.${propClave}`);
        }
      }
    }
    
    return true;
  }

  const datosValidados = datos as T;
  
  for (const [clave, schema] of Object.entries(esquema)) {
    const valor = (datos as Record<string, unknown>)[clave];
    const ruta = clave;
    
    if (schema.obligatorio && valor === undefined) {
      errores.push(`Campo "${ruta}" es obligatorio`);
      continue;
    }
    
    if (valor !== undefined && schema.tipo !== undefined) {
      validarValor(valor, schema, ruta);
    }
  }
  
  return {
    datos: datosValidados,
    errores
  };
}