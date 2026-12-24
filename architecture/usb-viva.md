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

## Es un cerebro de la cuenta

`usb_viva.py vincular <correo>` crea un cerebro propio para la memoria (el mismo volumen es siempre el mismo cerebro) y lo anota en
su ficha junto a los demás cerebros de la cuenta. En cada pasada escribe `brains.config.almacen`: conectada o no, espacio, cada
carpeta, si está al día y en qué otros medios está. Se ve desde cualquier aparato en **/almacenes › Memorias externas**
(`src/components/almacenes/almacenes-cuenta.tsx`). Allí se puede pausar o pedir una copia: se guarda en
`config.almacenPreferencias` y la Mac lo cumple en la próxima pasada. Si la persona borra el cerebro, no reaparece solo.

Otro disco conectado a un equipo con la app nativa aparece en la misma pantalla con «Usar como cerebro». Eso lo vincula; las copias
automáticas de un disco nuevo se definen en una configuración como esta.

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
