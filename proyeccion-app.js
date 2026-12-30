// Proyección de ventas y cierre del mes. Ventas: API de Chess (chess_ventas_dia). Pagos: flujo de caja (FLUJO_PENDIENTES).
// Para qué sirve: saber cómo cierra el mes. 1) cuánto vamos a vender, 2) qué impuestos hay que pagar, 3) si alcanza la plata para lo que vence.
// Lo que carga Victoria (plata disponible y correcciones) se guarda en cob_config, clave PROY_<AAAA-MM>.
(function(){
let ver='v'; // tema abierto: v ventas, i impuestos, c caja, p préstamos, a activo y pasivo
const IVA=0.21,IIBB=0.05,RET=0.03; // RET: percepción de IVA que nos hacen al comprar, 3% del neto (el total de la factura es neto + 21% + 3%)
const FER=new Set(["2026-11-23","2026-12-08","2026-12-25","2027-01-01","2027-02-08","2027-02-09","2027-03-24","2027-03-25","2027-03-26","2027-04-02","2027-05-01","2027-05-25","2027-06-20","2027-07-09","2027-12-08","2027-12-25"]);
const nf=new Intl.NumberFormat('es-AR',{maximumFractionDigits:0});
const M=n=>(n<0?'−':'')+'$ '+nf.format(Math.abs(Math.round(n)));
const MM=n=>(n<0?'−':'')+'$ '+(Math.abs(n)/1e6).toLocaleString('es-AR',{minimumFractionDigits:1,maximumFractionDigits:1})+' M';
const pad=n=>String(n).padStart(2,'0');
const iso=d=>d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());
const esc=s=>String(s==null?'':s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const sum=a=>a.reduce((s,x)=>s+x,0);
const MESES=['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];
// Lo único que la app no puede leer sola: la plata que hay hoy. El resto son correcciones opcionales.
const PLATA=[['banco','Banco <small>si está en rojo, con − adelante</small>'],['efectivo','Efectivo'],['cheques','Cheques / e-cheq'],['fci','FCI'],['adelanto','Adelanto Nestlé']];
const CORR=[['compras','Compras del mes con IVA'],['saldoIva','IVA · saldo técnico a favor anterior'],['libreDisp','IVA · libre disponibilidad anterior'],['retPerc','IVA · retenciones y percepciones sufridas'],['iibbFavor','IIBB Córdoba · saldo a favor']];
function num(s){s=String(s||'').trim();if(!s)return null;s=s.replace(/\$|\s/g,'').replace(/−/g,'-');if(/,\d{1,2}$/.test(s))s=s.replace(/\./g,'').replace(',','.');else s=s.replace(/[.,](?=\d{3}(\D|$))/g,'');const n=Number(s);return isFinite(n)?n:null}
const row=(k,v,cls)=>`<div class="pj-row ${cls||''}"><span>${k}</span><b>${v}</b></div>`;

const habiles=(yy,mm)=>{const l=[];for(let d=new Date(yy,mm,1);d.getMonth()===mm;d.setDate(d.getDate()+1)){const w=d.getDay();if(w>=1&&w<=5&&!FER.has(iso(d)))l.push(iso(d))}return l};
window.habilesDe=habiles; // también la usan "Tu día" y el cierre de mes
// op.oculto: calcula y guarda la estimación del mes sin mostrar nada (lo pide el Inicio para que esté siempre al día)
window.verProyeccion=async function(c,op){
  const oculto=!!(op&&op.oculto);
  const R=document.createElement('div');R.className='pj';R.innerHTML='<p class="pj-n">Cargando ventas de Chess…</p>';c.replaceChildren(R);
  if(!oculto)document.getElementById('app')?.classList.add('ancho');
  const hoy=new Date();hoy.setHours(0,0,0,0);
  const y=hoy.getFullYear(),m=hoy.getMonth(),mes=y+'-'+pad(m+1),hoyI=iso(hoy);
  const fa=new Date(y,m-1,1),mesA=fa.getFullYear()+'-'+pad(fa.getMonth()+1),fs=new Date(y,m+1,1),mesS=fs.getFullYear()+'-'+pad(fs.getMonth()+1);
  const May=t=>t[0].toUpperCase()+t.slice(1),nom=MESES[m],nomA=MESES[fa.getMonth()],nomS=MESES[fs.getMonth()];
  const cfg=k=>sb.from('cob_config').select('valor').eq('clave',k).maybeSingle().then(r=>{try{return JSON.parse(r.data.valor)}catch(_){return null}});
  const [rv,calib,flujo,inp0,prev,hist,cierreA]=await Promise.all([
    sb.from('chess_ventas_dia').select('fecha,empresa,neto,final,costo').gte('fecha',mesA+'-01').lte('fecha',finMes(mes)),
    cfg('PROY_CALIB'),cfg('FLUJO_PENDIENTES'),cfg('PROY_'+mes),cfg('PROY_'+mesA),cfg('PROY_HIST'),
    typeof cierreAnterior==='function'?Promise.race([cierreAnterior().catch(()=>null),new Promise(ok=>setTimeout(ok,9000,null))]):null]);
  if(!R.isConnected)return;
  nombrarPagos(flujo);
  const inp=inp0||{};
  // cierres de impuestos que llegan con el flujo de caja: completan o corrigen los guardados
  if(hist&&flujo&&flujo.historial){const nm=x=>{const [a,b]=String(x.p).toLowerCase().split(' ');return +b*12+MESES.indexOf(a)};
    for(const l in flujo.historial){const t={};[...(hist[l]||[]),...flujo.historial[l]].forEach(x=>t[nm(x)]=x);hist[l]=Object.keys(t).sort((a,b)=>a-b).map(k=>t[k])}}
  let deuda=0;const leerDeuda=async()=>{try{deuda=sum((await filasDeuda()).map(r=>+r.s||0))}catch(_){}};await leerDeuda();
  if(!R.isConnected)return;
  // ventas por día de los dos meses: blanco neto sin IVA, demo con IVA
  const A={},B={},C={};
  (rv.data||[]).forEach(x=>{if(x.empresa===1)A[x.fecha]=+x.neto||0;else if(x.empresa===2)B[x.fecha]=+x.final||0;C[x.fecha]=(C[x.fecha]||0)+(+x.costo||0)});
  if(rv.error||!Object.keys(C).some(f=>f.startsWith(mes))){R.innerHTML='<p class="pj-n">Todavía no hay ventas de este mes. Se cargan solas desde Chess, de lunes a sábado.</p>';return}
  const dias=habiles(y,m),diasA=habiles(fa.getFullYear(),fa.getMonth()),cerr=dias.filter(d=>d<hoyI),rest=dias.length-cerr.length;
  const tot=(o,pre,hasta)=>sum(Object.keys(o).filter(f=>f.startsWith(pre)&&(!hasta||f<hasta)).map(f=>o[f])); // suma todos los días, también sábados facturados
  const nA=tot(A,mesA),nB=tot(B,mesA),nT=nA+nB,hayA=nT>0;
  const q=Math.min(3,Math.floor(cerr.length/dias.length*4)),fAj=calib&&calib.fA?calib.fA[q]:1;
  const dado=k=>inp[k]!=null&&inp[k]!=='',est=(prev&&prev.est)||{};
  const hA=l=>((hist&&hist[l])||[]).find(x=>String(x.p).toLowerCase()===nomA+' '+fa.getFullYear());
  // la plata: si este mes todavía no se cargó, vale la última conocida
  let base=PLATA.some(([k])=>dado(k))?inp:(prev||{});
  if(flujo&&flujo.plata&&String(flujo.plata.fecha)>(base.tsPlata||''))base={...base,...flujo.plata,tsPlata:flujo.plata.fecha}; // lo último cargado gana
  let plataDe=base.tsPlata||'';
  let stk; // stock a precio de compra: undefined = calculando, null = sin dato
  let modo='aj',abiertos=new Set();
  function calc(){
    const acA=tot(A,mes,hoyI),acB=tot(B,mes,hoyI),hA0=A[hoyI]||0,hB0=B[hoyI]||0,vA=acA+hA0,vB=acB+hB0,n=cerr.length;
    const pA0=n?acA+acA/n*rest:vA,pB=Math.max(n?acB+acB/n*rest:vB,vB),aj=modo==='aj'&&!!calib&&rest>0,pA=Math.max(aj?pA0*fAj:pA0,vA),pT=pA+pB,vT=vA+vB;
    const kD=aj?calib.kDeb:1,kC=aj?calib.kCred:1,rate=aj?calib.rate:0.03;
    const cFlujo=flujo&&flujo.compras?sum(flujo.compras.filter(x=>String(x.fecha).startsWith(mes)).map(x=>+x.monto||0)):0,compras=dado('compras')?+inp.compras:cFlujo;
    // saldos a favor que vienen del mes anterior: lo cargado, si no la DDJJ guardada, si no lo que estimó la app al cerrar ese mes
    const hi=hA('iva'),si=+inp.saldoIva||0,ld=dado('libreDisp')?+inp.libreDisp:dado('saldoIva')?0:hi?Math.max(-hi.res+(+hi.tec||0),0):Math.max(-(est.iva||0),0),rpAuto=!dado("retPerc");
    const comA=est.compras||(hi?hi.cred/IVA*1.21/((calib&&calib.kCred)||1):0),comP=!dado('compras')&&rest>5?Math.max(compras,Math.min(comA,compras+comA*rest/dias.length)):compras; // a mitad de mes faltan compras: se suman al ritmo del mes anterior
    const rpDe=x=>rpAuto?x/1.24*RET:+inp.retPerc;
    const fIva=(v,co)=>{const deb=v*IVA*kD,cred=co/1.21*IVA*kC,rp=rpDe(co),st=deb-cred-si;return {deb,cred,st,rp,mes:deb-cred,iva:st-ld-rp}};
    const iH=fIva(vA,compras),iP=fIva(pA,comP),ci=bi=>bi*0.007*1.05*1.5+39507,imp=(flujo&&flujo.impuestos)||[];
    const percPag=sum(imp.filter(x=>/Percepc/i.test(x.concepto)&&x.estado==='pagado'&&+x.fecha.slice(8)>=15&&x.fecha.startsWith(mes)).map(x=>x.monto)),perc=pA*rate,percFalta=Math.max(perc-percPag,0);
    const iibb=dado('iibbFavor')?+inp.iibbFavor:hA('iibb')?+hA('iibb').fav:est.iibb!=null?-est.iibb:null;
    const fIb=v=>v*IIBB-Math.max(iibb||0,0),ibH=fIb(vA),ibP=fIb(pA); // positivo = a pagar
    const cos=tot(C,mes),margen=vT?(vT-cos)/vT:0,cosA=tot(C,mesA),margenA=nT?(nT-cosA)/nT:0;
    const dispo=sum(PLATA.map(([k])=>+base[k]||0));
    // lo que vence: flujo de caja + impuestos estimados de este mes (se pagan el que viene) + gastos fijos que se repiten y el flujo todavía no tiene
    const dS=d=>mesS+'-'+pad(d),esImp=x=>/IIBB|COMERCIO|Percepc/i.test(x.concepto),pend=((flujo&&flujo.pendientes)||[]).filter(x=>x.monto&&x.fecha);
    const nombre=x=>String(x.concepto).replace(/\s*\(?\d+\/\d+\)?$/,'').replace(/^Pago /,''),linea=[];
    pend.filter(x=>!(esImp(x)&&x.fecha.startsWith(mesS))).forEach(x=>linea.push({f:x.fecha,t:nombre(x)==='NOTA DE CRÉDITO'?'Nota de crédito':nombre(x),v:+x.monto}));
    const impS=[{f:dS(9),t:'Percepciones de IVA (2da quincena)',v:percFalta,e:1},{f:dS(16),t:'Ingresos Brutos de '+nom,v:Math.max(ibP,0),e:1},{f:dS(18),t:'IVA de '+nom,v:Math.max(iP.iva,0),e:1},{f:dS(22),t:'Comercio e Industria de '+nom,v:ci(pA),e:1}].filter(x=>x.v>0);
    linea.push(...impS);
    const fijos=((flujo&&flujo.fijos)||[]).filter(x=>flujo.mes===mes&&!pend.some(p=>p.fecha.startsWith(mesS)&&nombre(p)===nombre(x))).map(x=>({f:dS(Math.min(x.dia,28)),t:nombre(x),v:+x.monto,e:1}));
    linea.push(...fijos);linea.sort((a,b)=>a.f<b.f?-1:a.f>b.f?1:b.v-a.v);
    // ritmo de cobranza: deuda con la que cerró el mes anterior + lo vendido (con IVA) − la deuda de hoy
    const cob=cierreA&&cierreA.total&&deuda&&n?Math.max((cierreA.total+vA*1.21+vB-deuda)/n,0):0;
    const pendMes=sum(pend.filter(x=>x.fecha<=finMes(mes)).map(x=>+x.monto)),impT=sum(impS.map(x=>x.v)),despues=sum(pend.filter(x=>x.fecha.startsWith(mesS)&&!esImp(x)).map(x=>+x.monto));
    return {acA,acB,hA0,hB0,vA,vB,vT,pA0,pA,pB,pT,aj,kD,kC,rate,compras,desdeFlujo:!dado('compras'),si,ld,comP,comA,rpAuto,iH,iP,ci,perc,percPag,percFalta,iibb,ibH,ibP,margen,margenA,dispo,linea,cob,pendMes,impT,despues,cierre:dispo+deuda-pendMes-impT};
  }
  // Préstamos según el cronograma del Excel: lo que se debe de capital al cierre de cada mes
  const PR=((flujo&&flujo.prestamos)||[]).filter(p=>p.cuotas&&p.cuotas.length);
  const saldoAl=(p,mm)=>{const l=p.cuotas.filter(q=>q.f.slice(0,7)<=mm);return l.length?+l[l.length-1].saldo:+p.capital},deMes=(p,mm)=>p.cuotas.find(q=>q.f.startsWith(mm));
  function prest(){
    const l=PR.map(p=>{const q=deMes(p,mes),fin=saldoAl(p,mes);return {p,q,nq:q?p.cuotas.indexOf(q)+1:0,fin,ant:saldoAl(p,mesA),sig:p.cuotas.find(x=>x.f.slice(0,7)>mes),quedan:p.cuotas.filter(x=>x.f.slice(0,7)>mes).length,ult:p.cuotas[p.cuotas.length-1].f,venc:p.cuotas.filter(x=>!x.pag&&x.f<hoyI)}}).filter(x=>x.fin>0||x.q);
    const de=mm=>sum(PR.map(p=>(deMes(p,mm)||{tot:0}).tot));
    return {l,fin:sum(l.map(x=>x.fin)),ant:sum(l.map(x=>x.ant)),cuota:de(mes),cuotaA:de(mesA),cuotaS:de(mesS),int:sum(l.map(x=>x.q?x.q.int:0)),venc:l.flatMap(x=>x.venc)};
  }
  // Activo y pasivo: lo que hay y lo que se debe al cierre del mes, con el mismo criterio que usaba Victoria en su tablero
  function balance(k,pr){
    const pend=((flujo&&flujo.pendientes)||[]).filter(x=>x.monto&&x.fecha),prov={'Nestlé':0,Purina:0,Hileret:0};let luego=0;
    pend.forEach(x=>{const de=t=>/purina/i.test(t)?'Purina':/hileret/i.test(t)?'Hileret':/nestl/i.test(t)?'Nestlé':null,n=de(x.concepto+' '+(((x.detalle||[])[0]||{}).proveedor||''))||(/CR[EÉ]DITO/i.test(x.concepto)?de(x.nota||''):null);if(!n)return;if(x.fecha<=finMes(mes))prov[n]+=+x.monto;else luego+=+x.monto});
    const act=[['Plata disponible <small>banco, efectivo y cheques</small>',k.dispo],['Cuentas corrientes <small>lo que nos deben</small>',deuda],['Mercadería en stock <small>'+(stk?'a precio de compra'+(stk.sin?', '+stk.sin+' de '+stk.con+' sin precio':''):'')+'</small>',stk?stk.valor:null]];
    if(k.ld+k.si>0)act.push(['IVA a favor <small>de '+nomA+'</small>',k.ld+k.si]);if(k.iibb>0)act.push(['Ingresos Brutos a favor <small>de '+nomA+'</small>',k.iibb]);
    const pas=Object.keys(prov).map(n=>[n+' <small>vence en '+nom+' o antes</small>',prov[n]]).filter(x=>Math.abs(x[1])>1);
    if(PR.length)pas.push(['Préstamos <small>capital que falta devolver</small>',pr.fin]);
    const tA=sum(act.map(x=>x[1]||0)),tP=sum(pas.map(x=>x[1]));return {act,pas,tA,tP,net:tA-tP,luego,todo:tA-tP-luego-(k.ld+k.si)-Math.max(k.iibb||0,0)-k.impT+Math.max(-k.iP.iva,0)+Math.max(-k.ibP,0)};
  }
  // qué cierre proyectaba la app con n días hábiles cerrados
  const proy=n=>{const h=dias[n]||'9999',a=tot(A,mes,h),b=tot(B,mes,h),f=modo==='aj'&&calib&&calib.fA?calib.fA[Math.min(3,Math.floor(n/dias.length*4))]:1;return (a+a/n*(dias.length-n))*(n<dias.length?f:1)+b+b/n*(dias.length-n)};
  let t=null;
  function guardar(){clearTimeout(t);const s=R.querySelector('#pjSave');if(s)s.textContent='Guardando…';t=setTimeout(async()=>{const r=await sb.from('cob_config').upsert({clave:'PROY_'+mes,valor:JSON.stringify(inp)});const s2=R.querySelector('#pjSave');if(s2)s2.textContent=r.error?'No se pudo guardar':'Guardado'},800)}
  // Venta acumulada por día hábil: este mes, proyección y mes anterior
  function graf(k){
    const W=640,H=250,L=52,T=16,Bm=34,Rr=14,pw=W-L-Rr,ph=H-T-Bm,n=Math.max(dias.length,diasA.length);
    const ac=(l,pre,fin)=>l.map((d,i)=>tot(A,pre,l[i+1]||fin)+tot(B,pre,l[i+1]||fin)),real=ac(cerr,mes,hoyI),ant=hayA?ac(diasA,mesA,'9999'):[];
    if(real.length&&hoyI<=dias[dias.length-1]&&k.hA0+k.hB0>0)real.push(k.vT);
    const mx=Math.max(k.pT,nT,1)*1.06,X=i=>L+pw*(i/Math.max(n-1,1)),Y=v=>T+ph*(1-v/mx),ln=(l,i0)=>l.map((v,i)=>X(i0+i).toFixed(1)+','+Y(v).toFixed(1)).join(' ');
    const e10=10**Math.floor(Math.log10(mx/4)),paso=[1,2,2.5,5,10].map(x=>x*e10).find(x=>mx/x<=4.5);let s='';
    for(let v=0;v<=mx;v+=paso)s+=`<line x1="${L}" x2="${W-Rr}" y1="${Y(v)}" y2="${Y(v)}" stroke="#e2e6ee"/><text x="${L-6}" y="${Y(v)+4}" text-anchor="end">${(v/1e6).toLocaleString('es-AR')}</text>`;
    for(let i=4;i<n;i+=5)s+=`<text x="${X(i)}" y="${H-18}" text-anchor="middle">${i+1}</text>`;
    s+=`<text x="${(L+W-Rr)/2}" y="${H-3}" text-anchor="middle">días hábiles · millones de pesos</text>`;
    if(ant.length)s+=`<polyline fill="none" stroke="#8a94a8" stroke-width="2" points="${ln(ant,0)}"/>`;
    if(real.length){const u=real.length-1;if(rest)s+=`<polyline fill="none" stroke="#2563eb" stroke-width="2" stroke-dasharray="5 4" points="${ln([real[u]],u)} ${X(dias.length-1)},${Y(k.pT)}"/>`;
      s+=`<polyline fill="none" stroke="#2563eb" stroke-width="2.5" points="${ln(real,0)}"/><circle cx="${X(u)}" cy="${Y(real[u])}" r="5" fill="#2563eb" stroke="#fff" stroke-width="2"><title>Vamos ${M(k.vT)}</title></circle>`}
    return `<svg viewBox="0 0 ${W} ${H}" class="pj-svg" role="img" aria-label="Venta acumulada por día hábil">${s}</svg><div class="pj-ley"><span><i style="background:#2563eb"></i>${May(nom)}</span><span><i class="pun"></i>Proyección</span>${ant.length?`<span><i style="background:#8a94a8"></i>${May(nomA)}</span>`:''}</div>`;
  }
  const chip=(p,inv)=>!isFinite(p)?'':`<em class="kc-chip ${Math.abs(p)<.5?'':(p>0)!==!!inv?'sube':'baja'}">${Math.abs(p)<.5?'= igual':(p>0?'▲ ':'▼ ')+Math.abs(p).toLocaleString('es-AR',{maximumFractionDigits:1})+'%'}</em>`,vs=(a,b)=>b?(a/b-1)*100:NaN;
  const saldo=v=>`<b class="${v>0?'mal':'bien'}">${v>0?'a pagar ':'a favor '}${M(Math.abs(v))}</b>`,fc=f=>f.split('-').reverse().slice(0,2).join('/');
  const sd=v=>`<b class="${v>0?'mal':'bien'}">${v>0?'':'a favor '}${MM(Math.abs(v))}</b>`;
  const dif=v=>Math.abs(v)<1?'<small>igual</small>':`<span class="${v>0?'mal':'bien'}">${M(Math.abs(v))} ${v>0?'más':'menos'}</span>`; // en impuestos, más es peor
  const tabla=(cab,filas)=>`<div class="pj-tw"><table><thead><tr>${cab.map(x=>`<th>${x}</th>`).join('')}</tr></thead><tbody>${filas.map(f=>`<tr class="${f.c||''}">${(f.f||f).map(x=>`<td>${x}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  const det=(id,t,h)=>`<details class="pj-det" data-id="${id}" ${abiertos.has(id)?'open':''}><summary>${t}</summary>${h}</details>`;
  // Semana por semana: lo que vence, y si alcanza con la plata de hoy más lo que se viene cobrando por día
  function semanas(k){
    const fin=new Date(fs.getFullYear(),fs.getMonth()+1,0),lun=new Date(hoy);lun.setDate(lun.getDate()-((lun.getDay()+6)%7));
    const S=[{t:'Vencido sin marcar pagado',a:'0000',b:hoyI,n:0,venc:1}];
    for(let d=new Date(lun),i=0;d<=fin;d.setDate(d.getDate()+7),i++){const a=new Date(Math.max(d,hoy)),z=new Date(d);z.setDate(z.getDate()+6);const u=z>fin?fin:z;let h=0;for(let x=new Date(a);x<=u;x.setDate(x.getDate()+1)){const w=x.getDay();if(w>=1&&w<=5&&!FER.has(iso(x)))h++}
      const e=new Date(u);e.setDate(e.getDate()+1);S.push({t:i===0?'Esta semana (hasta el '+fc(iso(u))+')':'Del '+fc(iso(a))+' al '+fc(iso(u)),a:iso(a),b:iso(e),n:h})}
    let ac=0,cob=0;return S.map(s=>{s.l=k.linea.filter(x=>x.f>=s.a&&x.f<s.b);s.v=sum(s.l.map(x=>x.v));ac+=s.v;cob+=s.n*k.cob;s.queda=k.dispo+cob-ac;return s}).filter(s=>!s.venc||s.l.length);
  }
  function pintar(){
    const k=calc(),S=semanas(k),pr=prest(),bl=balance(k,pr),dV=vs(k.pT,nT),porDia=cerr.length?(k.acA+k.acB)/cerr.length:0,falta=nT-k.vT,av=Math.min(100,k.pT?k.vT/k.pT*100:0);
    const venc=S[0].venc?S[0].v:0,aPagar=sum(k.linea.map(x=>x.v)),peor=S.filter(s=>!s.venc).reduce((a,s)=>s.queda<a.queda?s:a,S[S.length-1]),llega=S.find(s=>!s.venc&&s.queda>=0&&S.slice(S.indexOf(s)).every(z=>z.queda>=0));
    const N=cerr.length,ini=N>5?proy(5):0,sem=N>=8?proy(N-5):0,ref=ini||nT,dR=vs(k.pT,ref),antP=hayA?tot(A,mesA,diasA[N]||'9999')+tot(B,mesA,diasA[N]||'9999'):0;
    const viejo=!plataDe||(hoy-new Date(plataDe+'T00:00'))/864e5>3;
    const cual=ini?'lo proyectado':nomA,estado=!ref?'':Math.abs(dR)<2?'ok':dR>0?'mej':'peo',hC=hA('ci'),hP=hA('perc'),hI=hA('iva'),hB=hA('iibb');
    const pct=x=>x.toLocaleString('es-AR',{maximumFractionDigits:1})+'%',mesDe=f=>MESES[+f.slice(5,7)-1]+(f.slice(0,4)===String(y)?'':' de '+f.slice(0,4));
    const h3=(t,x)=>`<h3>${t}</h3>${x?`<p class="pj-qe">${x}</p>`:''}`;
    const T={};
    T.v=['📈','Ventas','Cerraríamos '+nom+' en',MM(k.pT),'',hayA?`${May(nomA)} ${MM(nT)} ${chip(dV)}`:`Vamos ${MM(k.vT)}`];
    T.i=['🧾','Impuestos','Hay que pagar en '+nomS,MM(k.impT),'',`IVA ${k.iP.iva>0?'a pagar':'a favor'} ${MM(Math.abs(k.iP.iva))}`];
    T.c=['💰','Caja','Cobrando y pagando todo, '+(k.cierre<0?'faltarían':'quedarían'),MM(Math.abs(k.cierre)),k.cierre<0?'mal':'bien',est.cierre!=null?`${May(nomA)} ${MM(est.cierre)}`:`Con ${MM(k.dispo+deuda)} para usar`];
    if(PR.length)T.p=['🏦','Préstamos','Vamos a deber al cierre',MM(pr.fin),'',`${May(nomA)} ${MM(pr.ant)} ${chip(vs(pr.fin,pr.ant),1)}`];
    T.a=['⚖️','Activo y pasivo',stk===undefined?'Calculando el stock…':bl.net<0?'Debemos de más':'Tenemos de más',stk===undefined?'…':MM(Math.abs(bl.net)),bl.net<0?'mal':'bien',stk===undefined?'':stk?(bl.tP>0?`${(bl.tA/bl.tP).toLocaleString('es-AR',{maximumFractionDigits:2})} veces lo que debemos`:''):'sin contar el stock'];
    if(!T[ver])ver='v';
    const tema={v:()=>`${h3('¿Cómo venimos con las ventas?',`Vamos vendiendo <b>${MM(k.vT)}</b> y cerraríamos en <b>${MM(k.pT)}</b>.${ini?` La primera semana proyectábamos ${MM(ini)}.`:''}${antP?` ${May(nomA)}, a esta misma altura, llevaba ${MM(antP)}.`:''}`)}
<div class="pj-ts">${[['Total','','#16233f',k.vT,k.pT,nT],['Blanco','sin IVA','#2563eb',k.vA,k.pA,nA],['Demo','con IVA','#c27313',k.vB,k.pB,nB]].map(([t,x,co,v,q,a])=>`<div class="pj-t"><div class="pj-th"><i class="dot" style="background:${co}"></i>${t} <small>${x}</small>${hayA?chip(vs(q,a)):''}</div><b>${MM(q)}</b><div class="pj-prog"><i style="width:${q?Math.min(100,v/q*100):0}%;background:${co}"></i></div><p>Vamos ${MM(v)}${hayA?` · ${May(nomA)} ${MM(a)}`:''}</p></div>`).join('')}</div>
<div class="pj-g2"><div>${graf(k)}</div><div class="pj-lat">${row('Vendemos por día hábil',M(porDia))}${row('Días hábiles que quedan <small>contando hoy</small>',rest)}${row('Vendido hoy, hasta ahora',M(k.hA0+k.hB0))}${row('Ganancia bruta al cierre <small>'+pct(k.margen*100)+' de la venta</small>',M(k.pT*k.margen))}${hayA?(falta>0?(rest?row('Para igualar a '+nomA+' hay que vender por día',M(falta/rest),'tot'):''):row('Ya pasamos a '+nomA+' por',M(-falta),'tot')):''}</div></div>
${det('vt','Ver los números exactos',`${tabla(['','Vamos','Cerraríamos',...(hayA?[May(nomA),'Diferencia']:[])],[
[`<i class="dot" style="background:#2563eb"></i> Blanco <small>sin IVA</small>`,M(k.vA),`<b>${M(k.pA)}</b>`,...(hayA?[M(nA),chip(vs(k.pA,nA))]:[])],
[`<i class="dot" style="background:#c27313"></i> Demo <small>con IVA</small>`,M(k.vB),`<b>${M(k.pB)}</b>`,...(hayA?[M(nB),chip(vs(k.pB,nB))]:[])],
{c:'tot',f:['Total',M(k.vT),`<b>${M(k.pT)}</b>`,...(hayA?[M(nT),chip(dV)]:[])]},
['Ganancia bruta <small>venta − mercadería</small>',M(k.vT*k.margen),`<b>${M(k.pT*k.margen)}</b> <small>${pct(k.margen*100)}</small>`,...(hayA?[M(nT*k.margenA),chip(vs(k.pT*k.margen,nT*k.margenA))]:[])]])}${sem?row('Proyectábamos hace una semana',M(sem)):''}`)}
${det('modo','Cómo se calcula',`<p class="pj-n">Lo vendido hasta ayer, más el promedio por día hábil multiplicado por los días que quedan.${calib?` En blanco se corrige con lo que pasó en meses anteriores (× ${fAj.toLocaleString('es-AR',{maximumFractionDigits:3})}).`:''} Los sábados facturados suman.</p>${calib?`<div class="pj-seg"><button class="${modo==='aj'?'on':''}" id="pjAj">Corregida por historial</button><button class="${modo==='li'?'on':''}" id="pjLi">Sin corregir</button></div>`:''}`)}`,

i:()=>`${h3('¿Cuánto hay que pagar de impuestos?',`Por ${nom} habría que pagar <b>${M(k.impT)}</b>, todo en ${nomS}. Los saldos a favor de ${nomA} ya están descontados.`)}
<div class="pj-ts q">${[['IVA',k.iP.iva,k.iH.iva,hI?hI.res:est.iva,'a mediados de '+nomS],['Ingresos Brutos',k.ibP,k.ibH,hB?-hB.fav:null,'16 de '+nomS],['Comercio e Industria',k.ci(k.pA),k.ci(k.vA),hC?hC.pagar:null,'22 de '+nomS],['Percepciones de clientes',k.perc,k.vA*k.rate,hP?hP.pag:null,k.percPag?'faltan '+MM(k.percFalta):'principios de '+nomS]].map(([t,q,h,a,f])=>`<div class="pj-t ${q>0?'r':'v'}"><div class="pj-th">${t}</div><span>${q>0?'a pagar':'a favor'}</span><b>${MM(Math.abs(q))}</b><div class="pj-mini"><span>Hasta hoy</span><em>${sd(h)}</em><span>${May(nomA)}</span><em>${a==null?'—':sd(a)}</em></div><p>${q>0?'🗓️ '+f:'✓ no se paga'}</p></div>`).join('')}</div>
<h4>La cuenta del IVA</h4>
<div class="pj-cj">${[['Hasta hoy',k.iH,k.vA,k.compras],['Proyectado al cierre',k.iP,k.pA,k.comP]].map(([t,x,v,co])=>`<div class="pj-t ${x.iva>0?'r':'v'}"><div class="pj-th">${t}</div>${row('IVA de las ventas <small>blanco '+MM(v)+'</small>',M(x.deb))}${row('IVA de las compras <small>compras '+MM(co)+'</small>','− '+M(x.cred))}${row('IVA del mes',M(x.mes),'tot')}${row('A favor de '+nomA,'− '+M(k.ld+k.si))}${row('Percepciones de IVA a favor <small>'+(k.rpAuto?'3% de las compras':'cargadas por vos')+'</small>','− '+M(x.rp))}<div class="pj-iv"><span>${x.iva>0?'A pagar':'A favor'}</span><b class="${x.iva>0?'mal':'bien'}">${M(Math.abs(x.iva))}</b></div></div>`).join('')}</div>
${k.compras?`<p class="pj-n">${k.comP>k.compras?'Las compras del cierre están estimadas al ritmo de '+nomA+'.':'Si entra otra factura de compra este mes, el IVA baja: unos '+M(1e6*(IVA*k.kC/1.21+(k.rpAuto?RET/1.24:0)))+' por cada $ 1 M.'}</p>`:'<p class="pj-av">⚠ Todavía no llegaron las compras del mes desde el flujo de caja, por eso el IVA da más alto de lo real.</p>'}
${det('it','Comparar con '+nomA,`${tabla(['','Hasta hoy','Al cierre',May(nomA),'Contra '+nomA],[
['IVA',saldo(k.iH.iva),saldo(k.iP.iva),hI?saldo(hI.res):est.iva!=null?saldo(est.iva)+' <small>estimado</small>':'—',hI?dif(k.iP.iva-hI.res):''],
['Ingresos Brutos <small>5% de la venta en blanco</small>',saldo(k.ibH),saldo(k.ibP),hB?saldo(-hB.fav):'—',hB?dif(k.ibP+hB.fav):''],
['Comercio e Industria',M(k.ci(k.vA)),`<b>${M(k.ci(k.pA))}</b>`,hC?M(hC.pagar):'—',hC?dif(k.ci(k.pA)-hC.pagar):''],
['Percepciones que cobramos a clientes <small>'+(k.percPag?'ya pagaste '+M(k.percPag):'mes completo')+'</small>',M(k.vA*k.rate),`<b>${M(k.perc)}</b>`,hP?M(hP.pag):'—',hP?dif(k.perc-hP.pag):'']])}<p class="pj-n">«Contra ${nomA}» es cuánto más o menos sale cada impuesto. Si en ${nomA} hubo saldo a favor y ahora da a pagar, se suman los dos.</p>`)}
${hist?det('hist','Ver los meses anteriores',`<div class="pj-eb">IVA</div>${tabla(['Mes','Débito','Crédito','A favor anterior','Ret./perc.','Resultado'],(hist.iva||[]).map(x=>[esc(x.p),M(x.deb),M(x.cred),M(x.ant),M(x.ret),saldo(x.res)]))}<div class="pj-eb">Ingresos Brutos Córdoba</div>${tabla(['Mes','Resultado','Nota'],(hist.iibb||[]).map(x=>[esc(x.p),saldo(-x.fav),esc(x.nota||'')]))}<div class="pj-eb">Comercio e Industria</div>${tabla(['Mes','Venta en blanco','Retenciones','A pagar','Vence'],(hist.ci||[]).map(x=>[esc(x.p),M(x.bi),x.ret==null?'—':M(x.ret),'<b>'+M(x.pagar)+'</b>',esc(x.vto)]))}<div class="pj-eb">Percepciones de IVA</div>${tabla(['Mes','Venta en blanco','Pagado','% de la venta'],(hist.perc||[]).map(x=>[esc(x.p),M(x.va),'<b>'+M(x.pag)+'</b>',(x.pag/x.va*100).toLocaleString('es-AR',{maximumFractionDigits:2})+'%']))}`):''}
${det('corr','Corregir un dato (opcional)',`<p class="pj-n">Dejá vacío lo que la app ya calcula sola.</p><div class="pj-form" id="pjForm">${CORR.map(([f,l])=>campo(f,l,inp[f])).join('')}</div>`)}`,

c:()=>`${h3('¿Alcanza la plata para cerrar el mes?',`Si cobramos todas las cuentas corrientes y pagamos todo lo de ${nom}, ${k.cierre<0?'faltarían':'quedarían'} <b class="${k.cierre<0?'mal':'bien'}">${M(Math.abs(k.cierre))}</b>.`)}
<div class="pj-cj"><div class="pj-t v"><div class="pj-th">Lo que tenemos</div>${PLATA.filter(([f],i)=>i<3||+base[f]).map(filaPlata).join('')}${row('Cuentas corrientes'+(cierreA?` <small>${nomA}: ${MM(cierreA.total)}</small>`:''),M(deuda))}<div class="pj-iv"><span>Total</span><b class="bien">${M(k.dispo+deuda)}</b></div></div>
<div class="pj-t r"><div class="pj-th">Lo que hay que pagar</div>${venc>0?row('Vencido sin marcar pagado',`<span class="mal">${M(venc)}</span>`):''}${row('Resto de '+nom,M(k.pendMes-Math.min(venc,k.pendMes)))}${row('Impuestos de '+nom+' <small>en '+nomS+'</small>',M(k.impT))}<div class="pj-iv"><span>Total</span><b class="mal">${M(k.pendMes+k.impT)}</b></div></div></div>
${venc>0?'<p class="pj-n">Si algo de lo vencido ya se pagó, marcalo en verde en el Excel del flujo y se descuenta solo.</p>':''}
<p class="${viejo?'pj-av':'pj-n'}">✏️ Tocá banco, efectivo o cheques y escribí el número nuevo: se guarda solo y se recalcula todo.${plataDe?' Última carga: '+fc(plataDe)+'.':''} <b id="pjSave"></b></p>
${PLATA.some(([f],i)=>i>2&&!+base[f])?det('mas','Agregar FCI o adelanto de Nestlé',PLATA.filter(([f],i)=>i>2&&!+base[f]).map(filaPlata).join('')):''}
<h4>Semana por semana, hasta fin de ${nomS}</h4>
<p class="pj-res2 ${peor.queda>=0?'p':'n'}">${!k.cob?`Hay que juntar ${M(Math.max(aPagar-k.dispo,0))} de acá a fin de ${nomS}.`:peor.queda>=0?`Alcanza: cobrando como hasta ahora, siempre quedan al menos ${M(peor.queda)}.`:`No alcanza${llega?` hasta ${llega===S[S.length-1]?'fin de '+nomS:'la semana '+llega.t.toLowerCase()}`:''}: en el peor momento ${peor.t.startsWith('Esta')?'(esta semana)':'('+peor.t.toLowerCase()+')'} faltarían ${M(-peor.queda)}.`}</p>
<div class="pj-sm">${(mx=>S.map((s,i)=>`<div class="pj-s"><div><b>${s.t}</b><small>${s.l.length} ${s.l.length===1?'pago':'pagos'}</small></div><div class="pj-bs"><span><i class="n" style="width:${s.v/mx*100}%"></i>${MM(s.v)}</span>${k.cob&&s.n?`<span><i class="p" style="width:${s.n*k.cob/mx*100}%"></i>${MM(s.n*k.cob)}</span>`:''}</div><div class="pj-q ${(k.cob?s.queda:-1)<0?'mal':'bien'}"><small>${k.cob?(s.queda<0?'faltarían':'quedarían'):'acumulado'}</small><b>${MM(k.cob?Math.abs(s.queda):sum(S.slice(0,i+1).map(x=>x.v)))}</b></div></div>`).join(''))(Math.max(1,...S.map(s=>Math.max(s.v,s.n*k.cob)))*1.35)}</div><div class="pj-ley"><span><i style="background:#c8574b"></i>Vence</span>${k.cob?'<span><i style="background:#3a9c6b"></i>Se cobraría a este ritmo</span>':''}</div>
${det('pagos','Ver todos los pagos',tabla(['Fecha','Qué','Monto'],k.linea.map(x=>[fc(x.f),esc(x.t)+(x.e?' <small>estimado</small>':''),M(x.v)]))+`<p class="pj-n">Los estimados de ${nomS} son los impuestos de ${nom} y los gastos fijos que se pagaron este mes (sueldos, alquiler, 931 y otros), por el mismo monto.</p>`)}
${k.cob?det('cob','Cómo se calcula la cobranza',`<p class="pj-n">${M(k.cob)} por día hábil: la deuda con la que cerró ${nomA}, más lo vendido este mes con IVA, menos la deuda de hoy, dividido los días trabajados. Es un promedio y no una promesa de cobro.</p>`):''}`,

p:()=>{const act=pr.l.filter(x=>x.sig),pri=act.length>1?act.reduce((a,x)=>x.ult<a.ult?x:a):null,sq=pri?sum(act.filter(x=>x!==pri).map(x=>(x.p.cuotas.find(q=>q.f>pri.ult)||{tot:0}).tot)):0;
return `${h3('¿Cómo venimos con los préstamos?',`Al cierre de ${nom} vamos a deber <b>${M(pr.fin)}</b> de capital, ${M(pr.ant-pr.fin)} menos que en ${nomA}.`)}
<div class="pj-ts">${[['Cuotas de '+nom,pr.cuota,`${MM(pr.int)} son intereses`],['Cuotas de '+nomS,pr.cuotaS,act.map(x=>fc(x.sig.f)).sort().join(' y ')],['Falta pagar en total',sum(pr.l.flatMap(x=>x.p.cuotas.filter(q=>q.f.slice(0,7)>mes).map(q=>q.tot))),'capital, intereses e impuestos']].map(([t,v,x])=>`<div class="pj-t"><div class="pj-th">${t}</div><b>${MM(v)}</b><p>${x}</p></div>`).join('')}</div>
${pr.venc.length?`<p class="pj-av">⚠ ${pr.venc.length===1?'La cuota del '+fc(pr.venc[0].f)+' ya venció':'Las cuotas del '+pr.venc.map(q=>fc(q.f)).sort().join(' y del ')+' ya vencieron'} y en el Excel ${pr.venc.length===1?'figura pendiente':'figuran pendientes'}. Si el banco ya las debitó, poné «Pagado» en la hoja de préstamos y pintalas de verde en el flujo.</p>`:''}
<div class="pj-cj pj-pr">${pr.l.map(x=>{const de=1-x.fin/x.p.capital;return `<div class="pj-t"><div class="pj-th">Préstamo de ${MM(x.p.capital).replace(',0','')} <small>${x.p.tna?pct(x.p.tna*100)+' anual':''}</small></div><div class="pj-prog"><i style="width:${de*100}%;background:#3a9c6b"></i></div><p><b>${pct(de*100)}</b> devuelto con la cuota de ${nom}</p>
${row('Devolvimos',M(x.p.capital-x.fin))}${row('Falta devolver',M(x.fin))}${x.q?row(`Cuota de ${nom} <small>${x.nq} de ${x.p.cuotas.length} · ${fc(x.q.f)} · ${x.q.pag?'pagada':'pendiente'}</small>`,M(x.q.tot)):''}${x.sig?row(`Próxima cuota <small>${fc(x.sig.f)}</small>`,M(x.sig.tot)):''}${row('Termina',x.quedan?`${mesDe(x.ult)} <small>quedan ${x.quedan} cuotas</small>`:'este mes')}</div>`}).join('')}</div>
${pri?`<p class="pj-tip">💡 En ${mesDe(pri.ult)} termina el de ${MM(pri.p.capital).replace(',0','')}: desde ahí se pagan cerca de <b>${MM(sq)}</b> por mes, en vez de ${MM(pr.cuotaS)}.</p>`:''}
${pr.l.map((x,i)=>det('cr'+i,'Ver las cuotas del préstamo de '+MM(x.p.capital).replace(',0',''),tabla(['Cuota','Fecha','Capital','Interés','Se debita','Falta devolver','Estado'],x.p.cuotas.map((q,j)=>({c:q===x.q?'tot':'',f:[j+1,q.f.split('-').reverse().join('/'),M(q.cap),M(q.int),M(q.tot),M(q.saldo),q.pag?'<span class="bien">pagada</span>':q.f<hoyI?'<span class="mal">sin marcar</span>':'']}))))).join('')}
<p class="pj-n">«Se debita» incluye los impuestos: el monto real cuando está cargado, y si no, el estimado del Excel del flujo de caja.</p>`},

a:()=>`${h3('¿Cuánto tenemos y cuánto debemos?',`Por cada $ 1 que debemos este mes, tenemos <b>$ ${bl.tP>0?(bl.tA/bl.tP).toLocaleString('es-AR',{maximumFractionDigits:2}):'—'}</b>.`)}
<div class="pj-cj"><div class="pj-t v"><div class="pj-th">Activo <small>lo que tenemos</small></div>${bl.act.map(([t,v])=>row(t,v==null?(stk===undefined?'calculando…':'sin dato'):M(v))).join('')}<div class="pj-iv"><span>Total activo</span><b class="bien">${M(bl.tA)}</b></div></div>
<div class="pj-t r"><div class="pj-th">Pasivo <small>lo que debemos</small></div>${bl.pas.map(([t,v])=>row(t,M(v))).join('')}<div class="pj-iv"><span>Total pasivo</span><b class="mal">${M(bl.tP)}</b></div></div></div>
<div class="pj-res ${bl.net<0?'n':'p'}"><span>Activo − pasivo${est.act&&est.pas?` <small>${nomA}: ${M(est.act-est.pas)}</small>`:''}</span><b>${M(bl.net)}</b></div>
${stk===null?'<p class="pj-av">⚠ No pude leer el stock o los precios de compra. Abrí «Control de precios y stock» una vez para que se carguen.</p>':''}
${bl.luego>0?`<p class="pj-tip">👀 Esta cuenta mira solo lo que vence hasta fin de ${nom}. A los proveedores también les debemos <b>${M(bl.luego)}</b> de facturas que vencen después, y hay ${M(k.impT)} de impuestos de ${nom} para pagar en ${nomS}, que ya usan los saldos a favor de ${nomA}. Contando todo eso, la diferencia es de <b>${M(bl.todo)}</b>.</p>`:''}
${det('bal','Cómo se calcula',`<p class="pj-n">Proveedores: lo pendiente en el flujo de caja, con las notas de crédito restadas. Préstamos: el capital que queda después de pagar las cuotas de ${nom}. Stock: lo que hay en Chess${stk?' al '+fc(stk.fecha):''} por el precio de compra sin IVA${stk&&stk.sin?`; ${stk.sin} artículos no tienen precio cargado y cuentan como $ 0, así que vale algo más`:''}. Impuestos a favor: los saldos que quedaron de ${nomA}. No cuenta los impuestos de ${nom} que se pagan en ${nomS}.</p>`)}`};
    R.innerHTML=`
<div class="pj-top"><div><div class="pj-eb">Cómo cierra el mes</div><h2>${May(nom)} ${y}</h2></div>
<div class="pj-chips"><span>Día hábil <b>${cerr.length}</b> de <b>${dias.length}</b></span><span>Ventas: <b>en vivo de Chess</b></span><span>Flujo de caja del <b>${flujo&&flujo.generado?fc(String(flujo.generado).slice(0,10)):'—'}</b></span></div></div>
${ref?`<div class="pj-est ${estado}"><i>${estado==='mej'?'🚀':estado==='ok'?'✅':'⚠️'}</i><div><b>${estado==='ok'?'Venimos en línea con '+cual:estado==='mej'?'Venimos mejor que '+cual:'Venimos por debajo de '+cual}${ini&&antP&&Math.abs(dV)>=2?(k.pT>nT?' y por encima de ':(estado==='peo'?' y':', pero')+' por debajo de ')+nomA:''}</b></div></div>`:''}
<div class="pj-tabs" role="tablist">${Object.keys(T).map(t=>{const [ic,n,l,v,cl,x]=T[t];return `<button type="button" role="tab" aria-selected="${t===ver}" class="pj-tab ${t===ver?'on':''}" data-t="${t}"><span class="pj-tn">${ic} ${n}</span><small>${l}</small><b class="${cl}">${v}</b><em class="pj-tx">${x}</em></button>`}).join('')}</div>
<section class="pj-card" id="pjTema">${tema[ver]()}</section>`;
    const b1=R.querySelector('#pjAj'),b2=R.querySelector('#pjLi');if(b1){b1.onclick=()=>{modo='aj';pintar()};b2.onclick=()=>{modo='li';pintar()}}
    R.querySelectorAll('.pj-tab').forEach(t=>t.onclick=()=>{ver=t.dataset.t;pintar();const z=R.querySelector('#pjTema');if(innerWidth<860)z.scrollIntoView({behavior:'smooth',block:'start'})});
    R.querySelectorAll('details.pj-det').forEach(d=>d.addEventListener('toggle',()=>{d.open?abiertos.add(d.dataset.id):abiertos.delete(d.dataset.id)}));
    R.querySelectorAll('input[data-k]').forEach(i=>{i.addEventListener('focus',()=>i.select());i.addEventListener('keydown',e=>{if(e.key==='Enter')i.blur()});i.addEventListener('change',()=>{const f=i.dataset.k,v=num(i.value);
      if(v===null&&i.value.trim()){const z=R.querySelector('#pjSave');if(z)z.textContent='No entendí ese número';return}
      if(PLATA.some(p=>p[0]===f)){if(base!==inp){PLATA.forEach(([p])=>{if(base[p]!=null)inp[p]=base[p]});base=inp}inp.tsPlata=plataDe=hoyI}
      if(v===null)delete inp[f];else inp[f]=v;
      setTimeout(()=>{const a=document.activeElement,s=R.contains(a)&&a.dataset&&a.dataset.k;rehacer();if(s){const n=R.querySelector('input[data-k="'+s+'"]');if(n)n.focus()}},0)})});
    return k;
  }
  const rehacer=()=>{k=pintar();guardarEst();guardar()};
  const filaPlata=([f,l])=>`<label class="pj-row pj-ed"><span>${l}</span><input data-k="${f}" inputmode="decimal" autocomplete="off" placeholder="escribí acá" class="${+base[f]<0?'mal':''}" value="${base[f]!=null&&base[f]!==''?(+base[f]<0?'−':'')+nf.format(Math.abs(base[f])):''}"></label>`;
  const campo=(f,l,v)=>`<label>${l}<input data-k="${f}" inputmode="decimal" placeholder="—" value="${v!=null&&v!==''?nf.format(v):''}"></label>`;
  let k=pintar();
  const listo=Promise.race([typeof stockValorizado==='function'?stockValorizado().catch(()=>null):null,new Promise(ok=>setTimeout(ok,20000,null))]).then(v=>{stk=v||null;if(!R.isConnected)return;if(!escribe())k=pintar();guardarEst()});
  // se mantiene al día sola: trae el Excel de deuda más nuevo y vuelve a leer todo cada 10 minutos (salvo que se esté escribiendo)
  const escribe=()=>R.contains(document.activeElement)&&document.activeElement.tagName==='INPUT';
  if(oculto)return listo;
  if(typeof deudaAlDia==='function')deudaAlDia().then(async()=>{const a=deuda;window._filasDeuda=null;await leerDeuda();if(a!==deuda&&R.isConnected&&!escribe())pintar()}).catch(()=>{});
  const cada=setInterval(()=>{if(!R.isConnected)return clearInterval(cada);if(!escribe()&&!abiertos.size&&!document.hidden){clearInterval(cada);window.verProyeccion(c)}},6e5);
  // deja guardado cómo venía el mes: el mes que viene lo usa para comparar y para arrastrar el saldo de IVA
  function guardarEst(){
  const bl=balance(k,prest()),e={iva:Math.round(k.iP.iva),iibb:Math.round(k.ibP),perc:Math.round(k.perc),ci:Math.round(k.ci(k.pA)),cierre:Math.round(k.cierre),compras:Math.round(k.comP),act:stk?Math.round(bl.tA):(inp.est||{}).act,pas:Math.round(bl.tP),f:hoyI};
  if(esJefa()&&JSON.stringify(inp.est)!==JSON.stringify(e)){inp.est=e;sb.from('cob_config').upsert({clave:'PROY_'+mes,valor:JSON.stringify(inp)}).then(()=>{},()=>{})}
  }
};
})();
