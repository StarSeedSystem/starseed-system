# Democracia en todo StarSeed (DEM0102 · 2027-01-02)

Pedido de Maggasukha: asambleas presenciales desde cualquier votación, avisos automáticos a las personas afectadas en
todas las propuestas, votaciones variadas y seguras por niveles en publicaciones, grupos, páginas y eventos (también la
música de una fiesta en directo), decisiones rápidas en los chats y una administración de recursos de verdad.

## 1. Una sola votación para todo

`os_votaciones` es la única pieza. La misma tarjeta (`TarjetaVotacion`) se pinta en una publicación, un chat, el inicio de
un grupo, página o evento, el tablero personal y `/votacion/<id>` (con modo pantalla). Se guarda el id, nunca una copia.
Las **propuestas** de la Ontocracia (`proposals`: voto público, delegación líquida, comandos) siguen igual.

| Tipo | Sirve para | Cómo se cuenta |
|---|---|---|
| `si_no` | aprobar algo | a favor frente a en contra; la abstención solo cuenta para el quórum |
| `unica` · `multiple` | elegir | votos por opción |
| `ranking` | ordenar preferencias | puntos por puesto (Borda) |
| `puntuacion` | valorar de 1 a 5 | media entre todas las personas que votaron |
| `reparto` | presupuestos | 100 puntos por persona |
| `cuadratica` | intensidad | 100 créditos; n votos cuestan n² |
| `cola` | música, preguntas en directo | lista viva: se propone, se vota y quien la lleva pone la siguiente |
| `turnos` | reservas, plazas | cupo por turno, comprobado con la fila bloqueada |

| Nivel | Quién vota | Garantías que impone el servidor |
|---|---|---|
| Rápida | personas del espacio (o cualquier cuenta en la red) | el voto se puede cambiar |
| Abierta | cualquier cuenta | visible sin cuenta, solo para mirar |
| Solo miembros | miembros aprobados (las solicitudes pendientes no) | censo a la vista |
| Secreta comprobable | según el espacio | papeleta sin cuenta ni hora; resultado al cierre; comprobante propio; recuento repetible |
| Decisión importante | miembros | 48 h como mínimo, 60 % o más, quórum de 2 o más, resultado al cierre, no se adelanta |

**Lo que no promete.** Es una cuenta, un voto: aún no hay verificación de persona única. El secreto protege frente a las
demás personas y a la aplicación, no frente a quien administre la base de datos en el instante del voto. El comprobante
permite encontrar tu papeleta, y por eso mismo no impide que alguien te presione para enseñarla.

Nadie escribe en las tablas: todo pasa por funciones (`votacion_*`). `os_votaciones` solo se puede leer para el tiempo
real (columna `rev`); los votos no se pueden leer nunca directamente. Sin cuenta se usa solo `votacion_ver`,
`votaciones_de` y `votacion_papeletas`, y solo con lo público.

## 2. Asambleas (`os_asambleas`)

Se convocan desde una propuesta, una votación o un espacio. Presencial, por videollamada o ambas; lugar, mapa, aforo
(comprobado en el servidor), orden del día y acta. Al convocar, cambiar fecha o lugar, cancelar o publicar el acta se
avisa a las personas afectadas. Cada persona responde (voy, por videollamada, quizá, no), la añade al calendario del OS
(con aviso un día y una hora antes) o descarga el `.ics`. La videollamada propia la abre quien convoca al empezar y admite
8 personas; para más se pone un enlace externo, y la pantalla lo dice.

## 3. Avisos a las personas afectadas

`gov_notificar_afectados(propuesta)` se llama al crear CUALQUIER propuesta. Reúne a miembros del ámbito, del alcance
federado y de las entidades marcadas como afectadas (en lo global, a toda la red), una vez cada una y con el **porqué**.
Si cambia el texto de una propuesta abierta, un disparador avisa a las mismas personas (tres veces al día como mucho). Las
propuestas del estudio de IA de un grupo también avisan a sus miembros.
Topes: 3 propuestas globales y 20 en total por persona y día. Cada cual apaga los de toda la red en Decisiones › Avisos.

## 4. Recursos (`os_recursos`)

Cantidad total, libre ahora, asignada y reservada; reservas por fechas sin solaparse por encima del total; aprobación
opcional; entradas y salidas; voluntariado con plazas; notas con enlaces y archivos adjuntos. Las sugerencias salen de
reglas sobre datos reales (`sugerencias()`); «Pedir ideas a Astraura» usa el proveedor que la persona tenga configurado.
La lista antigua (`entity_state`) se puede traer con un botón; no se borra.

## 5. Dónde se usa

| Sitio | Qué hay |
|---|---|
| `/decisiones` | Pestañas Votaciones, Propuestas, Asambleas, Recursos, Delegación y Avisos |
| `/votacion/<id>` (`?pantalla=1` para proyector) y `/asamblea/<id>` | Enlace propio de cada una |
| Grupos, páginas y eventos | `DemocraciaDelEspacio`: votaciones, asambleas y recursos de ese espacio |
| Chats | `BotonVotacionRapida` en el redactor; se vota dentro del mensaje (adjunto `votacion`) |
| Publicaciones | `ConfigVotacion` en el redactor; la votación nace al publicar (`abrirVotacionDe`) |
| Propuestas | Convocar asamblea, avisar a las personas afectadas |
| Calendario | `dem_agenda()`: cierres de votación y asambleas |
| Panel personal | Widget `MIS_VOTACIONES` |

## 6. Archivos

`src/lib/democracia/` (núcleo puro y acceso a datos) · `src/components/democracia/` (pantallas) ·
`src/components/publish/config-votacion.tsx` · `src/components/governance/propuesta-enlazada.tsx` ·
`supabase/migrations/20270102180000_democracia_en_todo.sql`, su reversa y `supabase/pruebas/democracia_en_todo.sql`.
Sin la migración aplicada, las pantallas dicen que las votaciones aún no están activadas en este servidor.
Toda lectura que haga falta para pintar una pantalla lleva `senalEsencial()`: sin ella el guardián de consumo la
pone en cola (los nombres tardaban 19 s).
