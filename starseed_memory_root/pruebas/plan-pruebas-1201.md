# Plan de pruebas y relevo de dirección · 01-12 al sábado 05-12

Petición de Maggasukha (30-11, con el 86 % del crédito semanal de Claude): hasta el reinicio del **sábado 05-12 a las
4:00**, la dirección de desarrollo, verificación y producción (Director presidente) la llevan los agentes de
**Antigravity con los modelos de Gemini adecuados a cada caso**, desde MetaGenesis completo. Claude solo supervisa.
(Copia en el proyecto de Claude: `claude/pruebas/plan-pruebas-1201.md`.)

## 1. Quién hace qué esta semana

- **Director presidente = Antigravity.** Configurado el 30-11 en `~/.starseed/director-presidente-config.json`:
  orden `agy → hermes → chatgpt → claude`, con `claude` apagado y `max_opus_dia = 0`. El sábado se vuelve a encender.
- **Modelo por papel** (`scripts/puente/antigravity_flota.py`, `TABLA_PAPELES`, reserva del 20 % que nunca se gasta):
  planes y decisiones largas → Gemini 4 alto; producción, pruebas y capacidad → Gemini 4 Neon medio; escritores del
  enjambre → Gemini 3.8 Flash medio; revisores → otra familia distinta del escritor; mecánicas → Gemini 3.8 Flash bajo.
  Antes de lanzar algo largo: `python3 scripts/puente/antigravity_flota.py uso`.
- **Claude (Cowork):** solo supervisión puntual, cuando Maggasukha lo pida. Nada de revisiones programadas.

## 2. Contexto obligatorio antes de actuar

1. `metagenesis.md`, sobre todo «🕸️ La malla pública directa primero».
2. `starseed_memory_root/pruebas/catalogo-malla-1130.json` (767 pruebas, 16 familias, quién puede hacer cada una).
3. Historial de versiones: `python3 scripts/puente/director_pruebas.py estado`. Hoy todas las neuronas en la
   **0.5.1-prueba.86**. La .83 de Linux salió rota (lanzador sustituido por una página de error «jwt:expired»); la .73
   no compiló en Android; doce compilaciones fantasma por una prueba que lanzaba de verdad (b0ec1e61b8).
4. Colas abiertas: `starseed_memory_root/olas/cola-direccion-1130{a..f}.json` y `cola-direccion-1201{a..c}.json`.

## 3. Reglas que no cambian

- Ninguna prueba automática toca GitHub ni usa credenciales; nada se compila «para probar».
- Solo se compila la ÚLTIMA versión cuando hay arreglos nativos nuevos en main con CI verde; nunca intermedias.
- Nunca aceptar controladores, permisos, actualizaciones ni diálogos por Maggasukha.
- El veredicto de una prueba de control sale de la línea `prueba-fin` del aparato que controla, no del conductor.
- Antes de pedirle algo a Maggasukha, comprobarlo en los registros; avisarle cuándo abrir las apps y qué hacer.
- Informe de cada ronda al canal principal (sale también por Telegram): una tabla y una frase, sin jerga.

## 4. Listas de pruebas

### A. Listas para correr ya, sin manos
- Control en las 12 direcciones (`pruebas_malla.py correr B4-…`, una orden cada vez, 65 s entre órdenes). Hecho con
  la .86 el 30-11: **12 de 12 bien**, todo por el router; hacia computadoras ~1 cuadro por segundo.

### B. Esperan un encargo (se desbloquean al entrar en main)
| Prueba | Espera a |
|---|---|
| Control por cada antena forzada y anotando el carril real | CTL1201V |
| Elector «directo primero» (antenas directas antes que el router) | MAL1201A (tras CTL1201V) |
| Fluidez hacia computadoras ≥ 5 cuadros/s | VID1130F (hecho en la nube, falta main) |
| Mensajes y archivos sin manos (F2, F3) | BAN1130M corregido (huella real del destino) + CAT1130C |
| Linux que no se publique roto | LNX1130R |
| Aviso de versión que no pierda un sistema | MAN1130P |
| Pruebas que no tocan GitHub | SEG1130G |
| Escritorio, pestañas de Señales, carta astral | ESC1130E/F, SEN1130T, AST1130W |

### C. Necesitan a Maggasukha (agrupadas por gesto, en tandas cortas)
- Aceptar la versión nueva en las cuatro apps (una vez por compilación).
- Router apagado 10 minutos: control y mensajes solo por antenas directas (tras CTL1201V y MAL1201A).
- Teléfono con datos móviles: internet compartido por la malla (F6) y vínculo entre redes distintas.
- Pantalla de la tableta encendida durante las rondas (se apaga y deja de responder: robustez F12).
- Más adelante: cable, NFC (acercar aparatos), punto de acceso.

### D. Sin aparato
Windows, iOS, Mac con Mac, Linux con Linux, LoRa: no se prueban; no cuentan como fallo.

## 5. Calendario (por hechos, no por horas)

1. Ahora: el enjambre trabaja las colas. El presidente comprueba cada día qué encargos tienen commit real en main
   (no fiarse del «hecho» del revisor: hubo varios falsos).
2. Cuando VID1130F, CTL1201V y MAL1201A estén en main con CI verde: pedir UNA compilación → avisar a Maggasukha para
   aceptarla en las cuatro → ronda de control de 12 direcciones por cada antena → tanda con el router apagado.
3. Cuando BAN1130M y CAT1130C estén en main: mensajes y archivos de la Mac a cada neurona, sin manos, anotando en el
   catálogo.
4. Sábado 05-12, 4:00: reinicio del crédito de Claude. Se vuelve a encender `claude` en la configuración del presidente
   y Claude revisa lo hecho en la semana.
