// Proyección de ventas y cierre del mes. Ventas: API de Chess (chess_ventas_dia). Pagos: flujo de caja (FLUJO_PENDIENTES).
// Lo que carga Victoria (disponibilidades, compras, saldos de IVA) se guarda en cob_config, clave PROY_<AAAA-MM>.
(function(){
const IVA=0.21;
const FER=new Set(["2026-11-23","2026-12-08","2026-12-25","2027-01-01","2027-02-08","2027-02-09","2027-03-24","2027-03-25","2027-03-26","2027-04-02","2027-05-01","2027-05-25","2027-06-20","2027-07-09","2027-12-08","2027-12-25"]);
const nf=new Intl.NumberFormat('es-AR',{maximumFractionDigits:0});
const M=n=>(n<0?'−':'')+'$ '+nf.format(Math.abs(Math.round(n)));
const MM=n=>(n<0?'−':'')+'$ '+(Math.abs(n)/1e6).toLocaleString('es-AR',{minimumFractionDigits:1,maximumFractionDigits:1})+' M';
const pad=n=>String(n).padStart(2,'0');
const iso=d=>d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());
const esc=s=>String(s==null?'':s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const sum=a=>a.reduce((s,x)=>s+x,0);
const MESES=['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];
const CAMPOS=[['banco','$ en banco'],['fci','FCI'],['adelanto','Adelanto Nestlé'],['efectivo','Efectivo'],['cheques','Cheques / e-cheq'],['ctasctes','Cuentas corrientes (a cobrar) · vacío = la deuda de Chess'],['compras','Compras del mes con IVA · vacío = las facturas del flujo de caja'],['saldoIva','IVA · saldo técnico a favor anterior'],['libreDisp','IVA · libre disponibilidad anterior'],['retPerc','IVA · retenciones y percepciones sufridas'],['iibbFavor','IIBB Córdoba · saldo a favor de la última DDJJ']];
function num(s){s=String(s||'').trim();if(!s)return null;s=s.replace(/\$|\s/g,'').replace(/−/g,'-');if(/,\d{1,2}$/.test(s))s=s.replace(/\./g,'').replace(',','.');else s=s.replace(/[.,](?=\d{3}(\D|$))/g,'');const n=Number(s);return isFinite(n)?n:null}
const row=(k,v,cls)=>`<div class="pj-row ${cls||''}"><span>${k}</span><b>${v}</b></div>`;

window.verProyeccion=async function(c){
  const R=document.createElement('div');R.className='pj';R.innerHTML='<p class="pj-n">Cargando ventas de Chess…</p>';c.replaceChildren(R);
  document.getElementById('app')?.classList.add('ancho');
  const hoy=new Date();hoy.setHours(0,0,0,0);
  const mes=hoy.getFullYear()+'-'+pad(hoy.getMonth()+1);
  const y=hoy.getFullYear(),m=hoy.getMonth();
  const [rv,rc,rf,ri,rh]=await Promise.all([
    sb.from('chess_ventas_dia').select('fecha,empresa,neto,final').gte('fecha',mes+'-01').lte('fecha',finMes(mes)),
    sb.from('cob_config').select('valor').eq('clave','PROY_CALIB').maybeSingle(),
    sb.from('cob_config').select('valor').eq('clave','FLUJO_PENDIENTES').maybeSingle(),
    sb.from('cob_config').select('valor').eq('clave','PROY_'+mes).maybeSingle(),
    sb.from('cob_config').select('valor').eq('clave','PROY_HIST').maybeSingle()]);
  if(!R.isConnected)return;
  if(rv.error||!(rv.data||[]).length){R.innerHTML='<p class="pj-n">Todavía no hay ventas de este mes en Supabase (falta correr el SQL de ventas de Chess).</p>';return}
  let calib=null,flujo=null,inp={};
  try{calib=JSON.parse(rc.data.valor)}catch(_){}
  try{flujo=JSON.parse(rf.data.valor)}catch(_){}
  try{inp=JSON.parse(ri.data.valor)||{}}catch(_){}
  let hist=null;try{hist=JSON.parse(rh.data.valor)}catch(_){}
  let deuda=0;try{deuda=sum((await filasDeuda()).map(r=>+r.s||0))}catch(_){}
  // ventas por día
  const A={},B={};
  rv.data.forEach(x=>{if(x.empresa===1)A[x.fecha]=(+x.neto||0);else if(x.empresa===2)B[x.fecha]=(+x.final||0)});
  const dias=[];for(let d=new Date(y,m,1);d.getMonth()===m;d.setDate(d.getDate()+1)){const w=d.getDay();if(w>=1&&w<=5&&!FER.has(iso(d)))dias.push(iso(d))}
  const hoyI=iso(hoy),cerr=dias.filter(d=>d<hoyI),curso=dias.includes(hoyI)?hoyI:null,rest=dias.length-cerr.length;
  let modo='aj';
  const frac=cerr.length/dias.length,q=Math.min(3,Math.floor(frac*4));
  const fAj=calib&&calib.fA?calib.fA[q]:1;
  function calc(){
    const acA=sum(cerr.map(d=>A[d]||0)),acB=sum(cerr.map(d=>B[d]||0)),pA0=cerr.length?acA+acA/cerr.length*rest:0,pB=cerr.length?acB+acB/cerr.length*rest:0;
    const aj=modo==='aj'&&calib&&rest>0,pA=aj?pA0*fAj:pA0;
    const kD=aj?calib.kDeb:1,kC=aj?calib.kCred:1,rate=aj?calib.rate:0.03;
    const ci=bi=>{const F=bi*0.007*1.05;return F*1.5+39507},imp=(flujo&&flujo.impuestos)||[];
    const cFlujo=flujo&&flujo.compras?sum(flujo.compras.filter(x=>String(x.fecha).startsWith(mes)).map(x=>+x.monto||0)):0,compras=inp.compras!=null&&inp.compras!==''?+inp.compras:cFlujo;
    const deb=pA*IVA*kD,cred=compras/1.21*IVA*kC,si=+inp.saldoIva||0,ld=+inp.libreDisp||0,rp=+inp.retPerc||0;
    const st=deb-cred-si,iva=st>0?st-ld-rp:st,perc=pA*rate;
    const vA=acA+(curso?(A[curso]||0):0),vB=acB+(curso?(B[curso]||0):0),debH=vA*IVA*kD,stH=debH-cred-si,ivaH=stH>0?stH-ld-rp:stH;
    const pend=flujo?sum((flujo.pendientes||[]).filter(x=>String(x.fecha).startsWith(mes)).map(x=>+x.monto||0)):0;
    const dispo=['banco','fci','adelanto','efectivo','cheques'].reduce((s,k)=>s+(+inp[k]||0),0);
    const cc=inp.ctasctes!=null&&inp.ctasctes!==''?+inp.ctasctes:deuda;
    return {ci,imp,vA,vB,debH,stH,ivaH,st,si,ld,rp,kD,kC,cred,compras,desdeFlujo:!(inp.compras!=null&&inp.compras!==''),acA,acB,pA0,pA,pB,pT:pA+pB,aj,deb,cred,iva,perc,rate,pend,dispo,cc,cierre:dispo+cc-pend-Math.max(iva,0)-perc,promA:cerr.length?acA/cerr.length:0,promB:cerr.length?acB/cerr.length:0,hoyA:curso?(A[curso]||0):0,hoyB:curso?(B[curso]||0):0};
  }
  let t=null;
  function guardar(){clearTimeout(t);const s=R.querySelector('#pjSave');if(s)s.textContent='Guardando…';t=setTimeout(async()=>{const r=await sb.from('cob_config').upsert({clave:'PROY_'+mes,valor:JSON.stringify(inp)});const s2=R.querySelector('#pjSave');if(s2)s2.textContent=r.error?'No se pudo guardar':'Guardado'},800)}
  function graf(k){
    const W=560,H=250,L=52,T=14,Bm=28,Rr=12,pw=W-L-Rr,ph=H-T-Bm,n=dias.length;
    const diario=dias.map(d=>(A[d]||0)+(B[d]||0));let acc=0;const real=cerr.map(d=>{acc+=(A[d]||0)+(B[d]||0);return acc});
    const vamos=acc+(k.hoyA+k.hoyB),ix=curso?dias.indexOf(curso):real.length-1;
    const prom=k.promA+k.promB,proj=[real[real.length-1]||0];for(let i=real.length;i<n;i++)proj.push(proj[proj.length-1]+prom);
    const mx=Math.max(k.pT,vamos,1)*1.05,x=i=>L+pw*(i/Math.max(n-1,1)),yy=v=>T+ph*(1-v/mx);
    let s='';for(let i=0;i<=4;i++){const v=mx*i/4,yv=T+ph*(1-i/4);s+=`<line x1="${L}" x2="${W-Rr}" y1="${yv}" y2="${yv}" stroke="#e2e6ee"/><text x="${L-6}" y="${yv+4}" text-anchor="end" font-size="11" fill="#6b7790">${(v/1e6).toFixed(0)}${i===4?' M':''}</text>`}
    dias.forEach((d,i)=>{if(i%2===0||i===n-1)s+=`<text x="${x(i)}" y="${H-8}" text-anchor="middle" font-size="10" fill="#6b7790">${d.slice(8)}</text>`});
    if(real.length){s+=`<path d="M${x(real.length-1)},${yy(proj[0])} ${proj.map((v,j)=>`L${x(real.length-1+j)},${yy(v)}`).join(' ')}" fill="none" stroke="#2563eb" stroke-width="2" stroke-dasharray="5 4" opacity=".7"/>`;
      s+=`<path d="${real.map((v,i)=>`${i?'L':'M'}${x(i)},${yy(v)}`).join(' ')}" fill="none" stroke="#2563eb" stroke-width="2.2"/>`;
      s+=`<text x="${x(n-1)-4}" y="${yy(proj[proj.length-1])-8}" text-anchor="end" font-size="11" fill="#16233f">Proyección ${MM(k.pT)}</text>`}
    if(vamos>0&&ix>=0){s+=`<line x1="${L}" x2="${x(ix)}" y1="${yy(vamos)}" y2="${yy(vamos)}" stroke="#1e7f4f" stroke-dasharray="3 3"/><circle cx="${x(ix)}" cy="${yy(vamos)}" r="5" fill="#1e7f4f" stroke="#fff" stroke-width="2"/><text x="${L+4}" y="${yy(vamos)-6}" font-size="12" font-weight="700" fill="#1e7f4f">Vamos ${MM(vamos)}</text>`}
    const dmax=Math.max(...dias.map(d=>A[d]||0),1)*1.1,bw=pw/n;let b='';
    for(let i=0;i<5;i++){const v=dmax*i/4,yv=T+ph*(1-i/4);b+=`<line x1="${L}" x2="${W-Rr}" y1="${yv}" y2="${yv}" stroke="#e2e6ee"/><text x="${L-6}" y="${yv+4}" text-anchor="end" font-size="11" fill="#6b7790">${(v/1e6).toFixed(0)}</text>`}
    dias.forEach((d,i)=>{const v=A[d]||0;if(d>hoyI)return;const h=ph*v/dmax;b+=`<rect x="${L+bw*i+bw*.15}" y="${T+ph-h}" width="${bw*.7}" height="${h}" rx="2" fill="#2563eb" ${d===curso?'opacity=".35"':''}><title>${d}: ${M(v)}</title></rect><text x="${L+bw*i+bw/2}" y="${H-8}" text-anchor="middle" font-size="10" fill="#6b7790">${d.slice(8)}</text>`});
    if(k.promA)b+=`<line x1="${L}" x2="${W-Rr}" y1="${T+ph*(1-k.promA/dmax)}" y2="${T+ph*(1-k.promA/dmax)}" stroke="#16233f" stroke-dasharray="4 3"/>`;
    return [s,b];
  }
  function pintar(){
    const k=calc(),mesN=MESES[m][0].toUpperCase()+MESES[m].slice(1)+' '+y,[g1,g2]=graf(k);
    const pctB=k.pT?k.pB/k.pT:0;
    const fl=flujo&&(flujo.pendientes||[]).filter(x=>x.monto&&String(x.fecha).startsWith(mes)); // el flujo también trae el mes que viene
    const wf=[['Disponibilidades',k.dispo],['Cuentas corrientes',k.cc],['Pagos pendientes',-k.pend],['IVA estimado',-Math.max(k.iva,0)],['Percepciones',-k.perc]];
    let run=0,lo=0,hi=0;const pts=wf.map(([n,v])=>{const a=run;run+=v;lo=Math.min(lo,a,run);hi=Math.max(hi,a,run);return[n,v,a,run]});const sp=(hi-lo)||1,X=v=>(v-lo)/sp*100;
    const ant=1;
    const T=(cab,filas)=>`<div class="pj-tw"><table><thead><tr>${cab.map((c,i)=>`<th>${c}</th>`).join('')}</tr></thead><tbody>${filas.map(f=>`<tr>${f.map(x=>`<td>${x}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
    const H=hist?`<div class="pj-card"><h3>Cómo cerramos los meses anteriores</h3>
<div class="pj-eb">IVA · DDJJ presentadas</div>${T(['Mes','Débito','Crédito','A favor anterior','Ret./perc. sufridas','Resultado'],(hist.iva||[]).map(x=>[x.p.replace(' 2026','')+' <small>pres. '+x.pres+'</small>',M(x.deb),M(x.cred),M(x.ant),M(x.ret),'<b class="'+(x.res>0?'mal':'bien')+'">'+(x.res>0?'a pagar ':'a favor ')+M(Math.abs(x.res))+'</b>']))}
<div class="pj-eb" style="margin-top:14px">Ingresos Brutos Córdoba</div>${T(['Mes','Saldo a favor','Nota'],(hist.iibb||[]).map(x=>[x.p,'<b class="bien">'+M(x.fav)+'</b>',x.nota||'']))}
<div class="pj-eb" style="margin-top:14px">Comercio e Industria (Municipalidad)</div>${T(['Mes','Venta A (base)','Retenciones a favor','Pagado / a pagar','Vence'],(hist.ci||[]).map(x=>[x.p,M(x.bi),M(x.ret),'<b>'+M(x.pagar)+'</b>',x.vto]))}
<div class="pj-eb" style="margin-top:14px">Percepciones de IVA (SICORE, 1ra + 2da quincena)</div>${T(['Mes','Venta A','Pagado','% de la venta A'],(hist.perc||[]).map(x=>[x.p,M(x.va),'<b>'+M(x.pag)+'</b>',(x.pag/x.va*100).toLocaleString('es-AR',{maximumFractionDigits:2})+' %']))}
</div>`:'';
    R.innerHTML=`
<div class="pj-top"><div><div class="pj-eb">Proyección de cierre</div><h2>${mesN}</h2></div>
<div class="pj-chips"><span>Ventas de Chess al <b>${cerr.length?cerr[cerr.length-1].split('-').reverse().slice(0,2).join('/'):'—'}</b></span><span>Días cerrados <b>${cerr.length}</b> de <b>${dias.length}</b> hábiles</span><span>Flujo de caja al <b>${flujo&&flujo.generado?String(flujo.generado).slice(0,10).split('-').reverse().join('/'):'—'}</b></span></div></div>
<div class="pj-dias">${dias.map(d=>`<i class="${cerr.includes(d)?'ok':d===curso?'cu':''}" title="${d}">${d.slice(8)}</i>`).join('')}</div>
<div class="pj-seg"><button class="${k.aj?'on':''}" id="pjAj" ${calib?'':'disabled'}>Ajustada por historial</button><button class="${k.aj?'':'on'}" id="pjLi">Fórmula original</button></div>
<div class="pj-card"><h3>Ventas del mes · vamos y proyección</h3><div class="pj-tw"><table><thead><tr><th></th><th>Vamos (con lo de hoy)</th><th>Hoy solo</th><th>Proyección al cierre</th><th>Falta</th></tr></thead><tbody>
<tr><td><i class="dot" style="background:#2563eb"></i> Blanco · Canal A <small>(neto sin IVA)</small></td><td>${M(k.vA)}</td><td>${M(k.hoyA)}</td><td><b>${M(k.pA)}</b></td><td>${M(Math.max(k.pA-k.vA,0))}</td></tr>
<tr><td><i class="dot" style="background:#c27313"></i> Demo · Canal B <small>(con IVA)</small></td><td>${M(k.vB)}</td><td>${M(k.hoyB)}</td><td><b>${M(k.pB)}</b></td><td>${M(Math.max(k.pB-k.vB,0))}</td></tr>
<tr class="tot"><td>Total</td><td>${M(k.vA+k.vB)}</td><td>${M(k.hoyA+k.hoyB)}</td><td><b>${M(k.pT)}</b></td><td>${M(Math.max(k.pT-k.vA-k.vB,0))}</td></tr></tbody></table></div></div>
<div class="pj-card iva"><h3>IVA · cómo cerramos</h3>
<div class="pj-ivah"><div><span>A favor del período anterior</span><b>${M(k.si+k.ld)}</b><small>técnico ${M(k.si)} + libre disponibilidad ${M(k.ld)}</small></div><div><span>Vamos (hoy)</span><b class="${k.ivaH>0?'mal':'bien'}">${k.ivaH>0?'a pagar ':'a favor '}${M(Math.abs(k.ivaH))}</b></div><div><span>Cerraríamos con</span><b class="${k.iva>0?'mal':'bien'}">${k.iva>0?'a pagar ':'a favor '}${M(Math.abs(k.iva))}</b></div></div>
<div class="pj-tw"><table><thead><tr><th></th><th>Hoy (vamos)</th><th>Proyectado al cierre</th></tr></thead><tbody>
<tr><td>Venta A neta (sin IVA)</td><td>${M(k.vA)}</td><td>${M(k.pA)}</td></tr>
<tr><td>IVA débito (× 21%${k.aj?' × '+calib.kDeb:''})</td><td>${M(k.debH)}</td><td>${M(k.deb)}</td></tr>
<tr><td>Compras del mes ${k.desdeFlujo?'(flujo de caja) ':''}con IVA</td><td>${M(k.compras)}</td><td>${M(k.compras)}</td></tr>
<tr><td>IVA crédito (÷ 1,21 × 21%${k.aj?' × '+calib.kCred:''})</td><td>− ${M(k.cred)}</td><td>− ${M(k.cred)}</td></tr>
<tr><td>Saldo técnico a favor del período anterior</td><td>− ${M(k.si)}</td><td>− ${M(k.si)}</td></tr>
<tr class="tot"><td>Saldo técnico ${k.st>=0?'a favor de ARCA':'a nuestro favor'}</td><td>${M(Math.abs(k.stH))}</td><td>${M(Math.abs(k.st))}</td></tr>
<tr><td>Libre disponibilidad anterior</td><td>− ${M(k.ld)}</td><td>− ${M(k.ld)}</td></tr>
<tr><td>Retenciones y percepciones sufridas</td><td>− ${M(k.rp)}</td><td>− ${M(k.rp)}</td></tr>
<tr class="tot"><td>IVA a pagar / a favor</td><td class="${k.ivaH>0?'mal':'bien'}">${k.ivaH>0?'a pagar ':'a favor '}${M(Math.abs(k.ivaH))}</td><td class="${k.iva>0?'mal':'bien'}">${k.iva>0?'a pagar ':'a favor '}${M(Math.abs(k.iva))}</td></tr></tbody></table></div>
<p class="pj-n">Percepciones proyectadas (${(k.rate*100).toLocaleString('es-AR',{maximumFractionDigits:2})} % de la venta A): ${M(k.perc)}. El Canal B no genera IVA. Los saldos del período anterior los cargás abajo.</p></div>
<div class="pj-card"><h3>Otros impuestos · IIBB, Comercio e Industria y percepciones</h3><div class="pj-2" style="gap:18px">
<div><div class="pj-eb">IIBB Córdoba</div>${row('Saldo a favor (última DDJJ'+(hist&&hist.iibb&&hist.iibb.length&&!(inp.iibbFavor!=null&&inp.iibbFavor!=='')?': '+hist.iibb[hist.iibb.length-1].p.split(' ')[0].toLowerCase():'')+')',inp.iibbFavor!=null&&inp.iibbFavor!==''?M(+inp.iibbFavor):hist&&hist.iibb&&hist.iibb.length?M(hist.iibb[hist.iibb.length-1].fav):'cargalo abajo','tot')}<p class="pj-n">Se traslada a la DDJJ del mes siguiente. En diciembre retenciones, percepciones y recaudaciones bancarias están en 0 %, así que este saldo no debería bajar.</p></div>
<div><div class="pj-eb">Comercio e Industria (Municipalidad)</div>${k.imp.filter(x=>/COMERCIO/i.test(x.concepto)).map(x=>row('DDJJ de '+MESES[(m+11)%12]+' · vence '+x.fecha.split('-').reverse().slice(0,2).join('/')+' <small>'+(x.estado==='pagado'?'pagado':'a pagar')+'</small>',M(x.monto))).join('')}${row('Diciembre · vamos (BI = venta A de hoy)',M(k.ci(k.vA)))}${row('Diciembre · proyectado al cierre',M(k.ci(k.pA)),'tot')}<p class="pj-n">Se paga en enero (vence 22/01). Cálculo: venta A × 0,7 % + 5 % adicional, × 1,5 + tasa de desarrollo económico. Desde noviembre sos Gran Contribuyente: Nestlé ya no percibe el 0,6 % en las facturas, por eso la DDJJ es más alta. Ya pagaste los anticipos 2027 (26/11): $ 672.451 para enero y $ 672.451 para febrero; el contador los descuenta de esas DDJJ.</p></div></div>
<div class="pj-eb" style="margin-top:14px">Percepciones de IVA (SICORE, por quincena)</div>${k.imp.filter(x=>/Percepc/i.test(x.concepto)).map(x=>row('Pagado '+x.fecha.split('-').reverse().slice(0,2).join('/')+' · '+(+x.fecha.slice(8)>=15?'1ra quincena de '+MESES[m]:'2da quincena de '+MESES[(m+11)%12]),M(x.monto))).join('')}${row('Proyectadas de '+MESES[m]+' ('+(k.rate*100).toLocaleString('es-AR',{maximumFractionDigits:2})+' % de la venta A)',M(k.perc),'tot')}${row('Falta pagar (2da quincena, se paga a principios de '+MESES[(m+1)%12]+')',M(Math.max(k.perc-sum(k.imp.filter(x=>/Percepc/i.test(x.concepto)&&+x.fecha.slice(8)>=15).map(x=>x.monto)),0)))}</div>
${H}
<div class="pj-3">
<div class="pj-card a"><div class="pj-eb">Canal A · blanco, neto sin IVA</div><div class="pj-big">${M(k.pA)}</div>${row('Acumulado días cerrados',M(k.acA))}${row('Promedio diario',M(k.promA))}${row('Días hábiles restantes',rest)}${row('Facturado hoy (parcial)',M(k.hoyA))}${k.aj?`<p class="pj-n">Ajustada × ${fAj.toLocaleString('es-AR',{maximumFractionDigits:3})}. Fórmula original: ${M(k.pA0)}.</p>`:''}</div>
<div class="pj-card b"><div class="pj-eb">Canal B · demo, con IVA</div><div class="pj-big">${M(k.pB)}</div>${row('Acumulado con IVA',M(k.acB))}${row('Promedio diario',M(k.promB))}${row('Días hábiles restantes',rest)}${row('Facturado hoy (parcial)',M(k.hoyB))}</div>
<div class="pj-card"><div class="pj-eb">Total · A + B</div><div class="pj-big">${M(k.pT)}</div><div class="pj-split"><i style="width:${(1-pctB)*100}%;background:#2563eb"></i><i style="width:${pctB*100}%;background:#c27313"></i></div>${row('% Canal B',(pctB*100).toLocaleString('es-AR',{maximumFractionDigits:1})+' %')}${row('Promedio diario total',M(k.promA+k.promB))}${row('Ventas brutas c/IVA',M(k.pA*1.21+k.pB))}</div></div>
<div class="pj-2"><div class="pj-card"><h3>Venta acumulada vs. proyección</h3><p class="pj-n" style="margin:0 0 6px">Vamos vendidos (A + B, con lo de hoy): <b>${M(k.acA+k.acB+k.hoyA+k.hoyB)}</b> · proyección al cierre: <b>${M(k.pT)}</b> · falta <b>${M(Math.max(k.pT-(k.acA+k.acB+k.hoyA+k.hoyB),0))}</b></p><svg viewBox="0 0 560 250" class="pj-svg">${g1}</svg></div><div class="pj-card"><h3>Venta neta diaria · Canal A</h3><svg viewBox="0 0 560 250" class="pj-svg">${g2}</svg></div></div>
<div class="pj-2"><div class="pj-card"><h3>Pagos pendientes del mes</h3>${fl&&fl.length?fl.map(x=>row(esc(x.concepto)+' <small>'+x.fecha.split('-').reverse().slice(0,2).join('/')+'</small>',M(x.monto))).join('')+row('Total pendiente',M(k.pend),'tot'):'<p class="pj-n">Todavía no hay pagos del flujo de caja cargados.</p>'}</div></div>
<div class="pj-card"><h3>Disponibilidades y datos que cargás vos <span id="pjSave" class="pj-n"></span></h3><div class="pj-form" id="pjForm">${CAMPOS.map(([f,l])=>`<label>${l}<input data-k="${f}" inputmode="decimal" placeholder="${f==='ctasctes'?nf.format(deuda):'0'}" value="${inp[f]!=null&&inp[f]!==''?nf.format(inp[f]):''}"></label>`).join('')}</div></div>
<div class="pj-card"><h3>Cómo cierra el mes</h3>${pts.map(([n,v,a,b])=>`<div class="pj-wf"><span>${n}</span><div class="pj-bar"><i class="${v>=0?'p':'n'}" style="left:${X(Math.min(a,b))}%;width:${Math.max(Math.abs(X(b)-X(a)),.4)}%"></i></div><b>${v>=0?'+ ':''}${M(v)}</b></div>`).join('')}<div class="pj-res ${k.cierre>=0?'p':'n'}"><span>Resultado del mes</span><b>${M(k.cierre)}</b></div></div>`;
    R.querySelector('#pjAj').onclick=()=>{modo='aj';pintar()};R.querySelector('#pjLi').onclick=()=>{modo='li';pintar()};
    R.querySelectorAll('#pjForm input').forEach(i=>{i.addEventListener('change',()=>{const v=num(i.value);if(v===null)delete inp[i.dataset.k];else inp[i.dataset.k]=v;guardar();pintar()})});
  }
  pintar();
};
})();
