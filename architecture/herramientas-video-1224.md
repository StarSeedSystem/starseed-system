# Herramientas gratuitas del vídeo del 22-12 en MetaGenesis (HRV1224 · 2026-12-24)

Pedido de Maggasukha: integrar los repos y las herramientas gratuitas de <https://www.youtube.com/watch?v=qu5nxtE4AUg> en el
canal de diseño, en otros canales o en toda MetaGenesis, según dónde sirva cada una.

## Dónde queda cada una

| Herramienta | Dónde sirve | Qué había | Qué cambia |
|---|---|---|---|
| Lemo-Opuscar | Diseño: estilos de cine hechos en código | Arsenal 1205 | Nada: ya estaba conectada |
| HyperFrames | Diseño: vídeo desde HTML | `vendor/habilidades/hyperframes` | Entra en el arsenal, así que los directores la reciben por etapa |
| Diagram Design | Diseño: diagramas con la marca | `vendor/habilidades/diagram-design` | Entra en el arsenal |
| last30days | Diseño: qué se comenta de un tema este mes | Solo la ficha y la skill | Alimenta la síntesis diaria de diseño y entra en el arsenal |
| Skills de Anthropic | Diseño (4), documentos (4) y código (2) | Nada | Ficha, selección de diez y entrada en el arsenal |
| SkillSpector (NVIDIA) | Toda MetaGenesis | Nada | Ficha y escáner obligatorio antes de enlazar una skill |
| Security Audit (Cloudflare) | Agentes que revisan | Nada | Ficha y skill, en su modo de revisar un cambio |
| ECC | Toda MetaGenesis | Selección de la tanda 1213 | Nada |
| Superpowers | Agentes que escriben código | Tanda 1213, en la última versión | Nada |
| Orca | Llevar varios agentes a la vez | Ficha en manual | Nada: hay un solo orquestador y la Mac tiene 8 GB. La USB viva da almacenamiento, no memoria de trabajo |
| Firecrawl | Leer webs difíciles | Ficha y cliente, con clave | Nada: sus créditos gratuitos se acaban |
| Avatar de HeyGen | Presentador generado | Nada | No se integra: es de pago en uso real y pide aprobación |

## Piezas

- `scripts/puente/herramientas_1224.py`: `estado` e `instalar`. Trae cada repo en un commit fijo a
  `~/StarSeed-almacen/arsenal/repos-1224/`, instala SkillSpector en `~/.starseed/venvs/skillspector` y enlaza las skills. Subir
  una versión es un cambio de ese archivo.
- `scripts/puente/escaner_skills.py`: el escáner. `config/skills-aceptadas.json`: lo aceptado, con su motivo.
- `scripts/puente/skills_1213.py`: pasa el escáner antes de copiar o enlazar.
- `config/skills-seleccion-1224.json`: qué skills entran y para qué papel.
- `scripts/puente/sintesis_canales_fuentes.py`: `comunidad()`, la fuente nueva de la síntesis de diseño.
- `config/repos-libreria-1224.json` y `src/lib/library/repos-1224.ts`: las tres fichas de la Librería.

## Decisiones

1. **La nota global de SkillSpector no decide.** El 24-12 marcó «no instalar» en skills de Superpowers, de Anthropic y de
   Cloudflare: cuenta también ejemplos, pruebas y documentación. Frena solo un hallazgo crítico en el código o en las
   instrucciones que lee el agente. Los altos avisan.
2. **Si no hay escáner, se dice «sin revisar» y se sigue.** Frenar dejaría sin skills a los nodos que aún no lo tienen.
3. **last30days corre a ciegas.** Sabe leer claves, el llavero de la Mac y cookies del navegador. Aquí recibe un entorno vacío,
   una carpeta propia y `LAST30DAYS_SKIP_KEYCHAIN=1`. GitHub queda fuera de sus fuentes: devolvía cambios de código, no diseño.
4. **La auditoría completa de Cloudflare no se lanza sola.** Su documentación calcula 17–51 dólares y 1–2,5 horas en un
   repositorio mediano. Revisar un cambio usa un agente.

## En cada nodo

```
python3 scripts/puente/herramientas_1224.py instalar
```

No hace falta lanzarlo: la autocuración (paso 12) lo hace en cada máquina donde corre, que son la Mac y el A1, con un intento
al día hasta que quede. Registro: `/tmp/starseed-herramientas-1224.log`.

A la Maggabox se lo pide la Mac, que tiene su llave, por la terminal entre neuronas (`herramientas_1224.py maggabox`), cada 6 horas
hasta que la propia Maggabox diga que quedó. Usa una copia propia y ligera de main en
`~/StarSeed-almacen/arsenal/metagenesis-herramientas`; su registro es `~/.starseed/herramientas-1224.log`. Hoy esa terminal viaja por
SSH en la red de casa: el canal P2P aún no está conectado en `terminal_neuronas.py`, y cuando lo esté esto no cambia.

Pide Python 3.12 o 3.13 y git. La primera pasada del escáner tarda (de segundos a varios
minutos por skill); después solo mira lo que cambió. La síntesis de diseño trae last30days ella sola la primera vez.

Una skill de la tanda 1213 que ya estuviera enlazada no se quita. Si el escáner la frenaría hoy, `skills_1213.py --aplicar` lo dice.

## Comprobado y sin comprobar

- Comprobado en un contenedor de Linux limpio: descarga de los tres repos, instalación de SkillSpector y escaneo real.
- Sin comprobar: la instalación en la Mac, la Maggabox y el A1.
- Sin comprobar: Reddit y Hacker News en vivo; la red del contenedor los corta. Si en el A1 no contestan, la síntesis sale igual y
  lo dice.
