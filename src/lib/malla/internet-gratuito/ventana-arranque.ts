/**
 * Lo que hace `/internet` ANTES de que cargue el resto del sistema (INT1222-O · contrato §4).
 *
 * La página se ve enseguida, pero sus botones dependían de que llegara todo el JavaScript de StarSeed OS (varios MB):
 * con un Wi-Fi lento, o un trozo que se atasca, tocar no hacía nada, y quien venía de un nodo no veía ni el botón
 * para conectarse. Este guion va dentro del HTML: enseña ese botón y atiende los toques hasta que React toma el
 * relevo (`relevarGuion`). Solo la guía necesita el sistema: su toque se recuerda y se abre al cargar.
 * El guion es texto plano; se prueba ejecutándolo sobre el HTML que manda el servidor.
 */
import { CLAVE_VISITA, FICHA_VALIDA, PUERTA_NODO, VOLVER_DE_LA_CUENTA } from "./ventana-web";

/** Sobrevive a la recarga que hace el sistema si un trozo no llega (a los 2 min). */
const CLAVE_GUIA = "starseed.internet.guia";
const VALE_MS = 5 * 60_000;

/** Marcas en `<html>`: React no las toca, así que no chocan con lo que él pinta después. */
const NODO = "data-ig-nodo";
const ESPERA = "data-ig-espera";
const FALTA = "data-ig-falta";

export const CSS_VENTANA = `html[${NODO}] [data-ig-con]{display:block!important}html[${NODO}] [data-ig-sin]{display:none!important}
html[${ESPERA}] [data-ig-guia-normal]{display:none!important}html[${ESPERA}] [data-ig-guia-espera]{display:inline!important}
html[${FALTA}] #ig-faltan{display:block!important}`;

export const GUION_VENTANA = `(function(){try{
var w=window,d=document,h=d.documentElement,l=w.location,s=null,f=new URLSearchParams(l.hash.replace(/^#/,"")).get("ficha")||"";
try{s=w.sessionStorage}catch(e){}
if(!${FICHA_VALIDA}.test(f))f="";
if(f)h.setAttribute("${NODO}","");
try{if(Date.now()-Number(s.getItem("${CLAVE_GUIA}"))<${VALE_MS})h.setAttribute("${ESPERA}","")}catch(e){}
function nodo(ir){return "${PUERTA_NODO}/aceptar?condiciones=si&ficha="+f+(ir?"&ir="+ir:"")}
w.addEventListener("click",function(e){
if(w.__igRelevado)return;
var b=e.target&&e.target.closest&&e.target.closest("[data-ig]"),q=b&&b.getAttribute("data-ig"),u="";
if(!q||(q==="abrir"&&!f))return;
e.preventDefault();e.stopPropagation();
if(q==="guia"){h.setAttribute("${ESPERA}","");try{s.setItem("${CLAVE_GUIA}",String(Date.now()))}catch(x){}}
else if(q==="conectar"){var c=d.getElementById("ig-condiciones");if(c.checked)u=nodo();else{h.setAttribute("${FALTA}","");c.focus()}}
else if(q==="abrir")u=nodo("abrir");
else if(q==="instalar")u=f?nodo("instalar"):"/instalar";
else if(q==="cuenta"){u="/login";if(f){try{s.setItem("${CLAVE_VISITA}",l.hash.replace(/^#/,""))}catch(x){}u+="?next="+encodeURIComponent("${VOLVER_DE_LA_CUENTA}")}}
if(u)l.assign(u)},true);
d.addEventListener("change",function(e){if(!w.__igRelevado&&e.target.id==="ig-condiciones"){w.__igCondiciones=e.target.checked;h.removeAttribute("${FALTA}")}},true)
}catch(e){}})();`;

export interface LoQueYaToco {
    /** Pidió la guía mientras cargaba. */
    guia: boolean;
    condiciones: boolean;
    /** Tocó «Conectarme gratis» sin aceptar. */
    falta: boolean;
}

/** React ya atiende: el guion se aparta y cuenta lo que la persona hizo mientras tanto. */
export function relevarGuion(): LoQueYaToco {
    const w = window as unknown as { __igRelevado?: boolean; __igCondiciones?: boolean };
    const h = document.documentElement;
    const ya = { guia: h.hasAttribute(ESPERA), condiciones: w.__igCondiciones === true, falta: h.hasAttribute(FALTA) };
    w.__igRelevado = true;
    delete w.__igCondiciones;
    for (const a of [NODO, ESPERA, FALTA]) h.removeAttribute(a);
    try {
        window.sessionStorage.removeItem(CLAVE_GUIA);
    } catch {
        /* sin almacenamiento no había nada que borrar */
    }
    return ya;
}
