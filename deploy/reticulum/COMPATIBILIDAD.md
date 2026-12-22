# Compatibilidad con Reticulum oficial

Qué versiones de Reticulum oficial sirven de nodo intermedio entre dos aparatos con nuestro motor
(`personal-rns`). Contrato: `architecture/dataslayer-internet-multicapa-1222.md`.

## Estado

| Reticulum oficial | Resultado | De dónde sale |
|---|---|---|
| 1.5.4 | El paquete llega, dos saltos | Medido el 22-12 con `personal-rns` 0.3.7, antes de existir este guion |
| 1.5.7 | **Sin medir** | · |
| 1.6.0 | **Sin medir** | · |
| 1.6.2 | **No concluyente**: no hubo ruta y el control tampoco sirvió | Medido el 22-12, igual que la 1.5.4. No se guardó el registro |
| La última | **Sin medir** | · |

`prueba-oficial.mjs` **aún no se ha corrido**. Se escribió en una sesión sin permiso para instalar paquetes ni
ejecutar Node. Solo está probada su parte pura (veredicto, configuración, versiones y limpieza del registro).
La primera corrida puede descubrir fallos del propio guion.

## Correr la prueba

Es manual y no entra en la CI: descarga paquetes de PyPI. Hacen falta Node 20 o posterior, `python3` con `venv`
y el motor (`personal-rns`, ya en el `package.json` del repositorio). Funciona en Linux y macOS.

```bash
cd deploy/reticulum
node prueba-oficial.mjs | tee -a COMPATIBILIDAD.md         # 1.5.4, 1.5.7, 1.6.0 y la última
node prueba-oficial.mjs 1.6.2 | tee -a COMPATIBILIDAD.md   # solo una versión
```

El resultado se añade al final de este archivo. Después, actualiza a mano la tabla de «Estado». El guion borra
su carpeta temporal al acabar. Si lo cortas con Ctrl+C, queda una carpeta `reticulum-…` en la temporal del sistema.

## Qué hace

Para cada versión crea un entorno de Python temporal y hace dos intentos, cada uno con un nodo oficial nuevo:

1. **Control:** dos extremos de Reticulum oficial, de esa misma versión.
2. **Nuestro motor:** dos extremos de `personal-rns`.

En cada intento, un extremo se anuncia, el otro pide la ruta y manda un paquete de 64 bytes. Cuenta como bueno
si llega el mismo contenido. Todo pasa por TCP dentro del aparato, sin antenas.

| Control | Nuestro motor | Veredicto |
|---|---|---|
| Llega | Llega | compatible |
| Llega | No llega | incompatible: hay que mirar nuestro motor |
| No llega | No llega | no concluyente: revisar la prueba o esa versión, no nuestro motor |
| No llega | Llega | compatible, pero hay que averiguar por qué falló el control |

Lo normal son dos saltos. Si sale otro número, el paquete no siguió el camino previsto y el resultado no vale.

Si un intento falla, debajo se añaden las últimas 25 líneas de cada proceso, sin las carpetas personales.
Léelas antes de guardarlas en el repositorio.

## Límites

- No prueba recursos grandes, enlaces, radio ni WebSocket. El WebSocket lo prueba `prueba-nodo.mjs`.
- No prueba un extremo oficial hablando con uno nuestro.
- Reticulum oficial no se copia aquí. `extremo-oficial.py` es nuestro y solo llama a su interfaz pública.

## Resultados
