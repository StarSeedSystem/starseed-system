# awesome-design-md · uso en el enjambre

Biblioteca de lectura y formato de `DESIGN.md`. Reúne 84 análisis de interfaces reales
(`VoltAgent/awesome-design-md`, MIT) para estudiar patrones y escribir el sistema de diseño de un
contexto de StarSeed en el formato que lee Google Stitch. Nunca da identidad: los colores, fuentes y
tono salen del ADN (`memory/diseno/adn/<contexto>/dna.json`).

## Contenido

| Archivo | Para qué sirve |
|---|---|
| `SKILL.md` | Instrucciones completas (Modo A y Modo B, reglas, cuándo no usarla). Es lo que carga el agente. |
| `INDICE.md` | Las 84 marcas por categoría, con la URL `raw` de cada `DESIGN.md`. |
| `STARSEED.md` | Dónde se usa dentro del OS, riesgos de marca y relación con otras skills. |
| `ORIGEN.md` | Procedencia, licencia MIT y qué se copió y qué no. |
| `ejemplo-formato/` | Dos `DESIGN.md` de muestra: numerado (Kraken) y alfa (Supabase). |
| `LICENSE` | Texto MIT del repositorio original. |
| `README.md` | Este archivo: flujo de trabajo y ejemplos de uso. |

## Cómo la usa un agente

1. Lee `SKILL.md` completo antes de actuar.
2. Elige **Modo A** (estudiar referencias) o **Modo B** (escribir el `DESIGN.md` de un contexto).
3. Descarga como máximo 3 marcas, solo la sección necesaria, por HTTPS:
   `https://raw.githubusercontent.com/VoltAgent/awesome-design-md/main/design-md/<carpeta>/DESIGN.md`.
4. Traduce el patrón al ADN del contexto y entrega la lectura o el documento; nunca copia identidad.

## Modo A · leer referencias (ejemplo completo)

**Tarea:** «diseñar el panel de estado del enjambre en `/genesis`, con muchos datos y poco ruido».

**Petición que se le da al agente:**

```text
Usa la skill awesome-design-md en Modo A. Para el panel de estado del enjambre de /genesis,
lee como máximo 2 marcas del INDICE.md que resuelvan tablas densas con jerarquía clara
(candidatas: linear.app, sentry) y devuelve una lectura por marca con:
qué resuelve · cómo · por qué funciona · en StarSeed (token del ADN genesis) · no tomar.
Termina con una frase de síntesis para el agente que va a construir la pantalla.
```

**Salida esperada (abreviada, 120 palabras por marca como máximo):**

```markdown
### linear.app — tabla densa con jerarquía mínima
- Qué resuelve: listas largas de trabajo sin ruido visual.
- Cómo: jerarquía por peso y espaciado, no por cajas; un solo acento para lo accionable;
  estados con color y texto, no solo con color.
- Por qué funciona: el ojo sigue la columna y no compite con decoración.
- En StarSeed: rejilla de `espacio`, tinta de `alma` y acento cian `#22D3EE` del ADN genesis.
- No tomar: su paleta, su tipografía ni su tono de marca.

**Síntesis:** para el panel de Genesis, densidad con un solo acento cian y estados que se lean
por forma y texto; el resto, cristal del ADN.
```

**Qué NO se hace:** incluir hexadecimales o nombres de fuente de la marca en la propuesta;
describir «cómo se ve X» como encargo; leer más de 3 marcas por consulta.

## Modo B · escribir el `DESIGN.md` de un contexto

El generador determinista convierte el ADN en el formato numerado de nueve secciones:

```bash
python3 scripts/puente/diseno_adn_a_design_md.py --slug genesis
python3 scripts/puente/diseno_adn_a_design_md.py --slug genesis --escribir
python3 scripts/puente/diseno_adn_a_design_md.py --todos --escribir
```

Sin `--escribir` imprime el documento por pantalla (para revisarlo antes); con `--escribir` lo deja
en `memory/diseno/adn/genesis/DESIGN.md`. Nunca inventa un dato que falte: escribe
`Sin datos en el ADN`, y la fecha y el slug del ADN de origen van en la cabecera.

Ejemplo de salida real:

```markdown
# Design System: Genesis
<!-- Generado desde memory/diseno/adn/genesis/dna.json (fecha 2026-10-06). No editar a mano. -->

## 1. Visual Theme & Atmosphere
Instrumento operativo de cristal con lectura inmediata
Adjetivos: cristalino, operativo, neon, denso
```

Si el contexto necesita el formato alfa (cabecera YAML), se toma como referencia
`ejemplo-formato/DESIGN-formato-alpha-supabase.md` y se traduce el ADN a sus claves `colors:`,
`typography:`, `rounded:`, `spacing:` y `components:`.

## Cuándo no usarla

- Para copiar el look de una empresa (riesgo de marca e imagen comercial).
- Para fijar la identidad de StarSeed: eso es del ADN, no de una colección ajena.
- Para generar una pieza completa: construye `design-taste-frontend`, `frontend-slides` o los
  programas del OS; esta skill entrega lectura y documento.

## Verificación

No tiene pruebas propias de TypeScript. El generador del Modo B sí:

```bash
python3 -m unittest scripts.puente.test_diseno_adn_a_design_md -v
```
