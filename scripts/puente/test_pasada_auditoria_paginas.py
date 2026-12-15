# -*- coding: utf-8 -*-
from __future__ import annotations

import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from pasada_auditoria_paginas import (
    auditar_pagina,
    auditar_arbol,
    ranking,
    a_json,
)


def test_auditar_pagina_calculo_puntos():
    texto = """
    // #123456 en comentario no cuenta
    const color = "#ff0000";
    const color2 = "#aabbcc";
    const color3 = "#123456";
    .foo {
      color: red !important;
    }
    """
    res = auditar_pagina(texto, "src/app/test/page.tsx")
    assert res["hex"] == 3
    assert res["importantes"] == 1
    assert res["px_grandes"] == 0
    assert res["sin_carga"] == 1
    assert res["sin_error"] == 1
    assert res["puntos"] == 19


def test_auditar_pagina_estados():
    texto = """
    import { Suspense } from 'react';
    export default function Page() {
      return <div>loading... errorboundary</div>;
    }
    """
    res = auditar_pagina(texto, "src/app/demo/page.tsx")
    assert res["sin_carga"] == 0
    assert res["sin_error"] == 0


def test_auditar_pagina_skeleton_y_error_boundary():
    texto = """
    import { Skeleton } from "@/components/ui/skeleton";
    function ErrorBoundary({ children }) { return children; }
    export default function Page() {
      return <ErrorBoundary><Skeleton /></ErrorBoundary>;
    }
    """
    res = auditar_pagina(texto, "src/app/demo/page.tsx")
    assert res["sin_carga"] == 0
    assert res["sin_error"] == 0
    assert res["puntos"] == 0


def test_auditar_pagina_px_y_hex_cortos():
    texto = """
    // font-size: 40px en comentario no cuenta
    .titulo { font-size: 32px; }
    .texto { font-size: 28px; }
    .borde { border-color: #abc; }
    """
    res = auditar_pagina(texto, "src/app/demo/page.tsx")
    assert res["px_grandes"] == 1
    assert res["hex"] == 1
    assert res["puntos"] == 2 + 1 + 10


def test_ranking_desempate_y_tope():
    filas = [
        {"ruta": "src/app/z/page.tsx", "puntos": 10},
        {"ruta": "src/app/a/page.tsx", "puntos": 10},
        {"ruta": "src/app/m/page.tsx", "puntos": 25},
    ]
    rk = ranking(filas, n=2)
    assert [f["ruta"] for f in rk] == ["src/app/m/page.tsx", "src/app/a/page.tsx"]
    assert ranking(filas, n=0) == []
    assert len(ranking(filas)) == 3


def test_ranking_y_arbol(tmp_path):
    app_dir = tmp_path / "src" / "app"
    p1 = app_dir / "a"
    p1.mkdir(parents=True)
    (p1 / "page.tsx").write_text("export default function A() { return <div style={{color:'#ff0000'}}>#112233 #445566</div>; }", encoding="utf-8")

    p2 = app_dir / "b"
    p2.mkdir(parents=True)
    (p2 / "page.tsx").write_text("export default function B() { return <div>loading error</div>; }", encoding="utf-8")

    (app_dir / "c" / "anidada").mkdir(parents=True)
    (app_dir / "c" / "anidada" / "page.tsx").write_text("export default function C() { return null; }", encoding="utf-8")
    (app_dir / "layout.tsx").write_text("export default function L() { return null; }", encoding="utf-8")

    filas = auditar_arbol(str(tmp_path))
    assert len(filas) == 3
    assert {f["ruta"] for f in filas} == {
        "src/app/a/page.tsx",
        "src/app/b/page.tsx",
        "src/app/c/anidada/page.tsx",
    }
    peor = max(filas, key=lambda f: f["puntos"])
    assert peor["ruta"] == "src/app/a/page.tsx"

    rk = ranking(filas, n=10)
    assert len(rk) == 3
    assert len(ranking(filas, n=2)) == 2
    json_str = a_json(rk)
    assert isinstance(json_str, str)
    assert "src/app/a/page.tsx" in json_str
