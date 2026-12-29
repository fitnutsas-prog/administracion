// Proyección de ventas y cierre del mes. Ventas: API de Chess (chess_ventas_dia). Pagos: flujo de caja (FLUJO_PENDIENTES).
// Para qué sirve: saber cómo cierra el mes. 1) cuánto vamos a vender, 2) qué impuestos hay que pagar, 3) si alcanza la plata para lo que vence.
// Lo que carga Victoria (plata disponible y correcciones) se guarda en cob_config, clave PROY_<AAAA-MM>.
(function(){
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
const PLATA=[['banco','$ en banco (en rojo, con −)'],['efectivo','Efectivo'],['cheques','Cheques / e-cheq'],['fci','FCI'],['adelanto','Adelanto Nestlé']];
const CORR=[['compras','Compras del mes con IVA'],['saldoIva','IVA · saldo técnico a favor anterior'],['libreDisp','IVA · libre disponibilidad anterior'],['retPerc','IVA · retenciones y percepciones sufridas'],['iibbFavor','IIBB Córdoba · saldo a favor']];
function num(s){s=String(s||'').trim();if(!s)return null;s=s.replace(/\$|\s/g,'').replace(/−/g,'-');if(/,\d{1,2}$/.test(s))s=s.replace(/\./g,'').replace(',','.');else s=s.replace(/[.,](?=\d{3}(\D|$))/g,'');const n=Number(s);return isFinite(n)?n:null}
const row=(k,v,cls)=>`<div class="pj-row ${cls||''}"><span>${k}</span><b>${v}</b></div>`;

window.verProyeccion=async function(c){
  const R=document.createElement('div');R.className='pj';R.innerHTML='<p class="pj-n">Cargando ventas de Chess…</p>';c.replaceChildren(R);
  document.getElementById('app')?.classList.add('ancho');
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
  const habiles=(yy,mm)=>{const l=[];for(let d=new Date(yy,mm,1);d.getMonth()===mm;d.setDate(d.getDate()+1)){const w=d.getDay();if(w>=1&&w<=5&&!FER.has(iso(d)))l.push(iso(d))}return l};
  const dias=habiles(y,m),diasA=habiles(fa.getFullYear(),fa.getMonth()),cerr=dias.filter(d=>d<hoyI),rest=dias.length-cerr.length;
  const tot=(o,pre,hasta)=>sum(Object.keys(o).filter(f=>f.startsWith(pre)&&(!hasta||f<hasta)).map(f=>o[f])); // suma todos los días, también sábados facturados
  const nA=tot(A,mesA),nB=tot(B,mesA),nT=nA+nB,hayA=nT>0;
  const q=Math.min(3,Math.floor(cerr.length/dias.length*4)),fAj=calib&&calib.fA?calib.fA[q]:1;
  const dado=k=>inp[k]!=null&&inp[k]!=='',est=(prev&&prev.est)||{};
  const hA=l=>((hist&&hist[l])||[]).find(x=>String(x.p).toLowerCase()===nomA+' '+fa.getFullYear());
  // la plata: si este mes todavía no se cargó, vale la última conocida
  const base=PLATA.some(([k])=>dado(k))?inp:(prev||{}),plataDe=base.tsPlata||'';
  let modo='aj',abiertos=new Set();
  function calc(){
    const acA=tot(A,mes,hoyI),acB=tot(B,mes,hoyI),hA0=A[hoyI]||0,hB0=B[hoyI]||0,vA=acA+hA0,vB=acB+hB0,n=cerr.length;
    const pA0=n?acA+acA/n*rest:vA,pB=Math.max(n?acB+acB/n*rest:vB,vB),aj=modo==='aj'&&!!calib&&rest>0,pA=Math.max(aj?pA0*fAj:pA0,vA),pT=pA+pB,vT=vA+vB;
    const kD=aj?calib.kDeb:1,kC=aj?calib.kCred:1,rate=aj?calib.rate:0.03;
    const cFlujo=flujo&&flujo.compras?sum(flujo.compras.filter(x=>String(x.fecha).startsWith(mes)).map(x=>+x.monto||0)):0,compras=dado('compras')?+inp.compras:cFlujo;
    // saldos a favor que vienen del mes anterior: lo cargado, si no la DDJJ guardada, si no lo que estimó la app al cerrar ese mes
    const hi=hA('iva'),si=+inp.saldoIva||0,ld=dado('libreDisp')?+inp.libreDisp:dado('saldoIva')?0:hi?Math.max(-hi.res,0):Math.max(-(est.iva||0),0),rpAuto=!dado("retPerc");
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
    const k=calc(),S=semanas(k),dV=vs(k.pT,nT),porDia=cerr.length?(k.acA+k.acB)/cerr.length:0,falta=nT-k.vT,av=Math.min(100,k.pT?k.vT/k.pT*100:0);
    const venc=S[0].venc?S[0].v:0,aPagar=sum(k.linea.map(x=>x.v)),peor=S.filter(s=>!s.venc).reduce((a,s)=>s.queda<a.queda?s:a,S[S.length-1]),llega=S.find(s=>!s.venc&&s.queda>=0&&S.slice(S.indexOf(s)).every(z=>z.queda>=0));
    const N=cerr.length,ini=N>5?proy(5):0,sem=N>=8?proy(N-5):0,ref=ini||nT,dR=vs(k.pT,ref),antP=hayA?tot(A,mesA,diasA[N]||'9999')+tot(B,mesA,diasA[N]||'9999'):0;
    const hayP=!!(cierreA||est.cierre!=null),viejo=!plataDe||(hoy-new Date(plataDe+'T00:00'))/864e5>3;
    const cual=ini?'lo proyectado':nomA,estado=!ref?'':Math.abs(dR)<2?'ok':dR>0?'mej':'peo',hC=hA('ci'),hP=hA('perc'),hI=hA('iva'),hB=hA('iibb');
    R.innerHTML=`
<div class="pj-top"><div><div class="pj-eb">Cómo cierra el mes</div><h2>${May(nom)} ${y}</h2></div>
<div class="pj-chips"><span>Día hábil <b>${cerr.length}</b> de <b>${dias.length}</b></span><span>Ventas: <b>en vivo de Chess</b></span><span>Flujo de caja del <b>${flujo&&flujo.generado?fc(String(flujo.generado).slice(0,10)):'—'}</b></span></div></div>
${ref?`<div class="pj-est ${estado}"><i>${estado==='mej'?'🚀':estado==='ok'?'✅':'⚠️'}</i><div><b>${estado==='ok'?'Venimos en línea con '+cual:estado==='mej'?'Venimos mejor que '+cual:'Venimos por debajo de '+cual}${ini&&antP&&Math.abs(vs(k.pT,nT))>=2?(k.pT>nT?' y por encima de ':(estado==='peo'?' y':', pero')+' por debajo de ')+nomA:''}</b></div></div>
<div class="pj-tl">${ini?`<div><span>Proyectado la primera semana</span><b>${MM(ini)}</b></div>`:''}<div class="on"><span>Proyectamos hoy</span><b>${MM(k.pT)}</b>${chip(dR)}</div>${antP?`<div><span>Llevamos vendido</span><b>${MM(k.acA+k.acB)}</b>${chip(vs(k.acA+k.acB,antP))}</div><div><span>${May(nomA)}, a esta altura</span><b>${MM(antP)}</b></div>`:''}</div>`:''}
<div class="pj-k3">
<div class="pj-card a"><div class="pj-eb">📈 Ventas</div><div class="pj-l">Cerraríamos en</div><div class="pj-big">${MM(k.pT)}</div><div class="pj-prog"><i style="width:${av}%"></i></div><p>Vamos <b>${MM(k.vT)}</b> (${Math.round(av)}%).${hayA?` ${May(nomA)} cerró en <b>${MM(nT)}</b> ${chip(dV)}`:''}</p></div>
<div class="pj-card i"><div class="pj-eb">🧾 Impuestos de ${nom}</div><div class="pj-l">Habría que pagar en ${nomS}</div><div class="pj-big">${MM(k.impT)}</div><p>El IVA cerraría ${saldo(k.iP.iva)}.${hI?` En ${nomA} dio ${saldo(hI.res)}.`:''}</p></div>
<div class="pj-card p"><div class="pj-eb">💰 Cierre del mes</div><div class="pj-l">Cobrando y pagando todo quedarían</div><div class="pj-big ${k.cierre<0?'mal':'bien'}">${MM(k.cierre)}</div><p>Tenemos <b>${MM(k.dispo+deuda)}</b> con las cuentas corrientes y hay que pagar <b>${MM(k.pendMes+k.impT)}</b>.</p></div></div>

<section class="pj-card"><h3><i>1</i>Ventas</h3>
<div class="pj-ts">${[['Total','','#16233f',k.vT,k.pT,nT],['Blanco','sin IVA','#2563eb',k.vA,k.pA,nA],['Demo','con IVA','#c27313',k.vB,k.pB,nB]].map(([t,x,co,v,q,a])=>`<div class="pj-t"><div class="pj-th"><i class="dot" style="background:${co}"></i>${t} <small>${x}</small>${hayA?chip(vs(q,a)):''}</div><b>${MM(q)}</b><div class="pj-prog"><i style="width:${q?Math.min(100,v/q*100):0}%;background:${co}"></i></div><p>Vamos ${MM(v)}${hayA?` · ${May(nomA)} ${MM(a)}`:''}</p></div>`).join('')}</div>
<div class="pj-g2"><div>${graf(k)}</div><div class="pj-lat">${row('Vendemos por día hábil',M(porDia))}${row('Días hábiles que quedan <small>contando hoy</small>',rest)}${row('Ganancia bruta al cierre <small>'+(k.margen*100).toLocaleString('es-AR',{maximumFractionDigits:1})+'% de la venta</small>',M(k.pT*k.margen))}${row('Vendido hoy, hasta ahora',M(k.hA0+k.hB0))}${hayA?(falta>0?(rest?row('Para igualar a '+nomA+' hay que vender por día',M(falta/rest),'tot'):''):row('Ya pasamos a '+nomA+' por',M(-falta),'tot')):''}</div></div>
${det('vt','Ver los números exactos',`${tabla(['','Vamos','Cerraríamos',...(hayA?[May(nomA),'Diferencia']:[])],[
[`<i class="dot" style="background:#2563eb"></i> Blanco <small>sin IVA</small>`,M(k.vA),`<b>${M(k.pA)}</b>`,...(hayA?[M(nA),chip(vs(k.pA,nA))]:[])],
[`<i class="dot" style="background:#c27313"></i> Demo <small>con IVA</small>`,M(k.vB),`<b>${M(k.pB)}</b>`,...(hayA?[M(nB),chip(vs(k.pB,nB))]:[])],
{c:'tot',f:['Total',M(k.vT),`<b>${M(k.pT)}</b>`,...(hayA?[M(nT),chip(dV)]:[])]},
['Ganancia bruta <small>venta − mercadería</small>',M(k.vT*k.margen),`<b>${M(k.pT*k.margen)}</b> <small>${(k.margen*100).toLocaleString('es-AR',{maximumFractionDigits:1})}%</small>`,...(hayA?[M(nT*k.margenA),chip(vs(k.pT*k.margen,nT*k.margenA))]:[])]])}${sem?row('Proyectábamos hace una semana',M(sem)):''}`)}
${det('modo','Cómo se calcula',`<p class="pj-n">Lo vendido hasta ayer, más el promedio por día hábil multiplicado por los días que quedan.${calib?` En blanco se corrige con lo que pasó en meses anteriores (× ${fAj.toLocaleString('es-AR',{maximumFractionDigits:3})}).`:''} Los sábados facturados suman.</p>${calib?`<div class="pj-seg"><button class="${modo==='aj'?'on':''}" id="pjAj">Corregida por historial</button><button class="${modo==='li'?'on':''}" id="pjLi">Sin corregir</button></div>`:''}`)}
</section>

<section class="pj-card"><h3><i>2</i>Impuestos de ${nom}: cómo cerraríamos</h3>
<div class="pj-cj">${[['Hasta hoy',k.iH,k.vA,k.compras],['Proyectado al cierre',k.iP,k.pA,k.comP]].map(([t,x,v,co])=>`<div class="pj-t ${x.iva>0?'r':'v'}"><div class="pj-th">IVA · ${t}</div>${row('IVA de las ventas <small>blanco '+MM(v)+'</small>',M(x.deb))}${row('IVA de las compras <small>compras '+MM(co)+'</small>','− '+M(x.cred))}${row('IVA del mes',M(x.mes),'tot')}${row('A favor de '+nomA,'− '+M(k.ld+k.si))}${row('Percepciones de IVA a favor <small>'+(k.rpAuto?'3% de las compras':'cargadas por vos')+'</small>','− '+M(x.rp))}<div class="pj-iv"><span>${x.iva>0?'A pagar':'A favor'}</span><b class="${x.iva>0?'mal':'bien'}">${M(Math.abs(x.iva))}</b></div></div>`).join('')}</div>
<p class="pj-n pj-sep">${hI?`${May(nomA)} cerró ${saldo(hI.res)}. `:''}${k.iP.iva>0?`El IVA de ${nom} se paga a mediados de ${nomS}. `:''}${k.comP>k.compras?'Las compras del cierre están estimadas al ritmo de '+nomA+'.':'Las compras proyectadas son las ya cargadas: si entra otra factura este mes, el IVA baja.'}</p>
<div class="pj-ts">${[['Ingresos Brutos',k.ibP,k.ibH,hB?-hB.fav:null,'16 de '+nomS],['Comercio e Industria',k.ci(k.pA),k.ci(k.vA),hC?hC.pagar:null,'22 de '+nomS],['Percepciones de clientes',k.perc,k.vA*k.rate,hP?hP.pag:null,k.percPag?'faltan '+MM(k.percFalta):'principios de '+nomS]].map(([t,q,h,a,f])=>`<div class="pj-t ${q>0?'r':'v'}"><div class="pj-th">${t}</div><span>${q>0?'a pagar':'a favor'}</span><b>${MM(Math.abs(q))}</b><div class="pj-mini"><span>Hoy</span><em>${sd(h)}</em><span>${May(nomA)}</span><em>${a==null?'—':sd(a)}</em></div><p>${q>0?'🗓️ '+f:'✓ no se paga'}</p></div>`).join('')}</div>
<div class="pj-tot"><span>Falta pagar en ${nomS}</span><b>${M(k.impT)}</b></div>
<div class="pj-ft">
${k.iibb>0?`<div>💚 <span><b>A tu favor en Ingresos Brutos:</b> ${MM(k.iibb)} de ${nomA}. Ya están descontadas.</span></div>`:''}
<div>🛒 <span><b>Compras del mes:</b> ${MM(k.compras)}${k.comP>k.compras?`, al cierre unas ${MM(k.comP)}`:''}${k.comA?` · ${May(nomA)}, unas ${MM(k.comA)}`:''}. Cada $ 1 M más de compras baja el IVA unos ${M(1e6*(IVA*k.kC/1.21+(k.rpAuto?RET/1.24:0)))}.</span></div></div>
${k.compras?'':'<p class="pj-av">⚠ Todavía no llegaron las compras del mes desde el flujo de caja, por eso el IVA da más alto de lo real.</p>'}
${det('it','Comparar con '+nomA+', número por número',`${tabla(['','Si cerráramos hoy','Al cierre',May(nomA),'Contra '+nomA,'Se paga'],[
['IVA',saldo(k.iH.iva),saldo(k.iP.iva),hI?saldo(hI.res):est.iva!=null?saldo(est.iva)+' <small>estimado</small>':'—',hI?dif(k.iP.iva-hI.res):'',k.iP.iva>0?'a mediados de '+nomS:'no se paga'],
['Percepciones de IVA que cobramos a clientes <small>'+(k.percPag?'ya pagaste '+M(k.percPag):'mes completo')+'</small>',M(k.vA*k.rate),`<b>${M(k.perc)}</b>`,hP?M(hP.pag):'—',hP?dif(k.perc-hP.pag):'',(k.percPag?'faltan '+M(k.percFalta)+' ':'')+'a principios de '+nomS],
['Comercio e Industria',M(k.ci(k.vA)),`<b>${M(k.ci(k.pA))}</b>`,hC?M(hC.pagar):'—',hC?dif(k.ci(k.pA)-hC.pagar):'','cerca del 22 de '+nomS],
['Ingresos Brutos <small>5% de la venta en blanco</small>',saldo(k.ibH),saldo(k.ibP),hB?saldo(-hB.fav):'—',hB?dif(k.ibP+hB.fav):'',k.ibP>0?'cerca del 16 de '+nomS:'no se paga'],
{c:'tot',f:['Falta pagar','',`<b>${M(k.impT)}</b>`,'','','en '+nomS]}])}<p class="pj-n">«Contra ${nomA}» es cuánto más o menos sale cada impuesto. Si en ${nomA} hubo saldo a favor y ahora da a pagar, se suman los dos: lo que hay que pagar más lo que ya no queda a favor.</p>`)}
${det('iva','Ver la cuenta del IVA',tabla(['','Si cerráramos hoy','Al cierre'],[['Venta en blanco, sin IVA',M(k.vA),M(k.pA)],['IVA de las ventas',M(k.iH.deb),M(k.iP.deb)],['Compras del mes con IVA <small>'+(k.desdeFlujo?'del flujo de caja':'cargadas por vos')+'</small>',M(k.compras),M(k.comP)],['IVA de las compras','− '+M(k.iH.cred),'− '+M(k.iP.cred)],['Saldo técnico a favor de '+nomA,'− '+M(k.si),'− '+M(k.si)],['Libre disponibilidad de '+nomA,'− '+M(k.ld),'− '+M(k.ld)],['Retenciones y percepciones sufridas <small>'+(k.rpAuto?'3% del neto de las compras':'cargadas por vos')+'</small>','− '+M(k.iH.rp),'− '+M(k.iP.rp)],{c:'tot',f:['Resultado',saldo(k.iH.iva),saldo(k.iP.iva)]}])+(k.aj?`<p class="pj-n">El IVA de ventas y de compras está corregido por historial (× ${calib.kDeb} y × ${calib.kCred}). Lo demo no genera IVA.</p>`:''))}
${hist?det('hist','Ver cómo cerraron los meses anteriores',`<div class="pj-eb">IVA</div>${tabla(['Mes','Débito','Crédito','A favor anterior','Ret./perc.','Resultado'],(hist.iva||[]).map(x=>[esc(x.p),M(x.deb),M(x.cred),M(x.ant),M(x.ret),saldo(x.res)]))}<div class="pj-eb">Ingresos Brutos Córdoba</div>${tabla(['Mes','Resultado','Nota'],(hist.iibb||[]).map(x=>[esc(x.p),saldo(-x.fav),esc(x.nota||'')]))}<div class="pj-eb">Comercio e Industria</div>${tabla(['Mes','Venta en blanco','Retenciones','A pagar','Vence'],(hist.ci||[]).map(x=>[esc(x.p),M(x.bi),M(x.ret),'<b>'+M(x.pagar)+'</b>',esc(x.vto)]))}<div class="pj-eb">Percepciones de IVA</div>${tabla(['Mes','Venta en blanco','Pagado','% de la venta'],(hist.perc||[]).map(x=>[esc(x.p),M(x.va),'<b>'+M(x.pag)+'</b>',(x.pag/x.va*100).toLocaleString('es-AR',{maximumFractionDigits:2})+'%']))}`):''}
</section>

<section class="pj-card"><h3><i>3</i>Cierre del mes: caja, cheques y cuentas corrientes</h3>
<div class="pj-cj"><div class="pj-t v"><div class="pj-th">Lo que tenemos</div>${PLATA.filter(([f])=>+base[f]).map(([f,l])=>row(l.replace(/ \(.*/,''),`<span class="${+base[f]<0?'mal':''}">${M(+base[f])}</span>`)).join('')}${row('Cuentas corrientes'+(cierreA?` <small>${nomA}: ${MM(cierreA.total)}</small>`:''),M(deuda))}${row('Total',M(k.dispo+deuda),'tot')}</div>
<div class="pj-t r"><div class="pj-th">Lo que hay que pagar</div>${venc>0?row('Vencido sin marcar pagado',`<span class="mal">${M(venc)}</span>`):''}${row('Resto de '+nom,M(k.pendMes-Math.min(venc,k.pendMes)))}${row('Impuestos de '+nom+' <small>en '+nomS+'</small>',M(k.impT))}${row('Total',M(k.pendMes+k.impT),'tot')}</div></div>
<div class="pj-res ${k.cierre<0?'n':'p'}"><span>${k.cierre<0?'Nos faltarían':'Nos quedarían'}${est.cierre!=null?` <small>${nomA}: ${M(est.cierre)}</small>`:''}</span><b>${M(Math.abs(k.cierre))}</b></div>
<p class="pj-n">Supone que se cobran todas las cuentas corrientes. Además, en ${nomS} vencen otros <b>${M(k.despues)}</b> que ya están en el flujo de caja.</p>
${det('plata',(viejo?'⚠ ':'✏️ ')+'Actualizar banco, efectivo y cheques'+(plataDe?' (del '+fc(plataDe)+')':k.dispo?' (son del 22/12)':''),`<div class="pj-form" id="pjPlata">${PLATA.map(([f,l])=>campo(f,l,base[f])).join('')}</div><p class="${viejo?'pj-av':'pj-n'}">${plataDe?(viejo?'⚠ ':'')+'Banco, efectivo y cheques son del '+fc(plataDe)+'. ':k.dispo?'⚠ Banco, efectivo y cheques son del 22/12, por eso este cierre no está al día. ':'⚠ Falta cargar banco, efectivo y cheques. '}Es lo único que la app todavía no puede leer sola. <span id="pjSave"></span></p>`)}</section>

<section class="pj-card"><h3><i>4</i>¿Alcanza la plata, semana por semana?</h3>
<p class="pj-res2 ${peor.queda>=0?'p':'n'}">${!k.cob?`Hay que juntar ${M(Math.max(aPagar-k.dispo,0))} de acá a fin de ${nomS}.`:peor.queda>=0?`Alcanza: cobrando como hasta ahora, siempre quedan al menos ${M(peor.queda)}.`:`No alcanza${llega?` hasta ${llega===S[S.length-1]?'fin de '+nomS:'la semana '+llega.t.toLowerCase()}`:''}: en el peor momento ${peor.t.startsWith('Esta')?'(esta semana)':'('+peor.t.toLowerCase()+')'} faltarían ${M(-peor.queda)}.`}</p>
<div class="pj-sm">${(mx=>S.map((s,i)=>`<div class="pj-s"><div><b>${s.t}</b><small>${s.l.length} ${s.l.length===1?'pago':'pagos'}</small></div><div class="pj-bs"><span><i class="n" style="width:${s.v/mx*100}%"></i>${MM(s.v)}</span>${k.cob&&s.n?`<span><i class="p" style="width:${s.n*k.cob/mx*100}%"></i>${MM(s.n*k.cob)}</span>`:''}</div><div class="pj-q ${(k.cob?s.queda:-1)<0?'mal':'bien'}"><small>${k.cob?(s.queda<0?'faltarían':'quedarían'):'acumulado'}</small><b>${MM(k.cob?Math.abs(s.queda):sum(S.slice(0,i+1).map(x=>x.v)))}</b></div></div>`).join(''))(Math.max(1,...S.map(s=>Math.max(s.v,s.n*k.cob)))*1.35)}</div><div class="pj-ley"><span><i style="background:#c8574b"></i>Vence</span>${k.cob?'<span><i style="background:#3a9c6b"></i>Se cobraría a este ritmo</span>':''}</div>
${venc>0?'<p class="pj-n">Si algo de lo vencido ya se pagó, marcalo en verde en el Excel del flujo y se descuenta solo.</p>':''}${k.cob?`<p class="pj-n">Cobranza estimada: ${M(k.cob)} por día hábil. Sale de la deuda con la que cerró ${nomA}, más lo vendido este mes con IVA, menos la deuda de hoy. Es un promedio y no una promesa de cobro.</p>`:''}
${det('pagos','Ver todos los pagos',tabla(['Fecha','Qué','Monto'],k.linea.map(x=>[fc(x.f),esc(x.t)+(x.e?' <small>estimado</small>':''),M(x.v)]))+`<p class="pj-n">Los estimados de ${nomS} son los impuestos de ${nom} y los gastos fijos que se pagaron este mes (sueldos, alquiler, 931 y otros), por el mismo monto.</p>`)}
</section>
<div class="pj-card">${det('corr','Corregir un dato de impuestos (opcional)',`<p class="pj-n">Dejá vacío lo que la app ya calcula sola.</p><div class="pj-form" id="pjForm">${CORR.map(([f,l])=>campo(f,l,inp[f])).join('')}</div>`)}</div>`;
    const b1=R.querySelector('#pjAj'),b2=R.querySelector('#pjLi');if(b1){b1.onclick=()=>{modo='aj';pintar()};b2.onclick=()=>{modo='li';pintar()}}
    R.querySelectorAll('details.pj-det').forEach(d=>d.addEventListener('toggle',()=>{d.open?abiertos.add(d.dataset.id):abiertos.delete(d.dataset.id)}));
    R.querySelectorAll('.pj-form input').forEach(i=>i.addEventListener('change',()=>{const v=num(i.value),f=i.dataset.k;
      if(PLATA.some(p=>p[0]===f)){if(base!==inp)PLATA.forEach(([p])=>{if(base[p]!=null)inp[p]=base[p]});inp.tsPlata=hoyI}
      if(v===null)delete inp[f];else inp[f]=v;guardar();if(base!==inp)return void verProyeccionLuego();pintar()}));
    return k;
  }
  const campo=(f,l,v)=>`<label>${l}<input data-k="${f}" inputmode="decimal" placeholder="—" value="${v!=null&&v!==''?nf.format(v):''}"></label>`;
  const verProyeccionLuego=()=>setTimeout(()=>{if(R.isConnected)window.verProyeccion(c)},1500); // primera carga del mes: guarda y vuelve a leer
  const k=pintar();
  // se mantiene al día sola: trae el Excel de deuda más nuevo y vuelve a leer todo cada 10 minutos (salvo que se esté escribiendo)
  const escribe=()=>R.contains(document.activeElement)&&document.activeElement.tagName==='INPUT';
  if(typeof deudaAlDia==='function')deudaAlDia().then(async()=>{const a=deuda;window._filasDeuda=null;await leerDeuda();if(a!==deuda&&R.isConnected&&!escribe())pintar()}).catch(()=>{});
  const cada=setInterval(()=>{if(!R.isConnected)return clearInterval(cada);if(!escribe()&&!abiertos.size&&!document.hidden){clearInterval(cada);window.verProyeccion(c)}},6e5);
  // deja guardado cómo venía el mes: el mes que viene lo usa para comparar y para arrastrar el saldo de IVA
  const e={iva:Math.round(k.iP.iva),iibb:Math.round(k.ibP),perc:Math.round(k.perc),ci:Math.round(k.ci(k.pA)),cierre:Math.round(k.cierre),compras:Math.round(k.comP),f:hoyI};
  if(esJefa()&&JSON.stringify(inp.est)!==JSON.stringify(e)){inp.est=e;sb.from('cob_config').upsert({clave:'PROY_'+mes,valor:JSON.stringify(inp)}).then(()=>{},()=>{})}
};
})();
