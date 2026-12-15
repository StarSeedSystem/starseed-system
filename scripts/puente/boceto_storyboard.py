import html

def boceto_html(storyboard: dict) -> str:
    """
    Crea un HTML autocontenido (sin recursos externos ni scripts) con la paleta de la marca.
    Es un boceto estático y NO una composición HyperFrames real.
    """
    titulo = html.escape(storyboard.get("titulo", "Boceto de Storyboard"))
    escenas = storyboard.get("escenas", [])
    
    # Recortar si hay más de 40 escenas
    aviso = ""
    if len(escenas) > 40:
        escenas = escenas[:40]
        aviso = '<div style="color: #ff5e5e; padding: 10px; border: 1px solid #ff5e5e; margin-bottom: 20px;">Aviso: Se han recortado las escenas excedentes (límite 40).</div>'
    
    total_duracion = 0
    html_escenas = ""
    
    for i, escena in enumerate(escenas):
        n = i + 1
        duracion = escena.get("duracion_s", 3)
        total_duracion += duracion
        plano = html.escape(str(escena.get("plano", "N/A")))
        texto = html.escape(str(escena.get("texto", "")))
        
        html_escenas += f"""
        <section style="margin-bottom: 20px; padding: 15px; border-left: 4px solid #5ee7ff; background: #161625;">
            <h3 style="margin-top: 0; color: #a78bfa;">Escena {n}</h3>
            <p><strong>Duración:</strong> {duracion}s</p>
            <p><strong>Plano:</strong> {plano}</p>
            <p><strong>Contenido:</strong> {texto}</p>
            <div style="width: 100%; background: #0a0a14; height: 10px; margin-top: 10px;">
                <div style="width: {(duracion / 30) * 100}%; background: #5ee7ff; height: 100%;"></div>
            </div>
        </section>
        """
        
    return f"""<!DOCTYPE html>
<html>
<head>
    <meta charset="UTF-8">
    <title>{titulo}</title>
</head>
<body style="background: #0a0a14; color: #ffffff; font-family: sans-serif; padding: 20px;">
    <h1>{titulo}</h1>
    <p>Total duración: {total_duracion}s</p>
    {aviso}
    {html_escenas}
</body>
</html>
"""

def guardar(storyboard: dict, ruta: str):
    with open(ruta, "w", encoding="utf-8") as f:
        f.write(boceto_html(storyboard))
