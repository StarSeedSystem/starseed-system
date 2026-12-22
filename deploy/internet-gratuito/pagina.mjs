/** Página de bienvenida del Wi-Fi gratuito (INT1222). Sin recursos externos: se abre antes de tener internet. */

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

const ESTILO = `
*{box-sizing:border-box}
body{margin:0;min-height:100vh;font:16px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:#eef4ff;background:#070b16 radial-gradient(90rem 50rem at 50% -20rem,#123a6b 0,#070b16 70%);padding:24px 16px 40px}
main{max-width:30rem;margin:0 auto}
h1{font-size:1.6rem;line-height:1.2;margin:.2rem 0 .5rem;text-wrap:balance}
h2{font-size:1.05rem;margin:0 0 .25rem}
p{margin:.25rem 0 .75rem;color:#c3d0e6}
.marca{color:#7fbfff;font-weight:600;margin:0}
section{border:1px solid #ffffff24;border-radius:16px;background:#ffffff0d;padding:16px;margin:16px 0}
.boton{display:block;width:100%;text-align:center;font:inherit;font-weight:600;text-decoration:none;border-radius:12px;padding:13px 16px;margin:8px 0;cursor:pointer;border:1px solid #ffffff40;background:transparent;color:#eef4ff;transition:background-color .2s}
.boton:hover{background:#ffffff1a}
.boton:focus-visible,input:focus-visible,summary:focus-visible{outline:3px solid #7fbfff;outline-offset:2px}
.principal{background:#7fd6a4;border-color:#7fd6a4;color:#06210f}
.principal:hover{background:#9be6ba}
label{display:flex;gap:10px;align-items:flex-start;cursor:pointer;margin:8px 0 12px}
input[type=checkbox]{width:22px;height:22px;flex:none;margin-top:1px;accent-color:#7fd6a4}
ul{margin:.25rem 0 0;padding-left:1.1rem;color:#c3d0e6}
li{margin:.35rem 0}
summary{cursor:pointer;color:#9fd0ff}
.aviso{border-color:#ffce6b80;background:#ffce6b1a;color:#ffe4ad}
small{color:#9fb0cb}`;

const pagina = (titulo, cuerpo, extra = "") => `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(titulo)}</title>${extra}<style>${ESTILO}</style></head><body><main><p class="marca">StarSeed Internet Libre</p>${cuerpo}</main></body></html>`;

export function paginaBienvenida({ web, abrirApp, kbpsInvitado, aviso, pausado }) {
  if (pausado) {
    return pagina("Internet en pausa", `<h1>Ahora mismo este nodo no comparte internet</h1><p>${esc(pausado)}</p><p>Tu aparato volverá a tener conexión cuando el nodo la recupere o cuando otro nodo de la malla te alcance. No hace falta cambiar de red.</p>`, '<meta http-equiv="refresh" content="20">');
  }
  const w = esc(web.replace(/\/$/, ""));
  return pagina("Wi-Fi gratuito de StarSeed", `
<h1>Internet gratis, compartido entre vecinos</h1>
<p>Este Wi-Fi lo sostienen personas con StarSeed OS. Puedes usarlo tal cual, o sumar tu aparato a la malla.</p>
${aviso ? `<p class="aviso" role="alert" style="border:1px solid;border-radius:12px;padding:10px 12px">${esc(aviso)}</p>` : ""}
<section><h2>Con StarSeed OS</h2>
<p>Tu aparato también hace de router: todos llegan más lejos y tú tienes prioridad. Usas y ofreces la misma cantidad, con un límite que respeta tu aparato. Los datos móviles limitados no se comparten.</p>
<a class="boton" href="${esc(abrirApp)}">Ya lo tengo: abrir StarSeed OS</a>
<a class="boton" href="${w}/login">Iniciar sesión en mi cuenta</a>
<a class="boton" href="${w}/instalar">Instalar StarSeed OS</a></section>
<section><h2>Solo el Wi-Fi gratis</h2>
<p>Sin cuenta y sin instalar nada. Tu aparato usa su Wi-Fi normal, hasta ${esc((kbpsInvitado / 1000).toLocaleString("es", { maximumFractionDigits: 1 }))} Mb/s.</p>
<form method="post" action="/aceptar">
<label><input type="checkbox" name="condiciones" value="si" required><span>Acepto las condiciones de uso</span></label>
<button class="boton principal" type="submit">Conectarme gratis</button></form>
<details><summary>Condiciones de uso</summary><ul>
<li>La velocidad se reparte entre todas las personas conectadas y tiene un límite.</li>
<li>Es una red abierta. Las páginas con candado (HTTPS) van protegidas; evita escribir datos personales en las demás.</li>
<li>No la uses para dañar, acosar ni para nada ilegal.</li>
<li>El nodo no guarda por dónde navegas. Recuerda tu aparato solo mientras sigues conectado.</li>
<li>Puedes moverte entre nodos sin volver aquí. Si te desconectas, esta ventana aparece otra vez.</li></ul></details></section>
<small>Al elegir instalar o iniciar sesión se abre solo StarSeed. Para el resto de internet, acepta las condiciones.</small>`);
}

export const paginaConectado = ({ web }) => pagina("Conectado", `<h1>Ya tienes internet</h1><p>Puedes cerrar esta ventana. Te recordamos mientras sigas conectado, aunque cambies de nodo.</p>
<a class="boton principal" href="${esc(web)}">Conocer StarSeed OS</a>
<form method="post" action="/salir"><button class="boton" type="submit">Desconectarme</button></form>`);
