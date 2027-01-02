# USB viva: respaldos que se ponen al día solos (USV1223A)

Contrato, 23-12-2026, petición de Maggasukha. Código: `scripts/puente/usb_viva.py`. Configuración: `config/usb-viva.json`.
Guías que se escriben en la propia memoria: `docs/usb-viva/`. Pruebas: `scripts/puente/test_usb_viva.py`.

## Para qué sirve esta memoria

Kingston DataTraveler 70 de 128 GB (serie `0C9D92C19C1C1AA189610260`). Es el respaldo vivo de los tres programas
(StarSeed OS, Audiomorphic y Omnifrecuencias), de MetaGenesis, de Google Drive y de lo pesado que no cabe en la Mac ni en el A1.
Hay una segunda igual, sin usar, para cuando esta no baste.

**Nada importante vive solo aquí.** Es una copia más. La excepción es `8-Archivo-de-la-Mac`, donde hay cosas que vinieron de la
USB de 32 GB; esa memoria se conserva intacta.

| Volumen | Formato | Para qué |
|---|---|---|
| `StarSeed-Viva` (78 GB) | APFS cifrado | Respaldo. Las copias por día comparten lo que no cambió, así que casi no ocupan |
| `StarSeedKit` (37 GB) | exFAT | Instaladores de cada sistema y modelos de IA. Se abre en Mac, Windows y Linux |

## Cómo funciona

- El servicio `com.starseed.usb-viva` corre al conectar cualquier disco y cada 30 minutos. Si la memoria no está, no es un fallo.
- Se reconoce por el identificador del volumen, nunca por el nombre. Sin su ficha `.starseed/almacen.json` no se escribe.
- Cada trabajo tiene su ritmo (`cada_horas`) y un tope de 45 minutos: lo que falte sigue en la próxima pasada.
- Todo se compara por huella al copiarse. `verificar` relee una parte cada día y avisa si algo se dañó.
- **`StarSeed-Viva` entera va cifrada** (cifrado de APFS, decisión de Maggasukha, 24-12). Al conectarla, el servicio la abre con la
  contraseña del llavero de la Mac (`starseed-respaldo-claves`), así que MetaGenesis la usa y la actualiza sin preguntar. En otra Mac
  se abre escribiendo esa contraseña, que puso Maggasukha. Nunca se escribe en la memoria, el repo, un chat ni un registro.
- Lo que lleva claves va cifrado además dentro (`6-Boveda-cifrada`, GPG AES-256), con la misma contraseña.
- `StarSeedKit` no va cifrado, para que se abra en cualquier equipo: ahí solo van instaladores, modelos y código.
- Avisa en el canal Principal, como mucho una vez al día por causa: archivo dañado, cuatro fallos seguidos o siete días sin conectar.
  Con menos de 10 GB libres en `StarSeed-Viva` (`avisar_libre_gb`) avisa una vez por semana.

| Trabajo | Qué trae |
|---|---|
| `repos` | Todos los repositorios de las dos cuentas, con todas las ramas. Una rama borrada en GitHub se conserva |
| `codigo` | El código de los tres programas listo para abrir, con copias por día |
| `instaladores` | Los publicados en GitHub de cada programa y sistema |
| `memoria`, `carpetas` | La memoria de MetaGenesis y las carpetas de trabajo de la Mac y la Maggabox |
| `estado`, `base` | Ajustes, claves y base de datos, cifrados |
| `drive` | Las carpetas de los proyectos en Google Drive. Lo que ya es un archivo frío allí no se duplica |
| `modelos` | llama.cpp y modelos ligeros, con su huella |
| `guias`, `verificar` | Los LEEME y la comprobación |
| `revision` | Una vez al mes, la lista de lo que sobra. No borra nada |

## Revisión mensual: qué sobra y quién decide (USV0101A)

Aprobada por Maggasukha el 01-01-2027. Código: `scripts/puente/usb_sobras.py`. **Solo se borra lo que Maggasukha aprueba.**

Cada trabajo ya limpia sus propias copias antiguas (versiones, copias por día, ajustes). Lo que se acumula es lo que su origen ya no tiene:

| Qué se mira | Cuándo sobra |
|---|---|
| Google Drive | No está en el último listado completo de Drive: se borró, se movió o cambió de nombre |
| Carpetas de la Mac y la Maggabox | La carpeta de origen existe y ese archivo ya no está en ella |
| Modelos | Ya no está en la lista de `config/usb-viva.json` |

- **Si un origen no se lee entero, no se propone nada suyo.** Tampoco si la carpeta de origen ya no existe o está vacía: esa copia se
  conserva a propósito.
- Nunca se proponen los repositorios, la bóveda propia, las claves, `herramientas-en-uso`, `8-Archivo-de-la-Mac/desde-mac` ni
  `9-Archivo-del-A1`.
- Cada grupo dice cuánto ocupa, por qué sobra y si queda **otra copia idéntica en la USB** (comparada por huella).
- Se decide en **/almacenes/usb › Lo que podría sobrar**: borrar (con confirmación), conservar (no se vuelve a preguntar) o nada. Lo
  puede hacer un dueño de MetaGenesis o la página abierta en la propia Mac.
- Lo aprobado se borra en la próxima pasada y hasta entonces se puede deshacer. Antes de borrar se comprueba otra vez cada archivo: si
  cambió, si volvió a su origen o si la otra copia ya no es igual, se queda. Lo borrado queda anotado en `sobras-borrados.jsonl`.
- El identificador de un grupo sale de sus archivos exactos: una aprobación no vale para otra lista.
- Con menos de 10 GB libres no espera al mes, pero como mucho una revisión por semana.
- Ningún agente decide por su cuenta: `usb_viva.py sobras borrar <id>` solo con la palabra de Maggasukha.

## Es un cerebro de la cuenta

`usb_viva.py vincular <correo>` crea un cerebro propio para la memoria (el mismo volumen es siempre el mismo cerebro) y lo anota en
su ficha junto a los demás cerebros de la cuenta. En cada pasada escribe `brains.config.almacen`: conectada o no, espacio, cada
carpeta, si está al día y en qué otros medios está. Se ve desde cualquier aparato en **/almacenes › Memorias externas**
(`src/components/almacenes/almacenes-cuenta.tsx`). Allí se puede pausar o pedir una copia: se guarda en
`config.almacenPreferencias` y la Mac lo cumple en la próxima pasada. Si la persona borra el cerebro, no reaparece solo.

Otro disco conectado a un equipo con la app nativa aparece en la misma pantalla con «Usar como cerebro». Eso lo vincula; las copias
automáticas de un disco nuevo se definen en una configuración como esta.

## Ver y abrir sus archivos desde cualquier neurona (USV1223B)

Pantalla **/almacenes/usb** (`?ruta=viva/…` o `?ruta=kit/…`, enlazable), también desde el cerebro en la Biblioteca, en Cerebros y en
el medidor «Almacenamiento» de MetaGenesis. Código: `src/lib/usb-viva/` y `/api/mando/usb-viva`.

- **Quién entra:** las cuentas que ya tienen acceso de desarrollo en `metagenesis_accesos`. La Mac lo comprueba en cada petición, por
  el mismo túnel que MetaGenesis. El cifrado protege la memoria si alguien se la lleva; no hace falta su contraseña para entrar así.
- **Cómo se abre:** cada archivo va a la ventana «Abrir con StarSeed OS», con su visor, sus formas de abrir, guardar en un cerebro,
  compartir y su ficha (ruta, tamaño, fecha, en qué otros medios está).
- **Los archivos, solo lectura** (borrar va por la revisión mensual). Las claves, la bóveda y el interior de los repositorios se ven, pero no salen por la red.
- `~/.starseed/usb-viva/indice.json` es la lista de nombres, tamaños y fechas para buscar y para mirar sin la memoria. La rehace cada
  pasada, vive solo en la Mac y nunca va a Supabase. `usb_viva.py lista` la rehace sola.

| Situación | Qué se puede |
|---|---|
| Memoria conectada y Mac encendida | Verlo y abrirlo todo |
| Memoria fuera, Mac encendida | Abrir lo que sale de una carpeta de la Mac. Del resto, ver la lista y buscar |
| Mac apagada o sin internet | Ver qué guarda y los enlaces a sus otros medios (GitHub, Drive, Biblioteca) |

## La IA que vive en la memoria

`usb_viva.py preguntar "…"` arranca en la Mac un modelo pequeño guardado en `StarSeedKit` y explica el estado. **Explica, no decide**:
qué se copia, se borra o se avisa lo deciden reglas fijas. En otros equipos, los archivos «Abrir IA en …» del Kit hacen lo mismo.

**AirLLM no se usa desde la memoria.** Lee el modelo entero del disco por cada palabra: con un SSD interno de unos 0,77 GB/s se han
medido 19,6 s por palabra con un modelo de 8B (https://kunalvohra.com/blog/airllm-on-a-16gb-mac-mini), y una USB lee varias veces más
lento. En su lugar van modelos comprimidos que caben en la memoria del equipo.

## Reglas para directores y agentes

1. Lo pesado que sobre en la Mac se propone aquí (`revisor_almacenamiento.py`), en `8-Archivo-de-la-Mac/desde-mac`, con aprobación.
2. No se borra ni se renombra nada en la memoria a mano. `herramientas-en-uso` no se mueve: la Mac la usa por enlace.
3. Una carpeta, un repositorio o un modelo nuevo se añade en `config/usb-viva.json`, no en el código.
4. Ver el estado: `python3 scripts/puente/usb_viva.py estado`, `ESTADO.txt` en la memoria o el medidor de almacenamiento de MetaGenesis.
