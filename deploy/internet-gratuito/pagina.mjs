/**
 * Página de bienvenida del Wi-Fi gratuito (INT1222) que sirve el propio nodo. Sin recursos externos: se abre antes de
 * tener internet. Si el aparato alcanza la web, salta a la ventana completa (`/internet`); si no, se queda esta.
 */
import { SIMBOLO } from "./simbolo.mjs";

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

const ESTILO = `
*{box-sizing:border-box}
body{margin:0;min-height:100vh;font:16px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:#eef4ff;background:#070b1c;padding:24px 16px 40px}
main{max-width:30rem;margin:0 auto}
h1{font-size:1.6rem;line-height:1.2;margin:.2rem 0 .5rem;text-wrap:balance}
h2{font-size:1.05rem;margin:0 0 .25rem}
p{margin:.25rem 0 .75rem;color:#c3d0e6}
.marca{color:#9fd0ff;font-weight:600;margin:0}
header{text-align:center}
.simbolo{display:block;margin:0 auto 8px}
.fondo{position:fixed;inset:0;z-index:-1;overflow:hidden}
.fondo i{position:absolute;width:90vmax;height:90vmax;border-radius:50%;animation:deriva 26s ease-in-out infinite alternate}
.fondo i:nth-child(1){left:-35vmax;top:-45vmax;background:radial-gradient(closest-side,#f15a22b0,#f15a2200)}
.fondo i:nth-child(2){right:-40vmax;top:-20vmax;background:radial-gradient(closest-side,#007fff99,#007fff00);animation-duration:34s;animation-direction:alternate-reverse}
.fondo i:nth-child(3){left:-20vmax;bottom:-55vmax;background:radial-gradient(closest-side,#dc143c80,#dc143c00);animation-duration:41s}
.fondo i:nth-child(4){right:-30vmax;bottom:-50vmax;background:radial-gradient(closest-side,#10b98166,#10b98100);animation-duration:30s;animation-direction:alternate-reverse}
@keyframes deriva{from{transform:translate3d(0,0,0) scale(1)}to{transform:translate3d(14vmax,10vmax,0) scale(1.25)}}
@media (prefers-reduced-motion:reduce){.fondo i{animation:none}}
.saltando .contenido{visibility:hidden}
section{border:1px solid #ffffff24;border-radius:16px;background:#0a0f20bf;padding:16px;margin:16px 0}
.boton{display:block;width:100%;text-align:center;font:inherit;font-weight:600;text-decoration:none;border-radius:12px;padding:13px 16px;margin:8px 0;cursor:pointer;border:1px solid #ffffff40;background:transparent;color:#eef4ff;transition:background-color .2s}
.boton:hover{background:#ffffff1a}
.boton:focus-visible,input:focus-visible,summary:focus-visible{outline:3px solid #7fbfff;outline-offset:2px}
.principal{background:#7fd6a4;border-color:#7fd6a4;color:#06210f}
.principal:hover{background:#9be6ba}
.guia{background:#7dd3fc;border-color:#7dd3fc;color:#04121f}
.guia:hover{background:#bae6fd}
label{display:flex;gap:10px;align-items:flex-start;cursor:pointer;margin:8px 0 12px}
input[type=checkbox]{width:22px;height:22px;flex:none;margin-top:1px;accent-color:#7fd6a4}
ul{margin:.25rem 0 0;padding-left:1.1rem;color:#c3d0e6}
li{margin:.35rem 0}
summary{cursor:pointer;color:#9fd0ff}
.aviso{border-color:#ffce6b80;background:#ffce6b1a;color:#ffe4ad}
small{color:#9fb0cb}`;

const pagina = (titulo, cuerpo, extra = "") => `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(titulo)}</title>${extra}<style>${ESTILO}</style></head><body><div class="fondo" aria-hidden="true"><i></i><i></i><i></i><i></i></div><main><header>${SIMBOLO}<p class="marca">StarSeed Internet Libre</p></header><div class="contenido">${cuerpo}</div></main></body></html>`;

/**
 * El propio aparato comprueba que alcanza la web antes de irse: una ventana en blanco sería peor que esta. Mientras
 * prueba (2,5 s como mucho) solo se ven el símbolo y el fondo. Sin JavaScript, la página se ve entera desde el inicio.
 */
const salto = (web, destino, nonce) => `<script nonce="${esc(nonce)}">(function(){var d=document.documentElement,i=new Image(),t;function queda(){clearTimeout(t);i.onload=i.onerror=null;d.className=""}d.className="saltando";t=setTimeout(queda,2500);i.onload=function(){clearTimeout(t);location.replace(${JSON.stringify(destino).replace(/</g, "\\u003c")});setTimeout(queda,6000)};i.onerror=queda;i.src=${JSON.stringify(`${web}/starseed-symbol-192.png?nodo=`).replace(/</g, "\\u003c")}+Date.now()})()</script>`;

/**
 * `destino`: la ventana completa en la web, o null si el nodo sabe que ahora no se alcanza. `lento`: el internet del nodo
 * llega por Bluetooth y la completa tardaría minutos en cargar; se queda esta, que ya está en el nodo.
 */
export function paginaBienvenida({ web, abrirApp, kbpsInvitado, aviso, pausado, destino, lento, nonce }) {
  if (pausado) {
    return pagina("Internet en pausa", `<h1>Ahora mismo este nodo no comparte internet</h1><p>${esc(pausado)}</p><p>Tu aparato volverá a tener conexión cuando el nodo la recupere o cuando otro nodo de la malla te alcance. No hace falta cambiar de red.</p>`, '<meta http-equiv="refresh" content="6">');
  }
  const w0 = web.replace(/\/$/, "");
  const w = esc(w0);
  return pagina("Wi-Fi gratuito de StarSeed", `
<h1>Internet gratis, compartido entre vecinos</h1>
<p>Este Wi-Fi lo sostienen personas con StarSeed OS. Puedes usarlo tal cual, o sumar tu aparato a la malla.</p>
${aviso ? `<p class="aviso" role="alert" style="border:1px solid;border-radius:12px;padding:10px 12px">${esc(aviso)}</p>` : ""}
<section><h2>¿Es tu primera vez?</h2>
<p>La guía te enseña cómo funciona StarSeed OS paso a paso. Al final decides si instalarlo o crear tu cuenta.</p>
<a class="boton guia" href="${esc(destino ? destino.replace("/internet", "/internet?guia=1") : `${w0}/`)}">Empezar la guía de introducción</a></section>
<section><h2>Con StarSeed OS</h2>
<p>Tu aparato también hace de router: todos llegan más lejos y tú tienes prioridad. Usas y ofreces la misma cantidad, con un límite que respeta tu aparato. Los datos móviles limitados no se comparten.</p>
<form method="post" action="/aceptar"><input type="hidden" name="condiciones" value="si"><input type="hidden" name="ir" value="abrir">
<button class="boton" type="submit">Ya lo tengo: abrir StarSeed OS</button></form>
<a class="boton" href="${w}/login">Iniciar sesión en mi cuenta</a>
<form method="post" action="/aceptar"><input type="hidden" name="condiciones" value="si"><input type="hidden" name="ir" value="instalar">
<button class="boton" type="submit">Instalar StarSeed OS</button></form>
<small>Abrir e instalar conectan tu aparato a internet: al pulsar aceptas las condiciones de uso de abajo.</small></section>
<section><h2>Solo el Wi-Fi gratis</h2>
<p>Sin cuenta y sin instalar nada. ${lento ? "Ahora mismo el internet de este nodo es lento: alcanza para mensajes y páginas sencillas." : `Tu aparato usa su Wi-Fi normal, hasta ${esc((kbpsInvitado / 1000).toLocaleString("es", { maximumFractionDigits: 1 }))} Mb/s.`}</p>
<form method="post" action="/aceptar">
<label><input type="checkbox" name="condiciones" value="si" required><span>Acepto las condiciones de uso</span></label>
<button class="boton principal" type="submit">Conectarme gratis</button></form>
<details><summary>Condiciones de uso</summary><ul>
<li>La velocidad se reparte entre todas las personas conectadas y tiene un límite.</li>
<li>Es una red abierta. Las páginas con candado (HTTPS) van protegidas; evita escribir datos personales en las demás.</li>
<li>No la uses para dañar, acosar ni para nada ilegal.</li>
<li>El nodo no guarda por dónde navegas. Recuerda tu aparato solo mientras sigues conectado.</li>
<li>Puedes moverte entre nodos sin volver aquí. Si te desconectas, esta ventana aparece otra vez.</li></ul></details></section>
<small>La guía y el inicio de sesión abren solo StarSeed. Para el resto de internet, acepta las condiciones.</small>`, destino && !aviso && !lento ? salto(w0, destino, nonce) : "");
}

/**
 * Ya hay internet. Al cargar esta página el sistema repite su prueba, ve que pasa y cierra su ventana (o cambia
 * «Cancelar» por «OK»); el `close()` ayuda donde se permite. Instalar no se cierra solo: queda el botón a la vista.
 */
export function paginaConectado({ web, abrirApp, guia, ir, nonce }) {
  const w = web.replace(/\/$/, "");
  const salir = '<form method="post" action="/salir"><button class="boton" type="submit">Desconectarme</button></form>';
  if (ir === "instalar") {
    return pagina("Instalar StarSeed OS", `<h1>Ya tienes internet: falta instalar</h1>
<a class="boton principal" href="${esc(w)}/instalar">Continuar con la instalación</a>
<p>Si tu sistema cierra esta ventana, abre <strong>${esc(w.replace(/^https?:\/\//, ""))}/instalar</strong> en tu navegador.</p>${salir}`);
  }
  // La ventanita de Android (una WebView, «; wv)») no abre otras apps: ahí el enlace solo daría una página de error.
  // El guion va al final del cuerpo: antes, el botón que quita aún no existiría.
  const abrir = ir === "abrir"
    ? `var a=document.getElementById("abrir");if(/; wv\\)/.test(navigator.userAgent)){a.remove()}else{location.href=${JSON.stringify(abrirApp).replace(/</g, "\\u003c")}}`
    : "";
  return pagina("Conectado", `<h1>Ya tienes internet</h1><p>Esta ventana se cierra sola. Si sigue aquí, toca «OK», «Listo» o la X. Te recordamos mientras sigas conectado, aunque cambies de nodo.</p>
${ir === "abrir" ? `<a class="boton principal" id="abrir" href="${esc(abrirApp)}">Abrir StarSeed OS</a><p>Si no se abre sola, abre StarSeed OS desde su icono.</p>` : ""}
<a class="boton guia" href="${esc(guia ?? web)}">Conocer StarSeed OS</a>
${salir}<script nonce="${esc(nonce)}">setTimeout(function(){window.close()},2000);${abrir}</script>`);
}
