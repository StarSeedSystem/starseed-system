/** Escenas vivas del salvapantallas (SAL1224): lienzo 2D puro, sin dependencias. Todas responden al puntero. */
import type { EscenaId } from "./config";

export interface OpcionesEscena { colores: string[]; cantidad: number }
export interface Puntero { x: number; y: number; /** 0 = sin tocar hace rato, 1 = ahora. */ fuerza: number }
/** Pinta un cuadro. `t` y `dt` en segundos, ya multiplicados por la velocidad elegida. */
export type Pintor = (ctx: CanvasRenderingContext2D, t: number, dt: number, p: Puntero) => void;

const TAU = Math.PI * 2;
const al = (a: number, b: number) => a + Math.random() * (b - a);
const conAlfa = (hex: string, a: number) => `${hex}${Math.round(Math.max(0, Math.min(1, a)) * 255).toString(16).padStart(2, "0")}`;

function limpiar(ctx: CanvasRenderingContext2D, w: number, h: number, alfa = 1) {
    ctx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = alfa;
    ctx.fillStyle = "#05040f";
    ctx.fillRect(0, 0, w, h);
    ctx.globalAlpha = 1;
}

function halo(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string, a: number) {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, conAlfa(color, a));
    g.addColorStop(1, conAlfa(color, 0));
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
}

type Fabrica = (w: number, h: number, o: OpcionesEscena) => Pintor;

const constelacion: Fabrica = (w, h, { colores, cantidad }) => {
    const n = Math.round(Math.min(150, (w * h) / 13000) * cantidad);
    const alcance = Math.min(170, Math.max(80, Math.min(w, h) * 0.2));
    const ps = Array.from({ length: n }, (_, i) => ({ x: al(0, w), y: al(0, h), vx: al(-14, 14), vy: al(-14, 14), r: al(0.8, 2.6), c: colores[i % colores.length] }));
    return (ctx, _t, dt, p) => {
        limpiar(ctx, w, h);
        halo(ctx, w * 0.25, h * 0.3, Math.max(w, h) * 0.5, colores[0], 0.1);
        halo(ctx, w * 0.8, h * 0.75, Math.max(w, h) * 0.5, colores[1 % colores.length], 0.12);
        for (const q of ps) {
            const dx = p.x - q.x, dy = p.y - q.y, d = Math.hypot(dx, dy) || 1;
            if (p.fuerza > 0 && d < alcance * 2) { q.x += (dx / d) * 30 * dt * p.fuerza; q.y += (dy / d) * 30 * dt * p.fuerza; }
            q.x = (q.x + q.vx * dt + w) % w;
            q.y = (q.y + q.vy * dt + h) % h;
        }
        ctx.lineWidth = 1;
        for (let i = 0; i < n; i++) {
            const a = ps[i];
            for (let j = i + 1; j < n; j++) {
                const b = ps[j], d = Math.hypot(a.x - b.x, a.y - b.y);
                if (d < alcance) {
                    ctx.strokeStyle = conAlfa(a.c, (1 - d / alcance) * 0.4);
                    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
                }
            }
            ctx.fillStyle = a.c;
            ctx.beginPath(); ctx.arc(a.x, a.y, a.r, 0, TAU); ctx.fill();
        }
    };
};

const aurora: Fabrica = (w, h, { colores, cantidad }) => {
    const cintas = Math.max(3, Math.round(5 * cantidad));
    const estrellas = Array.from({ length: 110 }, () => ({ x: al(0, w), y: al(0, h * 0.8), r: al(0.4, 1.3), f: al(0, TAU) }));
    return (ctx, t, _dt, p) => {
        limpiar(ctx, w, h);
        for (const e of estrellas) {
            ctx.fillStyle = `rgba(255,255,255,${0.35 + 0.3 * Math.sin(t + e.f)})`;
            ctx.fillRect(e.x, e.y, e.r, e.r);
        }
        ctx.globalCompositeOperation = "lighter";
        const paso = Math.max(6, w / 150);
        for (let i = 0; i < cintas; i++) {
            const c = colores[i % colores.length], base = h * (0.42 + 0.09 * i);
            for (let x = 0; x < w + paso; x += paso) {
                const cerca = p.fuerza * Math.exp(-(((x - p.x) / (w * 0.12)) ** 2)) * h * 0.08;
                const y = base + Math.sin(x * 0.0035 + t * 0.35 + i * 1.7) * h * 0.1 + Math.sin(x * 0.009 - t * 0.5 + i) * h * 0.035 - cerca;
                const alto = h * (0.28 + 0.14 * Math.sin(x * 0.006 + t * 0.6 + i * 2.1));
                const g = ctx.createLinearGradient(0, y - alto, 0, y + h * 0.04);
                g.addColorStop(0, conAlfa(c, 0));
                g.addColorStop(0.8, conAlfa(c, 0.17 + 0.09 * Math.sin(x * 0.03 + t + i)));
                g.addColorStop(1, conAlfa(c, 0));
                ctx.fillStyle = g;
                ctx.fillRect(x, y - alto, paso + 0.5, alto + h * 0.04);
            }
        }
        ctx.globalCompositeOperation = "source-over";
    };
};

const hiperespacio: Fabrica = (w, h, { colores, cantidad }) => {
    const n = Math.round(420 * cantidad);
    const nueva = (z = al(0.05, 1)) => ({ x: al(-1, 1), y: al(-1, 1), z, c: Math.random() < 0.55 ? "#ffffff" : colores[Math.floor(Math.random() * colores.length)] });
    const es = Array.from({ length: n }, () => nueva());
    let cx = w / 2, cy = h / 2;
    return (ctx, _t, dt, p) => {
        limpiar(ctx, w, h);
        const k = Math.min(1, dt * 2);
        cx += ((p.fuerza > 0 ? w / 2 + (p.x - w / 2) * 0.5 : w / 2) - cx) * k;
        cy += ((p.fuerza > 0 ? h / 2 + (p.y - h / 2) * 0.5 : h / 2) - cy) * k;
        halo(ctx, cx, cy, Math.max(w, h) * 0.45, colores[0], 0.14);
        const R = Math.max(w, h) * 0.5;
        for (let i = 0; i < n; i++) {
            const e = es[i], z0 = e.z;
            e.z -= dt * 0.16;
            if (e.z <= 0.02) { es[i] = nueva(1); continue; }
            const x = cx + (e.x / e.z) * R * 0.5, y = cy + (e.y / e.z) * R * 0.5;
            if (x < -50 || x > w + 50 || y < -50 || y > h + 50) { es[i] = nueva(1); continue; }
            const cola = Math.min(0.05, (z0 - e.z) * 5) + e.z;
            ctx.strokeStyle = conAlfa(e.c, 1 - e.z);
            ctx.lineWidth = (1 - e.z) * 2.4 + 0.3;
            ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(cx + (e.x / cola) * R * 0.5, cy + (e.y / cola) * R * 0.5); ctx.stroke();
        }
    };
};

const oceano: Fabrica = (w, h, { colores, cantidad }) => {
    const capas = Math.max(3, Math.round(6 * cantidad));
    return (ctx, t, _dt, p) => {
        limpiar(ctx, w, h);
        halo(ctx, w * 0.5, h * 0.34, Math.min(w, h) * 0.75, colores[0], 0.28);
        for (let i = 0; i < capas; i++) {
            const y0 = h * (0.46 + (0.5 * i) / capas), c = colores[i % colores.length], amp = h * (0.018 + 0.006 * i);
            ctx.beginPath(); ctx.moveTo(0, h);
            for (let x = 0; x <= w + 8; x += 8) {
                const toque = p.fuerza * Math.sin((x - p.x) * 0.03 - t * 4) * Math.exp(-Math.abs(x - p.x) / (w * 0.12)) * h * 0.03;
                ctx.lineTo(x, y0 + Math.sin(x * (0.006 - i * 0.0005) + t * (0.5 + i * 0.12) + i * 1.3) * amp + Math.sin(x * 0.014 - t * 0.7 + i) * amp * 0.4 + toque);
            }
            ctx.lineTo(w, h); ctx.closePath();
            const g = ctx.createLinearGradient(0, y0 - amp, 0, h);
            g.addColorStop(0, conAlfa(c, 0.4)); g.addColorStop(0.5, conAlfa(c, 0.1)); g.addColorStop(1, "#05040fcc");
            ctx.fillStyle = g; ctx.fill();
            ctx.strokeStyle = conAlfa(c, 0.5); ctx.lineWidth = 1.2; ctx.stroke();
        }
    };
};

const orbitas: Fabrica = (w, h, { colores, cantidad }) => {
    const lado = Math.min(w, h), n = Math.round(9 * cantidad);
    const os = Array.from({ length: n }, (_, i) => ({ r: lado * (0.1 + (0.4 * (i + 1)) / n), giro: al(0, TAU), plano: al(0.25, 0.95), v: al(0.15, 0.55) * (i % 2 ? 1 : -1), f: al(0, TAU), c: colores[i % colores.length], t: al(2.5, 6) }));
    let ix = 0, iy = 0;
    return (ctx, t, dt, p) => {
        limpiar(ctx, w, h);
        ix += ((p.fuerza * (p.x - w / 2)) / w - ix) * Math.min(1, dt * 2);
        iy += ((p.fuerza * (p.y - h / 2)) / h - iy) * Math.min(1, dt * 2);
        ctx.save();
        ctx.translate(w / 2, h / 2);
        ctx.globalCompositeOperation = "lighter";
        halo(ctx, 0, 0, lado * 0.3, colores[0], 0.35 + 0.06 * Math.sin(t));
        halo(ctx, 0, 0, lado * 0.05, "#ffffff", 0.9);
        for (const o of os) {
            const giro = o.giro + t * 0.05 + ix * 1.5, plano = Math.max(0.08, Math.min(1, o.plano + iy));
            ctx.save();
            ctx.rotate(giro);
            ctx.strokeStyle = conAlfa(o.c, 0.35); ctx.lineWidth = 1;
            ctx.beginPath(); ctx.ellipse(0, 0, o.r, o.r * plano, 0, 0, TAU); ctx.stroke();
            for (let k = 0; k < 26; k++) {
                const a = o.f + t * o.v - Math.sign(o.v) * k * 0.035;
                ctx.fillStyle = conAlfa(o.c, 0.8 * (1 - k / 26) ** 2);
                ctx.beginPath(); ctx.arc(Math.cos(a) * o.r, Math.sin(a) * o.r * plano, o.t * (1 - k / 32), 0, TAU); ctx.fill();
            }
            ctx.restore();
        }
        ctx.restore();
        ctx.globalCompositeOperation = "source-over";
    };
};

const caleidoscopio: Fabrica = (w, h, { colores, cantidad }) => {
    const gajos = 12, R = Math.hypot(w, h) / 2, n = Math.round(10 * cantidad);
    return (ctx, t, _dt, p) => {
        limpiar(ctx, w, h);
        const mx = p.fuerza * (p.x / w - 0.5), my = p.fuerza * (p.y / h - 0.5);
        ctx.save();
        ctx.translate(w / 2, h / 2);
        ctx.rotate(t * 0.04 + mx);
        ctx.globalCompositeOperation = "lighter";
        for (let g = 0; g < gajos; g++) {
            ctx.save();
            ctx.rotate((g * TAU) / gajos);
            if (g % 2) ctx.scale(1, -1);
            ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, R, 0, TAU / gajos); ctx.closePath(); ctx.clip();
            for (let i = 0; i < n; i++) {
                const d = R * (0.06 + 0.94 * ((i / n + t * 0.012 + my * 0.2 + 1) % 1)), a = (0.5 + 0.5 * Math.sin(t * 0.3 + i * 1.9)) * (TAU / gajos);
                const r = d * 0.2 * (1 + 0.4 * Math.sin(t * 0.5 + i)), c = colores[i % colores.length];
                ctx.fillStyle = conAlfa(c, 0.2); ctx.strokeStyle = conAlfa(c, 0.6); ctx.lineWidth = 1;
                ctx.beginPath();
                for (let k = 0; k < 3 + (i % 4); k++) {
                    const b = (k * TAU) / (3 + (i % 4)) + t * 0.2 * (i % 2 ? 1 : -1);
                    ctx.lineTo(Math.cos(a) * d + Math.cos(b) * r, Math.sin(a) * d + Math.sin(b) * r);
                }
                ctx.closePath(); ctx.fill(); ctx.stroke();
            }
            ctx.restore();
        }
        ctx.restore();
        ctx.globalCompositeOperation = "source-over";
    };
};

const luciernagas: Fabrica = (w, h, { colores, cantidad }) => {
    const n = Math.round(70 * cantidad);
    const ls = Array.from({ length: n }, (_, i) => ({ x: al(0, w), y: al(0, h), a: al(0, TAU), v: al(8, 26), f: al(0, TAU), r: al(1.2, 3), c: colores[i % colores.length] }));
    return (ctx, t, dt, p) => {
        limpiar(ctx, w, h);
        halo(ctx, w / 2, h * 1.05, Math.max(w, h) * 0.6, colores[0], 0.16);
        ctx.globalCompositeOperation = "lighter";
        for (const l of ls) {
            l.a += al(-1.6, 1.6) * dt;
            if (p.fuerza > 0) {
                const giro = Math.atan2(p.y - l.y, p.x - l.x) - l.a;
                l.a += Math.atan2(Math.sin(giro), Math.cos(giro)) * dt * 1.6 * p.fuerza;
            }
            l.x = (l.x + Math.cos(l.a) * l.v * dt + w) % w;
            l.y = (l.y + Math.sin(l.a) * l.v * dt + h) % h;
            const luz = 0.25 + 0.75 * Math.max(0, Math.sin(t * 0.9 + l.f)) ** 2;
            halo(ctx, l.x, l.y, l.r * 11, l.c, luz * 0.5);
            ctx.fillStyle = `rgba(255,255,255,${luz * 0.9})`;
            ctx.beginPath(); ctx.arc(l.x, l.y, l.r * 0.6, 0, TAU); ctx.fill();
        }
        ctx.globalCompositeOperation = "source-over";
    };
};

const GLIFOS = "☉☽☿♀♂♃♄♅♆△▽◇○✦✧⟡⌬⊕⊗∞ΔΦΨΩ01";
const glifos: Fabrica = (w, h, { colores, cantidad }) => {
    const paso = Math.max(12, 20 / cantidad), cols = Math.ceil(w / paso);
    const cs = Array.from({ length: cols }, (_, i) => ({ y: al(-h, h), v: al(40, 150), c: colores[i % colores.length], largo: Math.round(al(8, 24)), s: Math.floor(al(0, 999)) }));
    return (ctx, t, dt, p) => {
        limpiar(ctx, w, h);
        ctx.font = `${paso * 0.8}px "Apple Symbols","Segoe UI Symbol","Noto Sans Symbols 2",monospace`;
        ctx.textAlign = "center";
        cs.forEach((c, i) => {
            const x = (i + 0.5) * paso, cerca = p.fuerza * Math.max(0, 1 - Math.abs(x - p.x) / (w * 0.12));
            c.y += c.v * dt * (1 + cerca * 2);
            if (c.y - c.largo * paso > h) { c.y = al(-h * 0.4, 0); c.v = al(40, 150); }
            for (let k = 0; k < c.largo; k++) {
                const y = c.y - k * paso;
                if (y < -paso || y > h + paso) continue;
                ctx.fillStyle = k === 0 ? "#ffffff" : conAlfa(c.c, 0.85 * (1 - k / c.largo));
                ctx.fillText(GLIFOS[(c.s + k * 7 + Math.floor(t * 0.7 + k)) % GLIFOS.length], x, y);
            }
        });
    };
};

const FABRICAS: Record<EscenaId, Fabrica> = { constelacion, aurora, hiperespacio, oceano, orbitas, caleidoscopio, luciernagas, glifos };

export function crearEscena(id: EscenaId, w: number, h: number, o: OpcionesEscena): Pintor {
    return FABRICAS[id](Math.max(1, w), Math.max(1, h), o);
}
