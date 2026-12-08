# Capacidad y red básica

## Propósito

Definir la capacidad máxima y la arquitectura de red básica para el sistema StarSeed OS, aplicando principios de geometría armónica y proporciones φ.

## Capacidad máxima

La capacidad del sistema sigue la proporción áurea φ = 1.618, distribuida en capas progresivas:

- **Capa base**: 100 unidades (φ⁰)
- **Capa φ**: 161.8 unidades (φ¹)
- **Capa φ²**: 261.8 unidades (φ²)
- **Capa φ³**: 423.6 unidades (φ³)

## Arquitectura de red básica

La red estructural utiliza geometría sagrada para la distribución de nodos:

### Disposición φ

Los nodos de la red se colocan siguiendo la proporción φ:

- Distancia entre nodos principales: φ × radio_base
- Radio de influencia: φ/2 × distancia entre nodos
- Superposición controlada: el 61.8% del radio de cada nodo se solapa con sus vecinos

### Vesica Piscis

El patrón de superposición entre nodos utiliza la vesica piscis:

- Dos círculos de radio r se intersectan con centros a distancia r
- La zona común (vesica piscis) determina los puntos de conexión
- Los ejes de conexión respetan el ángulo áureo

### Flor de la Vida

La red se extiende en patrón de flor de la vida:

- Núcleo central con 7 nodos (1 centro + 6 pétalos)
- Cada iteración añade anillos de nodos siguiendo φ
- El patrón se escala usando la razón φ para mantener proporciones consistentes

## Tokens de capacidad

| Token | Valor | Descripción |
|---|---|---|
| `capacidad-base` | `100` | Unidad base de medida |
| `capacidad-phi` | `161.8` | Multiplicador φ |
| `radio-nodo` | `10` | Radio base de nodo |
| `superposicion` | `61.8%` | Porcentaje de superposición vesica piscis |

## Validación de proporciones

Para validar que la red mantiene proporciones armónicas:

1. Verificar que `max_actual / max_anterior ≈ φ` ( tolerancia 0.01 )
2. Comprobar que los radios de nodos consecutivos respetan la razón φ
3. Confirmar que la superposición entre nodos está en el rango 55-65%

## Aplicación práctica

Estos valores se aplican en `theme-antigravity-flux/config/theme_params.json` mediante los tokens `--capacidad-*` y en el diseño de la rejilla áurea para distribución de componentes en la interfaz.

### Ejemplo de configuración

```json
{
  "capacidad-base": 100,
  "capacidad-phi": 1.618,
  "radio-nodo": 10,
  "superposicion": 61.8
}
```
