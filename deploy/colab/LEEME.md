# Google Colab en MetaGenesis

Colab es un medio de **proceso bajo demanda**: trabajos sueltos (por ejemplo, correr un modelo local sobre un lote
de peticiones y traer el resultado). No es un trabajador permanente del enjambre: el plan gratis de Colab prohíbe
SSH, escritorios remotos y trabajadores de cómputo distribuido, así que aquí nunca se abre un túnel.

Cada trabajo hace: crear entorno (GPU si el plan la permite) → abrir sesión → ejecutar código → recoger la salida →
cerrar sesión y entorno. Siempre cierra lo que abre. Tope por defecto: 30 minutos (máximo 12 h en gratis).

## El paso único de Maggasukha

Copia esto en la Terminal. Solo te pedirá iniciar sesión en el navegador (cuenta de Google de Colab):

```
gcloud auth application-default login --scopes=openid,https://www.googleapis.com/auth/cloud-platform,https://www.googleapis.com/auth/userinfo.email,https://www.googleapis.com/auth/colaboratory && gcloud auth application-default set-quota-project "$(gcloud config get-value project)" && gcloud services enable colaboratory.googleapis.com
```

Nada se paga. Si Google pidiera activar la facturación para habilitar la API, para y avisa: la facturación
de Google Cloud de esta cuenta está desactivada a propósito y debe seguir así.

## Uso

```
python3 scripts/puente/medio_colab.py estado
python3 scripts/puente/medio_colab.py trabajo --archivo deploy/colab/modelo_local.py
python3 scripts/puente/medio_colab.py trabajo --archivo deploy/colab/modelo_local.py --sin-gpu
```

`modelo_local.py` baja Qwen2.5-1.5B-Instruct (cabe de sobra en una T4 de 16 GB) con `huggingface_hub` y devuelve
las respuestas como JSON por la salida estándar. Detalle y citas: `architecture/colab-nodo-1212.md`.
