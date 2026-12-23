// ════════════════════════════════════════════════════════════════
// StarSeed OS — Animaciones del cursor StarSeed vivo (CUR1221A)
// Estados (`e-*`, permanentes) y golpes (`g-*`, de una vez) del SVG de
// cursor-starseed.ts. Los golpes van DESPUÉS de los estados: con la misma
// especificidad gana el último, y el parpadeo del clic debe pisar al de reposo.
// Con movimiento reducido no se anima nada.
// ════════════════════════════════════════════════════════════════

export const CSS_CURSOR_STARSEED = `
.ssc{display:block;overflow:visible}
.ssc .c-todo{transform-box:view-box;transform-origin:500px 0px;transition:transform 220ms cubic-bezier(.34,1.56,.64,1)}
.ssc .c-iris,.ssc .c-iris-a,.ssc .c-psup,.ssc .c-pinf,.ssc .c-pest,.ssc .c-chispa,.ssc .c-orbita,.ssc .c-flecha,.ssc .c-mira,.ssc .c-tachado,.ssc .c-aura,.ssc .c-barrido,.ssc .c-prisma,.ssc .t-psup,.ssc .t-pinf{transform-box:fill-box}
.ssc .c-iris{transition:transform 180ms cubic-bezier(.22,1,.36,1)}
.ssc .c-iris-a{transform-origin:50% 50%}
.ssc .c-psup,.ssc .t-psup{transform-origin:50% 0%;transform:scaleY(0)}
.ssc .c-pinf,.ssc .t-pinf{transform-origin:50% 100%;transform:scaleY(0)}
.ssc .c-pest{opacity:0}
.ssc .c-chispa{transform-origin:50% 50%;transform:scale(0);opacity:0}
.ssc .c-onda{transform-box:fill-box;transform-origin:50% 50%;transform:scale(0);opacity:0}
.ssc .c-aura{opacity:0}
.ssc .c-orbita{opacity:0;transform-origin:50% 50%}
.ssc .c-flecha{opacity:0}
.ssc .c-mira{opacity:0}
.ssc .c-tachado{opacity:0}
.ssc .c-barrido{opacity:0}
.ssc .c-texto{display:none}
.ssc.e-texto .c-flecha-cuerpo{display:none}
.ssc.e-texto .c-texto{display:inline}

/* Parpadeo base: 190 ms, como el ojo del escritorio */
@keyframes ssc-sup{0%,100%{transform:scaleY(0)}42%,58%{transform:scaleY(1)}}
@keyframes ssc-inf{0%,100%{transform:scaleY(0)}42%,58%{transform:scaleY(.82)}}
@keyframes ssc-pest{0%,30%,72%,100%{opacity:0}42%,58%{opacity:1}}
@keyframes ssc-chispa{0%{transform:scale(0) rotate(0);opacity:0}30%{transform:scale(1.25) rotate(45deg);opacity:1}100%{transform:scale(.2) rotate(90deg);opacity:0}}

/* Estados permanentes */
@keyframes ssc-respira{0%,100%{stroke-opacity:.78}50%{stroke-opacity:1}}
@keyframes ssc-reposo-sup{0%,90%,100%{transform:scaleY(0)}92.5%,93.5%{transform:scaleY(1)}}
@keyframes ssc-reposo-inf{0%,90%,100%{transform:scaleY(0)}92.5%,93.5%{transform:scaleY(.82)}}
@keyframes ssc-mirada{0%,20%{transform:translate(0,0)}24%,44%{transform:translate(-40px,10px)}48%,70%{transform:translate(34px,-14px)}74%,100%{transform:translate(0,0)}}
.ssc.e-reposo .c-canto,.ssc.e-flecha .c-canto{animation:ssc-respira 6s ease-in-out infinite}
.ssc.e-reposo .c-psup{animation:ssc-reposo-sup 6.4s infinite}
.ssc.e-reposo .c-pinf{animation:ssc-reposo-inf 6.4s infinite}
/* CUR1221B: sin parpadeo ocioso. :where() no suma especificidad, así los golpes siguen ganando */
.ssc.e-reposo:where(.sin-ocio) .c-psup,.ssc.e-reposo:where(.sin-ocio) .c-pinf{animation:none}

.ssc.e-enlace .c-iris-a{transform:scale(1.16);transition:transform 220ms cubic-bezier(.34,1.56,.64,1)}
@keyframes ssc-barrido{0%{transform:translateX(-120px);opacity:0}15%{opacity:.7}60%{transform:translateX(1100px);opacity:.7}61%,100%{opacity:0;transform:translateX(1100px)}}
.ssc.e-enlace .c-barrido{animation:ssc-barrido 1.6s cubic-bezier(.4,0,.2,1) infinite}

@keyframes ssc-giro{to{transform:rotate(360deg)}}
@keyframes ssc-matiz{to{filter:hue-rotate(360deg)}}
@keyframes ssc-ronda{0%{transform:translate(0,-60px)}25%{transform:translate(60px,0)}50%{transform:translate(0,60px)}75%{transform:translate(-60px,0)}100%{transform:translate(0,-60px)}}
.ssc.e-cargando .c-prisma{animation:ssc-matiz 2.4s linear infinite}
.ssc.e-cargando .c-orbita{opacity:1;animation:ssc-giro 1.2s linear infinite}
.ssc.e-cargando .c-iris-a{animation:ssc-ronda 1.2s linear infinite}

@keyframes ssc-aura{0%,100%{opacity:.25;stroke-width:60}50%{opacity:.85;stroke-width:120}}
@keyframes ssc-escucha{0%,100%{transform:scale(1)}20%{transform:scale(1.12)}35%{transform:scale(.96)}55%{transform:scale(1.2)}75%{transform:scale(1.02)}}
.ssc.e-astraura .c-aura{animation:ssc-aura 2.2s ease-in-out infinite}
.ssc.e-astraura .c-iris-a{animation:ssc-escucha 1.1s ease-in-out infinite}

.ssc.e-prohibido .c-psup{transform:scaleY(1)}
.ssc.e-prohibido .c-pinf{transform:scaleY(.82)}
.ssc.e-prohibido .c-pest{opacity:1}
@keyframes ssc-niega{0%,100%{transform:translateX(0)}20%{transform:translateX(-26px)}40%{transform:translateX(22px)}60%{transform:translateX(-14px)}80%{transform:translateX(8px)}}
.ssc.e-prohibido .c-tachado{opacity:1}
.ssc.e-prohibido .c-todo{animation:ssc-niega 900ms ease-in-out infinite;animation-delay:1.2s}

@keyframes ssc-flechas{0%,100%{opacity:.35;transform:scale(.9)}50%{opacity:1;transform:scale(1.08)}}
.ssc.e-mover .c-flecha{animation:ssc-flechas 1.4s ease-in-out infinite;transform-origin:50% 50%}

.ssc.e-precision .c-mira{opacity:1}
.ssc.e-precision .c-todo{transform:scale(.78)}
@keyframes ssc-mira{0%,100%{stroke-dashoffset:0}50%{stroke-dashoffset:60}}
.ssc.e-precision .c-mira line{animation:ssc-mira 1.6s linear infinite}

.ssc.e-remoto .c-aura{opacity:.7}
.ssc.e-remoto .c-iris-a{animation:ssc-mirada 4s ease-in-out infinite}

@keyframes ssc-siembra{0%{transform:scale(0) rotate(-40deg);opacity:0}60%{transform:scale(1.12) rotate(4deg);opacity:1}100%{transform:scale(1) rotate(0);opacity:1}}
@keyframes ssc-abre{0%,45%{transform:scaleY(1)}100%{transform:scaleY(0)}}
@keyframes ssc-abre-inf{0%,45%{transform:scaleY(.82)}100%{transform:scaleY(0)}}

/* Golpes de una vez: después de los estados para ganarles con la misma especificidad */
/* CUR1222A: parpadeo de 240 ms (190 se perdía en un cursor de 30 px) y una onda de luz desde la punta */
@keyframes ssc-onda{0%{transform:scale(.15);opacity:1}100%{transform:scale(1.7);opacity:0}}
@keyframes ssc-pulso{0%,100%{transform:scale(1)}35%{transform:scale(.88)}70%{transform:scale(1.05)}}
.ssc.g-clic .c-psup,.ssc.g-clic .t-psup{animation:ssc-sup 240ms cubic-bezier(.4,0,.2,1)}
.ssc.g-clic .c-pinf,.ssc.g-clic .t-pinf{animation:ssc-inf 240ms cubic-bezier(.4,0,.2,1)}
.ssc.g-clic .c-pest{animation:ssc-pest 240ms linear}
.ssc.g-clic .c-chispa{animation:ssc-chispa 420ms cubic-bezier(.22,1,.36,1)}
.ssc.g-clic .c-onda{animation:ssc-onda 420ms cubic-bezier(.22,1,.36,1)}
.ssc.g-clic:not(.e-precision) .c-todo,.ssc.g-doble:not(.e-precision) .c-todo{animation:ssc-pulso 260ms cubic-bezier(.34,1.56,.64,1)}
.ssc.g-doble .c-onda{animation:ssc-onda 260ms cubic-bezier(.22,1,.36,1) 2}
.ssc.g-derecho .c-onda{animation:ssc-onda 420ms cubic-bezier(.22,1,.36,1);stroke-dasharray:120 90}
.ssc.g-doble .c-psup,.ssc.g-doble .t-psup{animation:ssc-sup 170ms cubic-bezier(.4,0,.2,1) 2}
.ssc.g-doble .c-pinf,.ssc.g-doble .t-pinf{animation:ssc-inf 170ms cubic-bezier(.4,0,.2,1) 2}
.ssc.g-doble .c-pest{animation:ssc-pest 170ms linear 2}
.ssc.g-doble .c-chispa{animation:ssc-chispa 520ms cubic-bezier(.22,1,.36,1)}
@keyframes ssc-guino{0%,100%{transform:scaleY(0)}30%,70%{transform:scaleY(.78)}}
@keyframes ssc-guino-iris{0%,100%{transform:translate(0,0)}30%,70%{transform:translate(70px,-20px)}}
.ssc.g-derecho .c-psup{animation:ssc-guino 420ms cubic-bezier(.22,1,.36,1)}
.ssc.g-derecho .c-iris-a{animation:ssc-guino-iris 420ms cubic-bezier(.22,1,.36,1)}
.ssc.g-mantener .c-psup{transform:scaleY(.5);transition:transform 160ms;animation:none}
.ssc.g-mantener .c-pinf{transform:scaleY(.3);transition:transform 160ms;animation:none}
.ssc.g-mantener .c-todo{transform:scale(.9);transition:transform 180ms cubic-bezier(.34,1.56,.64,1)}
/* CUR1222A: arrastrar (pulsado y moviendo) enseña las cuatro flechas aunque debajo no haya un asa */
.ssc.g-arrastra .c-flecha{animation:ssc-flechas 900ms ease-in-out infinite;transform-origin:50% 50%}
.ssc.g-arrastra .c-iris-a{transform:scale(.86)}

@keyframes ssc-nace{0%{transform:scale(0) rotate(-40deg);opacity:0}60%{transform:scale(1.12) rotate(4deg);opacity:1}100%{transform:scale(1) rotate(0);opacity:1}}
.ssc.g-siembra .c-todo{animation:ssc-nace 520ms cubic-bezier(.34,1.56,.64,1)}
.ssc.g-siembra .c-psup{animation:ssc-abre 520ms cubic-bezier(.22,1,.36,1)}
.ssc.g-siembra .c-pinf{animation:ssc-abre-inf 520ms cubic-bezier(.22,1,.36,1)}
/* CUR1221B: agitar el ratón agranda el cursor desde la punta para encontrarlo */
.ssc.g-agita .c-todo{transform:scale(2.2);transition:transform 260ms cubic-bezier(.34,1.56,.64,1)}
@media (prefers-reduced-motion: reduce){
  .ssc *,.ssc{animation:none !important;transition:none !important}
}
`;
