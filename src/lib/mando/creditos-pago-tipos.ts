// (2026-10-06) Tipos y funciones PURAS de los créditos de pago, sin nada de Node: las usa
// `medidores.ts`, que acaba en el bundle del navegador (centro-mando.tsx). Con `node:fs`
// aquí, `next build` fallaba («UnhandledSchemeError: node:fs») y Genesis no se podía
// reconstruir. La lectura del disco vive en `creditos-pago.ts` (solo servidor).
export interface VentanaCredito { id:string; etiqueta:string; usado_pct:number; reinicia:string|null }
export interface Saldo { valor:number; unidad:string }
export interface MedidorCredito {
  id:string; proveedor:string; nombre:string; tipo:string; plan?:string|null;
  ventanas:VentanaCredito[]; saldo:Saldo|null; extras?:Record<string,unknown>;
  fuente?:string; leido?:string; ok?:boolean; obsoleto?:boolean; error?:string|null; enlace?:string;
}
export interface DocCreditos { version:number; t:string; medidores:Record<string,MedidorCredito>; historial?:unknown }


type Tono='peligro'|'aviso'|'ok'
const tonoDePorcentaje=(p:number):Tono=>p>=90?'peligro':p>=70?'aviso':'ok'
const fmt=(d:Date,o:Intl.DateTimeFormatOptions)=>new Intl.DateTimeFormat('es',o).format(d)

export function tocaRecoger(ultimo:number|null,enMarcha:boolean,ahora:number):boolean{
  return !enMarcha&&(ultimo===null||ahora-ultimo>=60_000)
}

export interface VentanaEstado{ id:string; etiqueta:string; usado_pct:number; reinicia:string|null; tono:Tono; queda:number; reiniciada:boolean; minutosParaReinicio:number|null }
export interface MedidorEstado{ id:string; nombre:string; proveedor:string; plan?:string|null; tono:Tono; haceMin:number|null; obsoleto:boolean; resumen:string; textoExtras:string[]; ventanas:VentanaEstado[]; saldo:Saldo|null; ok?:boolean }

export function estadoCreditos(doc:DocCreditos|null,ahora:number):MedidorEstado[]{
  if(!doc||!doc.medidores) return []
  const lista=Object.values(doc.medidores)
  const orden=[...lista].sort((a,b)=>{
    const prio=(id:string)=>id==='claude'?0:id==='codex'?1:2
    const pa=prio(a.id),pb=prio(b.id)
    return pa!==pb?pa-pb:a.nombre.localeCompare(b.nombre)
  })
  return orden.map(m=>estadoMedidor(m,ahora))
}

function estadoMedidor(m:MedidorCredito,ahora:number):MedidorEstado{
  const leidoMs=m.leido?Date.parse(m.leido):NaN
  const haceMin=Number.isFinite(leidoMs)?Math.floor((ahora-leidoMs)/60000):null
  const obsoleto=Boolean(m.obsoleto)||(haceMin!==null&&haceMin>45)
  const lista=Array.isArray(m.ventanas)?m.ventanas:[]
  const ventanas=lista.map(v=>{
    const reiniciaMs=v.reinicia?Date.parse(v.reinicia):NaN
    const reiniciada=Number.isFinite(reiniciaMs)&&reiniciaMs<=ahora
    const usado=reiniciada?0:v.usado_pct
    return { id:v.id,etiqueta:v.etiqueta,usado_pct:usado,reinicia:v.reinicia??null,tono:tonoDePorcentaje(usado),queda:Math.max(0,100-usado),reiniciada,minutosParaReinicio:Number.isFinite(reiniciaMs)?Math.max(0,Math.floor((reiniciaMs-ahora)/60000)):null }
  })
  let tono=ventanas.reduce<Tono>((a,v)=>v.tono==='peligro'?'peligro':v.tono==='aviso'&&a!=='peligro'?'aviso':a,'ok')
  if(obsoleto&&tono==='ok') tono='aviso'
  if(m.ok===false&&ventanas.length===0&&!m.saldo) tono='aviso'
  const nombre=typeof m.nombre==='string'&&m.nombre?m.nombre:m.id
  return { id:m.id,nombre,proveedor:m.proveedor,plan:m.plan??null,tono,haceMin,obsoleto,resumen:resumenCredito(m,ahora),textoExtras:textoExtras(m),ventanas,saldo:m.saldo??null,ok:m.ok }
}

export function resumenCredito(m:MedidorCredito,ahora?:number):string{
  const lista=Array.isArray(m.ventanas)?m.ventanas:[]
  if(lista.length){
    const ajustada=(v:VentanaCredito)=>ahora!==undefined&&v.reinicia&&Number.isFinite(Date.parse(v.reinicia))&&Date.parse(v.reinicia)<=ahora?0:v.usado_pct
    const v=[...lista].sort((a,b)=>ajustada(b)-ajustada(a))[0]
    const pct=ajustada(v)
    const reiniciaMs=v.reinicia?Date.parse(v.reinicia):NaN
    if(Number.isFinite(reiniciaMs)&&!(ahora!==undefined&&reiniciaMs<=ahora)){
      const f=new Date(reiniciaMs)
      const dia=fmt(f,{weekday:'short'}); const hora=fmt(f,{hour:'numeric',minute:'2-digit',hour12:false})
      return `${pct} % ${v.id} · reinicia ${dia} ${hora}`
    }
    return `${pct} % ${v.id}`
  }
  if(m.saldo){ const val=new Intl.NumberFormat('es',{minimumFractionDigits:2,maximumFractionDigits:2}).format(m.saldo.valor); return `saldo ${val} ${m.saldo.unidad}` }
  return 'sin lectura'
}

export function textoExtras(m:MedidorCredito):string[]{
  const e=m.extras??{}, out=[]
  const r=typeof e.reinicios_gratis==='number'?e.reinicios_gratis as number:0
  const v=typeof e.reinicio_gratis_vence==='string'?e.reinicio_gratis_vence as string:''
  if(r>0&&v){ const f=new Date(v); const dia=fmt(f,{day:'numeric',month:'short'}).replace(/\.$/,''); out.push(`${r} reinicio${r>1?'s':''} gratis hasta el ${dia}`) }
  if(typeof e.bloqueado==='string') out.push(`bloqueado: ${e.bloqueado}`)
  if(e.uso_normal===false) out.push('uso normal cortado')
  // (OC1010) Oracle: el freno por gasto > 0 y el riesgo de reclamación del A1 ocioso.
  if(e.freno===true) out.push('freno: el gasto pasó de 0')
  if(e.riesgo_reclamacion===true){ const d=typeof e.reclamable_desde==='string'?new Date(e.reclamable_desde as string):null; out.push(d&&!Number.isNaN(d.getTime())?`riesgo de reclamación desde el ${fmt(d,{day:'numeric',month:'short',timeZone:'UTC'}).replace(/\.$/,'')}`:'riesgo de reclamación') }
  if(typeof m.error==='string'&&m.error){ const corto=m.error.length>80?m.error.slice(0,77)+'…':m.error; out.push(`error: ${corto}`) }
  // Cloudroom: línea solo si hay datos de extras.resumen
  if(m.id==='cloudroom' && e.resumen){
    const res=e.resumen as CloudroomResumen;
    const partes: string[] = [`${res.usados}/${res.quedan}`];
    if(res.entregados>0) partes.push(`${res.entregados} entregado${res.entregados>1?'s':''}`);
    if(res.olvidados>0) partes.push(`${res.olvidados} olvidado${res.olvidados>1?'s':''}`);
    if(res.sin_registro>0) partes.push(`${res.sin_registro} sin registro local`);
    out.push(partes.join(' · '));
  }
  return out
}

// Tipos para Cloudroom (CRD1209C)
export interface CloudroomHilo {
  hilo: string;
  tarea: string;
  creado: string;
  harness: string;
  modelo: string;
  estado: string;
  final: string | null;
  de_metagenesis: boolean;
  entrego: boolean;
  gasto: number;
  sin_registro: boolean;
}

export interface CloudroomResumen {
  usados: number;
  quedan: number;
  entregados: number;
  olvidados: number;
  sin_registro: number;
  por_harness: Record<string, number>;
  por_modelo: Record<string, number>;
}

export interface CloudroomExtras {
  cuenta: boolean;
  agentes: Array<{ harness: string; modelo: string }>;
  agentes_nube_ciclo: number;
  hilos_total: number;
  libro_hilos: CloudroomHilo[];
  resumen: CloudroomResumen;
}

// Lector puro de extras de Cloudroom
export function leerCloudroomExtras(extras: unknown): CloudroomExtras | null {
  if (!extras || typeof extras !== 'object') return null;
  const e = extras as Record<string, unknown>;
  
  const resumenRaw = e.resumen;
  if (!resumenRaw || typeof resumenRaw !== 'object') return null;
  const r = resumenRaw as Record<string, unknown>;
  
  const usados = typeof r.usados === 'number' && r.usados >= 0 ? r.usados : 0;
  const quedan = typeof r.quedan === 'number' && r.quedan >= 0 ? r.quedan : 100;
  const entregados = typeof r.entregados === 'number' && r.entregados >= 0 ? r.entregados : 0;
  const olvidados = typeof r.olvidados === 'number' && r.olvidados >= 0 ? r.olvidados : 0;
  const sinRegistro = typeof r.sin_registro === 'number' && r.sin_registro >= 0 ? r.sin_registro : 0;
  
  const libroHilos = Array.isArray(e.libro_hilos) 
    ? (e.libro_hilos as unknown[]).filter((h): h is CloudroomHilo => {
        if (!h || typeof h !== 'object') return false;
        const hh = h as Record<string, unknown>;
        return typeof hh.hilo === 'string' && typeof hh.tarea === 'string';
      }).slice(0, 50)
    : [];
  
  const agentesList = Array.isArray(e.agentes) 
    ? (e.agentes as unknown[]).filter((a): a is { harness: string; modelo: string } => 
          a !== null && typeof a === 'object' && (a as Record<string, unknown>).harness != null
        )
    : [];
  
  const porHarness = typeof r.por_harness === 'object' && r.por_harness !== null
    ? Object.entries(r.por_harness as Record<string, unknown>).reduce((acc, [k, v]) => {
        acc[k] = typeof v === 'number' ? v : 0;
        return acc;
      }, {} as Record<string, number>)
    : {};
  
  const porModelo = typeof r.por_modelo === 'object' && r.por_modelo !== null
    ? Object.entries(r.por_modelo as Record<string, unknown>).reduce((acc, [k, v]) => {
        acc[k] = typeof v === 'number' ? v : 0;
        return acc;
      }, {} as Record<string, number>)
    : {};
  
  const cloudroomExtras: CloudroomExtras = {
    cuenta: Boolean(e.cuenta),
    agentes: agentesList,
    agentes_nube_ciclo: typeof e.agentes_nube_ciclo === 'number' ? e.agentes_nube_ciclo as number : 0,
    hilos_total: typeof e.hilos_total === 'number' ? e.hilos_total as number : 0,
    libro_hilos: libroHilos,
    resumen: {
      usados,
      quedan,
      entregados,
      olvidados,
      sin_registro: sinRegistro,
      por_harness: porHarness,
      por_modelo: porModelo,
    },
  };
  return cloudroomExtras;
}

// Construye la ficha de Cloudroom para el medidor (CRD1209C)
export function tipoFichaCloudroom(extras: CloudroomExtras | null, ahora: number): DatoDeFicha[] {
  const ficha: DatoDeFicha[] = [];
  
  if (!extras) {
    return ficha;
  }
  
  // Cupo: usados/quedan
  ficha.push({
    etiqueta: "Cupo",
    valor: `${extras.resumen.usados}/${extras.resumen.quedan}`,
  });
  
  // Resumen: entregados/olvidados/sin registro
  const resumenParts: string[] = [];
  if (extras.resumen.entregados > 0) resumenParts.push(`${extras.resumen.entregados} entregado${extras.resumen.entregados > 1 ? 's' : ''}`);
  if (extras.resumen.olvidados > 0) resumenParts.push(`${extras.resumen.olvidados} olvidado${extras.resumen.olvidados > 1 ? 's' : ''}`);
  if (extras.resumen.sin_registro > 0) resumenParts.push(`${extras.resumen.sin_registro} sin registro local`);
  ficha.push({
    etiqueta: "Resumen",
    valor: resumenParts.join(' · '),
  });
  
  // En qué se usó: hasta 8 hilos más nuevos
  const hilos = extras.libro_hilos.slice(0, 8).map(h => {
    const estadoTexto = h.estado;
    const entrego = h.entrego ? ' entregó' : '';
    return {
      etiqueta: h.tarea || 'sin tarea',
      valor: `${h.harness}/${h.modelo}${entrego} · ${estadoTexto}`,
    };
  });
  ficha.push(...hilos);
  
  // Los demás hilos resumidos
  const restantes = extras.libro_hilos.length - 8;
  if (restantes > 0) {
    ficha.push({
      etiqueta: '·',
      valor: `y ${restantes} más`,
    });
  }
  
  return ficha;
}
