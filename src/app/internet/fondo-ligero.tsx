/**
 * Fondo animado de la ventana del Wi-Fi gratuito: los colores líquidos del fondo de StarSeed OS hechos solo con CSS.
 * No descarga nada y solo mueve `transform`, así que va bien en el navegador reducido con el que cada sistema abre
 * un Wi-Fi. Debajo del fondo del OS: en internet normal, ese lo cubre cuando termina de cargar.
 * Los mismos valores están en `deploy/internet-gratuito/pagina.mjs`, la copia que sirve el nodo.
 */
const CSS = `
.ig-fondo{position:fixed;inset:0;z-index:-50;overflow:hidden;background:#070b1c;pointer-events:none}
.ig-fondo i{position:absolute;width:90vmax;height:90vmax;border-radius:50%;animation:ig-deriva 26s ease-in-out infinite alternate}
.ig-fondo i:nth-child(1){left:-35vmax;top:-45vmax;background:radial-gradient(closest-side,#f15a22b0,#f15a2200)}
.ig-fondo i:nth-child(2){right:-40vmax;top:-20vmax;background:radial-gradient(closest-side,#007fff99,#007fff00);animation-duration:34s;animation-direction:alternate-reverse}
.ig-fondo i:nth-child(3){left:-20vmax;bottom:-55vmax;background:radial-gradient(closest-side,#dc143c80,#dc143c00);animation-duration:41s}
.ig-fondo i:nth-child(4){right:-30vmax;bottom:-50vmax;background:radial-gradient(closest-side,#10b98166,#10b98100);animation-duration:30s;animation-direction:alternate-reverse}
@keyframes ig-deriva{from{transform:translate3d(0,0,0) scale(1)}to{transform:translate3d(14vmax,10vmax,0) scale(1.25)}}
@media (prefers-reduced-motion:reduce){.ig-fondo i{animation:none}}
`;

export function FondoLigero() {
    return (
        <div className="ig-fondo" aria-hidden data-testid="fondo-ligero">
            <style>{CSS}</style>
            <i /><i /><i /><i />
        </div>
    );
}
