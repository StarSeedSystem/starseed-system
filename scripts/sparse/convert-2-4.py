#!/usr/bin/env python3
"""
Convierte modelo PyTorch a formato disperso 2:4 para GPU NVIDIA (Ampere+).
Patrón 2:4 = 2 ceros por cada 4 pesos contiguos.
Uso: python3 convert-2-4.py --input modelo.pt --output modelo_2_4.sparsebundle --size 2g
"""

import argparse
import sys
from pathlib import Path

try:
    import torch
except ImportError:
    print("ERROR: PyTorch no instalado. pip install torch", file=sys.stderr)
    sys.exit(1)


def parse_size(s: str) -> int:
    s = s.lower().strip()
    if s.endswith('g'): return int(float(s[:-1]) * 1024**3)
    if s.endswith('m'): return int(float(s[:-1]) * 1024**2)
    if s.endswith('k'): return int(float(s[:-1]) * 1024)
    return int(s)


def apply_2_4(tensor: torch.Tensor) -> torch.Tensor:
    """Aplica dispersión 2:4 estructurada a tensor 2D."""
    orig_shape = tensor.shape
    if tensor.dim() != 2:
        tensor = tensor.view(-1, orig_shape[-1]) if tensor.dim() > 1 else tensor.view(1, -1)
    rows, cols = tensor.shape
    pad = (4 - cols % 4) % 4
    if pad: tensor = torch.nn.functional.pad(tensor, (0, pad))
    grouped = tensor.view(rows, -1, 4)
    _, idx = grouped.abs().topk(2, dim=2, largest=False)
    mask = torch.ones_like(grouped).scatter_(2, idx, 0)
    sparse = (grouped * mask).view(rows, -1)
    if pad: sparse = sparse[:, :-pad]
    return sparse.view(orig_shape)


def convert(input_path: Path, output_path: Path) -> dict:
    print(f"Cargando {input_path}...")
    state = torch.load(input_path, map_location='cpu', weights_only=True)
    if isinstance(state, dict):
        state = state.get('state_dict', state.get('model', state))

    total = sparse = 0
    converted = {}
    for name, ten in state.items():
        if not isinstance(ten, torch.Tensor):
            converted[name] = ten
            continue
        if ten.dim() == 2 and ('weight' in name or 'proj' in name or 'attn' in name):
            n = ten.numel()
            total += n
            st = apply_2_4(ten)
            nnz = (st != 0).sum().item()
            sparse += nnz
            converted[name] = st
            print(f"  {name}: {n:,} -> {nnz:,} ({100*(1-nnz/n):.1f}% dispersión)")
        else:
            converted[name] = ten
            if ten.dim() == 2: total += ten.numel(); sparse += ten.numel()

    output_path.parent.mkdir(parents=True, exist_ok=True)
    torch.save(converted, output_path)
    pct = 100 * (1 - sparse/total) if total else 0
    print(f"Guardado en {output_path}. Dispersión global: {pct:.1f}%")
    return {'total': total, 'sparse': sparse, 'pct': pct, 'path': str(output_path)}


def main():
    ap = argparse.ArgumentParser(description='Convierte a disperso 2:4 para GPU NVIDIA')
    ap.add_argument('--input', '-i', required=True)
    ap.add_argument('--output', '-o', required=True)
    ap.add_argument('--size', '-s', default='2g')
    args = ap.parse_args()

    inp, out = Path(args.input), Path(args.output)
    if not inp.exists() or inp.suffix not in ('.pt', '.bin'):
        print("ERROR: entrada .pt/.bin requerida", file=sys.stderr)
        sys.exit(1)
    print(f"Tamaño objetivo: {parse_size(args.size)/1024**3:.2f} GB")
    try:
        convert(inp, out)
    except Exception as e:
        print(f"ERROR: {e}", file=sys.stderr)
        sys.exit(1)


if __name__ == '__main__':
    main()