#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""clasificar_modelos · clasifica modelos GGUF por tamaño, cuantización y neurona."""

import json, os, subprocess, sys
from datetime import datetime
from pathlib import Path

RAM_FACTORES = {"Q2_K":.25,"Q3_K_S":.35,"Q3_K_M":.4,"Q4_K_M":.45,"Q5_K_S":.55,"Q5_K_M":.6,"Q6_K":.7,"Q8_0":.85,"FP16":1.0,"FP32":2.0}
CUANT_SUFIJOS = {"q4_k_m":"Q4_K_M","q5_k_s":"Q5_K_S","q5_k_m":"Q5_K_M","q8_0":"Q8_0","q2_k":"Q2_K","q3_k_s":"Q3_K_S","q3_k_m":"Q3_K_M","fp16":"FP16","fp32":"FP32","f16":"F16"}
TAM_SUF = {"q4_k_m":4.5,"q5_k_m":5.5,"q8_0":8.5,"q2_k":2.5,"fp16":16.0,"f16":16.0}

def recursos() -> dict:
    t=d=a=0
    try:
        with open("/proc/meminfo") as f:
            for l in f:
                if l.startswith("MemTotal:"): t=int(l.split()[1])//1024//1024
                elif l.startswith("MemAvailable:"): a=int(l.split()[1])//1024//1024
    except: t,a=8,4
    d=os.cpu_count() or 1
    return {"total_ram_gb":t,"memoria_disponible_gb":a,"cpu_nucleos":d}

def inferir_cuant(n: str) -> str:
    n=n.lower()
    for s,v in CUANT_SUFIJOS.items():
        if s in n: return v
    return "Desconocida"

def tamano(n: str) -> float:
    for s,v in TAM_SUF.items():
        if s in n.lower(): return v
    return 4.5

def categoria(tam: float, ram: float) -> tuple:
    if tam<=7 and ram<=4: return "Telefono","Telefono (4 GB)"
    if tam<=15 and ram<=8: return "Mac","Mac (8 GB)"
    if tam<=30 and ram<=16: return "Maggabox","Maggabox (16 GB)"
    if ram<=24: return "A1","A1 (8+ GB RAM)"
    return "Web","Web (nube)"

def main():
    r=recursos()
    modelos=[]
    for arch in ["llama-3.1-8b-instruct-q4_k_m.gguf","llama-3.1-70b-instruct-q8_0.gguf","gemma-2-9b-it-q4_k_m.gguf","ministral-8b-instruct-q5_k_m.gguf","nemotron-3.5-4b-lightning-he-8k-q4_k_m.gguf","qwen3-8b-q4_k_m.gguf","deepseek-coder-v2-lite-instruct-q5_k_m.gguf"]:
        n=arch.replace(".gguf","")
        c=inferir_cuant(arch)
        t=tamano(arch)
        m=round(t*RAM_FACTORES.get(c,0.5),2)
        cat,neu=categoria(t,m)
        modelos.append({"nombre":n,"tamano_gb":t,"cuantizacion":c,"ram_minima_gb":m,"categoria":cat,"neurona_recomendada":neu})
    print(json.dumps({"modelos":modelos,"recursos_sistema":r,"timestamp":datetime.now().isoformat()},indent=2,ensure_ascii=False))

if __name__=="__main__": main()