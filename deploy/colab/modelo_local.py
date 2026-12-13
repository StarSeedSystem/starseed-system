# Código que `medio_colab.py trabajo` manda a Colab (2026-12-12). Corre DENTRO de Colab, no en la Mac.
# Instala y corre un modelo pequeño de pesos abiertos con GPU y devuelve las respuestas por la salida estándar.
# Modelo: Qwen/Qwen2.5-1.5B-Instruct (~3 GB en fp16, cabe holgado en una T4 de 16 GB; licencia Apache-2.0).
# Sin servidor web, sin túnel: entra una lista de peticiones, sale un JSON.
# Las peticiones van en la variable PETICIONES (lista de textos); si no se cambia, corre una prueba corta.
import json
import subprocess
import sys

MODELO = "Qwen/Qwen2.5-1.5B-Instruct"
PETICIONES = ["Resume en una frase qué es un sistema operativo social descentralizado."]
MAX_TOKENS = 200

subprocess.run([sys.executable, "-m", "pip", "install", "-q", "huggingface_hub", "transformers", "accelerate"], check=True)

import torch  # noqa: E402
from huggingface_hub import snapshot_download  # noqa: E402
from transformers import AutoModelForCausalLM, AutoTokenizer  # noqa: E402

ruta = snapshot_download(MODELO)
dispositivo = "cuda" if torch.cuda.is_available() else "cpu"
tok = AutoTokenizer.from_pretrained(ruta)
tipo = torch.float16 if dispositivo == "cuda" else torch.float32
try:  # las versiones nuevas de transformers piden `dtype`; las anteriores, `torch_dtype`
    modelo = AutoModelForCausalLM.from_pretrained(ruta, dtype=tipo)
except TypeError:
    modelo = AutoModelForCausalLM.from_pretrained(ruta, torch_dtype=tipo)
modelo = modelo.to(dispositivo)

respuestas = []
for texto in PETICIONES:
    # (12-12, medido en Colab con una T4) `apply_chat_template` devuelve ya un diccionario, no un tensor:
    # se pide así a propósito y se pasa entero a `generate`; el largo de la entrada sale de `input_ids`.
    entrada = tok.apply_chat_template([{"role": "user", "content": texto}], add_generation_prompt=True,
                                      return_tensors="pt", return_dict=True).to(dispositivo)
    with torch.no_grad():
        salida = modelo.generate(**entrada, max_new_tokens=MAX_TOKENS, do_sample=False)
    respuestas.append(tok.decode(salida[0][entrada["input_ids"].shape[1]:], skip_special_tokens=True).strip())

print(json.dumps({"modelo": MODELO, "dispositivo": dispositivo, "respuestas": respuestas}, ensure_ascii=False))
