// Prueba de punta a punta contra el A1 con cuentas inventadas: node cliente.cjs <host>. Para el servicio unos 2 min y borra sus accesos:
// usarla solo mientras no haya personas invitadas.
const fs=require("fs"),path=require("path"),tls=require("tls"),os=require("os"),{spawn}=require("child_process"),{pathToFileURL}=require("url");
const V=require("/Applications/StarSeed OS.app/Contents/Resources/servidor/vpn.cjs");
const dir=fs.mkdtempSync(path.join(os.tmpdir(),"vpn-inv-"));const v=V.crearVpn({archivo:path.join(dir,"v.json"),alCambiar(){}});
const esperar=ms=>new Promise(r=>setTimeout(r,ms));
const abre=(h,p)=>Promise.race([v.porVpn(h,p).then(s=>{s&&s.destroy();return s?"ABIERTO":"sin ruta"},()=>"cerrado"),esperar(6000).then(()=>"cerrado (tope)")]);
setInterval(()=>{},1000);
(async()=>{
 const A=await import(pathToFileURL(path.join(__dirname,"../../puerta-datos/test/ayudas.mjs")));const k=A.clavesEc();
 const inst=fs.readFileSync(path.join(__dirname,"instancia.mjs"),"utf8");
 const guion=`set -e\nT=$(mktemp -d); chmod 755 $T\ncat > $T/i.mjs <<'FIN_I'\n${inst}\nFIN_I\nchmod 644 $T/i.mjs\nsudo systemctl stop starseed-salida-vpn\ntrap 'sudo rm -f /var/lib/starseed/salida-vpn/accesos.json /var/lib/starseed/salida-vpn/altas.txt; rm -rf $T; sudo systemctl start starseed-salida-vpn; echo restaurado' EXIT\ncd /; sudo -u starseed timeout 120 node $T/i.mjs '${JSON.stringify(k.jwk)}' || true\n`;
 const s=spawn("ssh",["starseed-a1","bash -s"],{stdio:["pipe","pipe","pipe"]});s.stdin.end(guion);let sal="";s.stdout.on("data",d=>sal+=d);s.stderr.on("data",d=>sal+=d);
 const host=process.argv[2];
 const api=async(sub,ruta,c)=>{const r=await fetch(`https://datos.${host}/vpn/${ruta}`,{method:c?"POST":"GET",headers:{authorization:"Bearer "+A.sesion(k,{sub,email:"prueba@ejemplo.org"})},body:c&&JSON.stringify(c)});return{e:r.status,...(await r.json().catch(()=>({})))}};
 for(let i=0;i<20;i++){await esperar(1000);if((await api(A.CUENTA,"ver")).e===200)break}
 const {codigo}=await api(A.CUENTA,"invitar",{nombre:"Prueba",dias:1});
 const p=await api(A.OTRA,"pedir",{codigo,aparato:"Mac"});console.log("pedir",p.e,p.estado);
 const par=V.parDeClaves();
 console.log("activar antes del si",(await api(A.OTRA,"activar",{id:p.id,publica:par.publica})).e);
 console.log("aprobar",(await api(A.CUENTA,"aprobar",{id:p.id})).e);
 const c=await api(A.OTRA,"activar",{id:p.id,publica:par.publica});console.log("activar",c.e,c.ip);
 const t0=Date.now();
 const e=await v.orden({orden:"importar",nombre:"P",texto:`[Interface]\nPrivateKey = ${par.privada}\nAddress = ${c.ip}/32\nDNS = 1.1.1.1\nMTU = 1420\n[Peer]\nPublicKey = ${c.servidor}\nPresharedKey = ${c.compartida}\nEndpoint = ${c.punto}\nAllowedIPs = 0.0.0.0/0\nPersistentKeepalive = 25\n`});
 await v.orden({orden:"encender"});let r;for(let i=0;i<4;i++){r=(await v.orden({orden:"probar",id:e.nuevos[0]})).prueba;if(r.ok)break;await esperar(1500)}
 console.log("prueba",r.ok,r.latenciaMs,"ms · otra IP:",r.distinta,"· listo en",Date.now()-t0,"ms");
 for(const n of [0,1]){try{const x=await new Promise((ok,no)=>{v.porVpn("speed.cloudflare.com",443).then(q=>{const t=tls.connect({socket:q,servername:"speed.cloudflare.com"},()=>t.write("GET /__down?bytes=10000000 HTTP/1.1\r\nHost: speed.cloudflare.com\r\nConnection: close\r\n\r\n"));let b=0;const z=Date.now();t.on("data",d=>b+=d.length);t.on("end",()=>ok(b*8/(Date.now()-z)/1000));t.on("error",no);setTimeout(()=>no(Error("tope")),15000)},no)});console.log("bajada",x.toFixed(1),"Mb/s");break}catch(x){console.log("bajada",x.message)}}
 for(const [h,q] of [["169.254.169.254",80],["10.0.0.246",22],["10.84.0.1",22],["example.com",443]])console.log(h,q,await abre(h,q));
 console.log("quitar",(await api(A.CUENTA,"quitar",{id:p.id})).e);await esperar(3000);
 console.log("tras quitar: example.com",await abre("example.com",443));
 console.log("ver tras quitar",(await api(A.OTRA,"ver")).accesos.length);
 v.parar();fs.rmSync(dir,{recursive:true,force:true});
 await Promise.race([new Promise(r=>s.on("close",r)),esperar(140000)]);console.log(sal.trim().slice(0,300));process.exit(0);
})().catch(e=>{console.log("ERR",e.message);process.exit(1)});
