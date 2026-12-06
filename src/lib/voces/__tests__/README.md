# Tests de ordinales

Tests para `src/lib/voces/ordinales.ts` - conversión de números ordinales a texto español con apócope correcto.

## Funciones testeadas

- `ordinalSinNumero(n: number): string` - Convierte ordinales a texto sin el número
- `ordinalCompleto(n: number, genero: 'm' | 'f'): string` - Convierte con concordancia de género
- `ordinalFormateado(n: number, prefijo, genero): string` - Formatea con prefijo

## Casos cubiertos

- Ordinales del 1 al 10
- Ordinales de 11 al 20
- Ordinales compuestos (21, 31, etc.)
- Ordinales de 100 a 1000
- Género femenino
- Prefijos º y ª
- Validación de entrada (números fuera de rango, decimales, negativos)
- Apócope de "uno" → "un"
- Apócope de "veintiuno" → "veintiún"