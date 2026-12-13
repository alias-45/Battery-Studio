(function(){
'use strict';
const $=s=>document.querySelector(s), $$=s=>Array.from(document.querySelectorAll(s));
const fmt=(n,d=0)=>Number(n).toLocaleString('en-IN',{minimumFractionDigits:d,maximumFractionDigits:d});
const rs=n=>'₹'+fmt(n);
const clamp=(x,a,b)=>Math.min(b,Math.max(a,x));

/* ---------------- component catalogue ---------------- */
const ECM20=[[0,2.5,14.85,2.97,1100,4.13,12000,-.35],[.05,2.98,12.15,2.43,1250,3.38,14500,-.22],[.1,3.12,10.62,2.12,1350,2.95,16000,-.14],[.2,3.215,9.45,1.89,1450,2.63,17200,-.05],[.3,3.255,9.18,1.84,1480,2.55,17800,.02],[.4,3.275,9,1.8,1500,2.5,18000,.05],[.5,3.285,9,1.8,1500,2.5,18000,.06],[.6,3.295,9,1.8,1500,2.5,18000,.04],[.7,3.31,9.09,1.82,1490,2.53,17900,.01],[.8,3.325,9.27,1.85,1460,2.58,17500,-.02],[.9,3.34,9.72,1.94,1400,2.7,16500,-.04],[.95,3.385,10.35,2.07,1320,2.88,15000,-.06],[1,3.65,11.25,2.25,1200,3.13,13500,-.08]];
const ecm=(cell,s,i)=>ocvOf({ocv:cell.ecm.map(x=>[x[0],x[i]])},s);
const CELLS={
  lfp20:{name:'LFP 20 Ah (reference)',sub:'3.2 V · 20 Ah',chem:'LiFePO4',V:3.2,Ah:20,m:0.45,cost:700,R:0.009,vmin:2.5,vmax:3.65,chg:0.5,dis:2,d:4.0,h:12,cyc:3000,ecm:ECM20,ocv:ECM20.map(x=>[x[0]*100,x[1]])},
  lfp32650:{name:'LFP 32650',sub:'3.2 V · 6 Ah',chem:'LiFePO4',V:3.2,Ah:6,m:0.105,cost:220,R:0.030,vmin:2.5,vmax:3.65,chg:0.5,dis:2,d:3.2,h:7.0,cyc:3000,
    ocv:[[0,2.8],[5,3.05],[10,3.18],[20,3.24],[30,3.26],[50,3.29],[70,3.32],[90,3.34],[95,3.38],[100,3.5]]},
  lfp26650:{name:'LFP 26650',sub:'3.2 V · 3.3 Ah',chem:'LiFePO4',V:3.2,Ah:3.3,m:0.078,cost:130,R:0.018,vmin:2.5,vmax:3.65,chg:0.5,dis:2,d:2.6,h:6.5,cyc:2500,
    ocv:[[0,2.8],[5,3.05],[10,3.18],[20,3.24],[30,3.26],[50,3.29],[70,3.32],[90,3.34],[95,3.38],[100,3.5]]},
  nmc21700:{name:'NMC 21700',sub:'3.6 V · 5 Ah',chem:'Li-NMC',V:3.6,Ah:5,m:0.07,cost:190,R:0.022,vmin:2.8,vmax:4.2,chg:0.5,dis:2,d:2.1,h:7.0,cyc:1000,
    ocv:[[0,3.0],[10,3.35],[20,3.5],[40,3.62],[60,3.78],[80,3.98],[100,4.15]]}
};
/* Deck assumptions */
const KD=0.75,ETA_CC=0.95,ETA_CH=0.98,ETA_D=0.95,RTH=0.40,CRATE=0.3;
const ETA_INV=0.90,loadW=c=>c.P+(c.Pac||0)/ETA_INV;
const BMS={none:{name:'No BMS',cost:0,m:0,ps:0,sub:'unprotected'},basic:{name:'Basic BMS',cost:350,m:0.05,ps:0.15,sub:'4S 20 A'},smart:{name:'Smart BMS',cost:500,m:0.06,ps:0.3,sub:'50 A · balancing + thermal cut-off'}};
const ENCL={none:{name:'Open frame',cost:0,m:0,abs:0.8,gmul:1.0,sub:'no enclosure'},plastic:{name:'ABS Enclosure',cost:350,m:0.35,abs:0.4,gmul:0.6,sub:'light, insulating'},alu:{name:'Aluminium Case',cost:600,m:0.55,abs:0.3,gmul:1.05,sub:'conducts heat out'}};
const CONN={nickel:{name:'Nickel Strip',cost:80,pc:15,m:0.05,pm:0.01,rc:0.0008,sub:'₹15 / cell + ₹80'},copper:{name:'Copper Busbar',cost:150,pc:30,m:0.08,pm:0.02,rc:0.0003,sub:'₹30 / cell + ₹150'}};
const SINK={cost:150,m:0.18,G:0.9}, FAN={cost:250,m:0.06,G:2.2,P:3};

function parts(c){
  const cell=CELLS[c.cell],N=c.Ns*c.Np,b=BMS[c.bms],e=ENCL[c.encl],k=CONN[c.conn];
  const br={cells:N*cell.cost,bms:b.cost,cooling:(c.sink?SINK.cost:0)+(c.fan?FAN.cost:0),encl:e.cost,conn:k.cost+k.pc*N,circ:Math.round((c.hasFuse?20+0.8*c.fuse:0)+(c.hasShunt?60:0)+(c.hasCap?Math.round(22+6*c.cbus):0)+((c.bal&&c.bms!=='none')?5*c.Ns:0))};
  const mass=N*cell.m+b.m+e.m+k.m+k.pm*N+(c.sink?SINK.m:0)+(c.fan?FAN.m:0)+0.08;
  return {br,cost:br.cells+br.bms+br.cooling+br.encl+br.conn+br.circ,mass,cell,b,e,k,N};
}
function ocvOf(cell,soc){const t=cell.ocv;if(soc<=t[0][0])return t[0][1];for(let i=1;i<t.length;i++){if(soc<=t[i][0]){const a=t[i-1],b=t[i];return a[1]+(b[1]-a[1])*(soc-a[0])/(b[0]-a[0]);}}return t[t.length-1][1];}
function geom(c){const cell=CELLS[c.cell],sp=(cell.d+0.35)*0.01,L=c.Ns*sp,W=c.Np*sp,H=cell.h*0.01;return {L,W,H,As:2*(L*W+L*H+W*H),Asun:L*W};}
const tamb=(h,c)=>c.Tamb-4+4*Math.sin(2*Math.PI*(h-9)/24);
const inWin=(h,s,len)=>((h-s+24)%24)<len;

/* ---------------- SAM solar profile import ---------------- */
let SAM_SOLAR=null; // {profiles:[{name,values:[8760 kW]}], source, day, selectedCol, eff}
const solarModeEl=$('#solarMode'),solarCsvEl=$('#samSolarCsv'),solarDayEl=$('#samSolarDay'),solarColEl=$('#samSolarCol'),solarEffEl=$('#samChgEff'),solarMsgEl=$('#samSolarMsg'),pvScaleEl=$('#samPvScale'),seqEl=$('#samSeq'),seqDaysEl=$('#samSeqDays'),viewDayEl=$('#samViewDay');
const solarSummaryEl=$('#samSolarSummary');
function samCsvRows(text){const rows=[];let row=[],field='',q=false;for(let i=0;i<text.length;i++){const ch=text[i];if(ch==='"'){if(q&&text[i+1]==='"'){field+='"';i++;}else q=!q;}else if(ch===','&&!q){row.push(field);field='';}else if((ch==='\n'||ch==='\r')&&!q){if(ch==='\r'&&text[i+1]==='\n')i++;row.push(field);if(row.some(x=>String(x).trim()))rows.push(row);row=[];field='';}else field+=ch;}if(field.length||row.length){row.push(field);if(row.some(x=>String(x).trim()))rows.push(row);}return rows;}
function parseSAMPowerCsv(text){const rows=samCsvRows(text);let h=-1;for(let i=0;i<Math.min(rows.length,100);i++){const r=rows[i].map(x=>String(x).trim().toLowerCase());if(r.some(x=>x.includes('system power generated')||x.includes('ac power')||x.includes('power generated'))){h=i;break;}}if(h<0)throw new Error('Could not locate a SAM power-output header row. Export hourly AC power (kW) as CSV.');const headers=rows[h].map(x=>String(x).trim());const candidates=[];headers.forEach((x,j)=>{if(/system power generated|ac power|power generated/i.test(x))candidates.push(j);});if(!candidates.length)throw new Error('No recognized AC generation column found.');const data=rows.slice(h+1).filter(r=>r.length>headers.length/2);const profiles=candidates.map(j=>{let vals=data.map(r=>{const raw=String(r[j]??'').trim().replace(/,/g,'');return raw!==''&&Number.isFinite(Number(raw))?Number(raw):0;});if(vals.length>=17520&&vals.length%8760===0){const k=vals.length/8760,o=[];for(let i=0;i<8760;i++){let s=0;for(let q=0;q<k;q++)s+=vals[i*k+q];o.push(s/k);}vals=o;}return {name:headers[j]||`Power column ${j+1}`,values:vals};}).filter(p=>p.values.length>=8760);if(!profiles.length)throw new Error('SAM data must contain at least 8,760 hourly values in a recognized power column.');return profiles;}
function updateSAMProfile(){if(!SAM_SOLAR)return;SAM_SOLAR.day=clamp(Math.round(Number(solarDayEl.value)||0),0,365);SAM_SOLAR.selectedCol=Number(solarColEl.value)||0;SAM_SOLAR.eff=clamp(Number(solarEffEl.value)||95,50,100)/100;SAM_SOLAR.pv=clamp(Number(pvScaleEl.value)||1,0.0001,1e6);SAM_SOLAR.seq=!!seqEl.checked;SAM_SOLAR.nd=clamp(Math.round(Number(seqDaysEl.value)||3),1,30);SAM_SOLAR.view=clamp(Math.round(Number(viewDayEl.value)||0),0,30);const profile=SAM_SOLAR.profiles[SAM_SOLAR.selectedCol];{const a=new Array(24).fill(0);for(let hh=0;hh<24;hh++){let s=0,n=0;for(let d=0;d<365;d++){const v=profile.values[d*24+hh];if(Number.isFinite(v)){s+=v;n++;}}a[hh]=n?s/n:0;}SAM_SOLAR.avg=a;}solarMsgEl.textContent=`Loaded ${profile.name}: ${profile.values.length} hourly values. ${SAM_SOLAR.seq?'Simulating '+SAM_SOLAR.nd+' consecutive days from day '+(SAM_SOLAR.day||1)+', starting at the initial SOC.':(SAM_SOLAR.day===0?'Using annual-average hourly profile (one day repeated).':'Using day '+SAM_SOLAR.day+' repeated for 4 days (reports day 4).')} PV scale x${SAM_SOLAR.pv}. AC kW is converted to battery charging current using pack voltage and ${Math.round(SAM_SOLAR.eff*100)}% efficiency, then BMS and SOC limits are applied.`;if(solarSummaryEl){const vals=SAM_SOLAR.day>0?profile.values.slice((SAM_SOLAR.day-1)*24,SAM_SOLAR.day*24):SAM_SOLAR.avg;const peak=Math.max(0,...vals),energy=vals.reduce((a,b)=>a+b,0)*SAM_SOLAR.pv;solarSummaryEl.style.display='block';solarSummaryEl.textContent=`Profile check: ${SAM_SOLAR.day===0?'annual-average day':`day ${SAM_SOLAR.day}`} · peak ${(peak*SAM_SOLAR.pv).toFixed(4)} kW · scaled daily energy ${energy.toFixed(3)} kWh · PV scale ×${SAM_SOLAR.pv}.`; }recompute();}
solarCsvEl.addEventListener('change',async()=>{const f=solarCsvEl.files?.[0];if(!f)return;try{const profiles=parseSAMPowerCsv(await f.text());SAM_SOLAR={profiles,day:0,selectedCol:0,eff:.95,source:f.name};solarColEl.innerHTML=profiles.map((x,i)=>`<option value="${i}">${x.name}</option>`).join('');solarColEl.disabled=false;solarDayEl.disabled=false;solarEffEl.disabled=false;solarModeEl.querySelector('option[value="sam"]').disabled=false;solarModeEl.value='sam';updateSAMProfile();}catch(err){SAM_SOLAR=null;solarModeEl.value='builtin';solarModeEl.querySelector('option[value="sam"]').disabled=true;solarMsgEl.textContent=err.message;recompute();}});
solarColEl.addEventListener('change',updateSAMProfile);solarDayEl.addEventListener('change',updateSAMProfile);solarEffEl.addEventListener('change',updateSAMProfile);[pvScaleEl,seqEl,seqDaysEl,viewDayEl].forEach(e=>e.addEventListener('change',updateSAMProfile));
solarModeEl.addEventListener('change',()=>{if(solarModeEl.value==='sam'&&!SAM_SOLAR){solarModeEl.value='builtin';solarMsgEl.textContent='Upload a SAM CSV first.';return;}if(solarModeEl.value==='builtin')solarMsgEl.textContent='Built-in solar model active: half-sine profile, peak current from the input above. Imported SAM data is retained but not used.';else if(SAM_SOLAR)updateSAMProfile();recompute();});
function samPowerKwAtHour(hour,dOff){if(!SAM_SOLAR)return 0;const p=SAM_SOLAR.profiles[SAM_SOLAR.selectedCol].values,day=SAM_SOLAR.day,sc=SAM_SOLAR.pv||1;let val;if(SAM_SOLAR.seq){const d0=(day>0?day:1)-1+(dOff||0);val=p[(d0%365)*24+hour]??0;}else if(day>0){val=p[(day-1)*24+hour]??0;}else val=SAM_SOLAR.avg?SAM_SOLAR.avg[hour]:0;return Math.max(0,val)*sc;}
function samSolarShape(hour,dOff){if(!SAM_SOLAR)return Math.max(0,Math.sin(Math.PI*(hour-6)/12));let max=0;for(let h=0;h<24;h++)max=Math.max(max,samPowerKwAtHour(h,dOff));return max>0?clamp(samPowerKwAtHour(hour,dOff)/max,0,1):0;}
/* ---------------- simulation engine ---------------- */
function simulate(c){
  const p=parts(c),cell=p.cell,g=geom(c),N=p.N,cap0=c.Np*cell.Ah,dt=60,n=1440,useSam=solarModeEl.value==='sam'&&!!SAM_SOLAR,seq=useSam&&!!SAM_SOLAR.seq,days=seq?SAM_SOLAR.nd:4,vd=seq&&SAM_SOLAR.view>0?clamp(SAM_SOLAR.view-1,0,days-1):days-1;
  const Cth=N*cell.m*1100+Math.max(0,p.mass-N*cell.m)*900+200;
  const G0=(1/RTH)*((7+5*c.wind)/12)*p.e.gmul+(c.sink?SINK.G:0);
  const absorb=g.Asun*c.irr*p.e.abs*c.mount;
  const smin=1-c.dod/100, floor=c.bms==='none'?0.05:smin;
  const mk=()=>new Float32Array(n);const LN=days*n,L={n:LN},LK=['soc','V','ocv','I','Ic','Id','T','Ta','Pl','pv','sun','Pbal','Qj'];LK.forEach(q=>{L[q]=new Float32Array(LN);});
  const r={V1:mk(),ocv:mk(),R:mk(),Pb:mk(),V:mk(),Ich:mk(),Idis:mk(),I:mk(),soc:mk(),T:mk(),Ta:mk(),Q:mk(),fan:mk(),sun:mk(),pl:mk(),G:mk()};
  let s=c.soc0/100,T=tamb(0,c)+2,fanOn=false,V1=0,V2=0,ovp=false,uv=false;
  let Ebal=0,Eh=0,Eload=0,Ebase=0,Eun=0,Vmax=0,Vmin=1e9,Icmax=0,Idmax=0,Tmax=-99,Tmin=99,Tsum=0,smn=1,smx=0,fanMin=0,thru=0;
  for(let k=0;k<days*n;k++){
    const m=k%n,h=m/60,dOff=Math.floor(k/n),Ta=tamb(h,c),sun=useSam?samSolarShape(Math.floor(h),dOff):Math.max(0,Math.sin(Math.PI*(h-6)/12));
    const pvKw=useSam?samPowerKwAtHour(Math.floor(h),dOff):0;const Isol=useSam?(pvKw*1000*SAM_SOLAR.eff/Math.max(1,c.Ns*ocvOf(cell,s*100)+V1)):KD*ETA_CC*c.Ppv*(c.irr/1000)*sun/Math.max(1,c.Ns*ocvOf(cell,s*100)+V1+V2);
    const loadOn=inWin(h,c.start,c.hours);
    if(c.fan){if(T>42)fanOn=true;else if(T<38)fanOn=false;}else fanOn=false;
    const capF=T<15?Math.max(0.6,1-0.012*(15-T)):1,cap=cap0*capF;
    const tf=Math.exp(0.03*(25-T)),Rc=(cell.ecm?ecm(cell,s,2)/1000:cell.R)*c.r0x*tf,R=c.Ns*Rc/c.Np+(c.Ns+1)*p.k.rc+c.rsh/1000;
    const r1=cell.ecm?ecm(cell,s,3):c.r1,c1=cell.ecm?ecm(cell,s,4):c.c1,R1p=c.Ns*(r1/1000)*tf/c.Np,tau=Math.max(1,r1*c1/1000),a1=Math.exp(-dt/tau);
    const R2p=cell.ecm?c.Ns*ecm(cell,s,5)/1000*tf/c.Np:0,a2=cell.ecm?Math.exp(-dt/(ecm(cell,s,5)/1000*ecm(cell,s,6))):0,dU=cell.ecm?c.Ns*ecm(cell,s,7)/1000:0;
    const ocv=c.Ns*ocvOf(cell,s*100),ocvE=ocv+V1+V2;
    let Pl=0,un=0;
    if(loadOn){if(s>floor+0.002&&!uv)Pl=loadW(c);else un=loadW(c);}
    const Pb=p.b.ps+(fanOn?FAN.P:0),Pt=Pl+Pb;
    let Id=0;
    if(Pt>0){const d=ocvE*ocvE-4*R*Pt;Id=d>0?(ocvE-Math.sqrt(d))/(2*R):ocvE/(2*R);}
    let Ic=0;
    const hot=c.bms!=='none'&&T>=c.tlim, cold=c.bms!=='none'&&T<=0;
    if(Isol>0&&s<0.999&&!hot&&!cold&&!ovp){
      Ic=Isol;
      Ic=Math.min(Ic,CRATE*cap0);
      Ic*=s>0.95?Math.max(0.05,(1-s)/0.05):1;
    }
    const I=Ic-Id,V=ocvE+I*R;
    ovp=c.bms!=='none'&&(ovp?V/c.Ns>cell.vmax-0.1:V/c.Ns>=cell.vmax);uv=c.bms!=='none'&&Id>0&&V/c.Ns<cell.vmin;
    s=clamp(s+(I>0?I*ETA_CH:I/ETA_D)*dt/3600/cap,0,1);
    let Pbal=0;if(c.bal&&c.bms!=='none'&&s>0.93){const vc=ocvOf(cell,s*100);Pbal=c.Ns*vc*vc/c.rbal;s=clamp(s-(vc/c.rbal)*dt/3600/cap,0,1);}
    V1=V1*a1+I*R1p*(1-a1);V2=V2*a2+I*R2p*(1-a2);
    const Qj=I*I*R+V1*V1/R1p+(R2p?V2*V2/R2p:0)+I*(T+273.15)*dU+Pbal,Qs=absorb*sun,G=G0+(fanOn?FAN.G:0);
    T+=((Qj+Qs-G*(T-Ta))/Cth)*dt;
    L.soc[k]=s*100;L.V[k]=V;L.ocv[k]=ocv;L.I[k]=I;L.Ic[k]=Ic;L.Id[k]=Id;L.T[k]=T;L.Ta[k]=Ta;L.Pl[k]=Pl;L.pv[k]=pvKw;L.sun[k]=sun;L.Pbal[k]=Pbal;L.Qj[k]=Qj;
    if(k>=vd*n&&k<(vd+1)*n){
      r.V[m]=V;r.V1[m]=V1+V2;r.ocv[m]=ocv;r.R[m]=R;r.Pb[m]=Pbal;r.Ich[m]=Ic;r.Idis[m]=Id;r.I[m]=I;r.soc[m]=s*100;r.T[m]=T;r.Ta[m]=Ta;r.Q[m]=Qj;r.fan[m]=fanOn?1:0;r.sun[m]=sun;r.pl[m]=Pl;r.G[m]=G;
      Eh+=Ic*V*dt/3600;Ebal+=Pbal*dt/3600;Eload+=Pl*dt/3600;Ebase+=Pb*dt/3600;Eun+=un*dt/3600;
      Vmax=Math.max(Vmax,V);if(Pt>0)Vmin=Math.min(Vmin,V);
      Icmax=Math.max(Icmax,Ic/c.Np);Idmax=Math.max(Idmax,Id/c.Np);
      Tmax=Math.max(Tmax,T);Tmin=Math.min(Tmin,T);Tsum+=T;smn=Math.min(smn,s);smx=Math.max(smx,s);fanMin+=fanOn?1:0;
      thru+=Math.abs(I)*dt/3600;
    }
  }
  if(Vmin>1e8)Vmin=Vmax;
  return {r,Ebal,Eh,Eload,Ebase,Eun,Vmax,Vmin,Icmax,Idmax,Tmax,Tmin,Tavg:Tsum/n,smn,smx,fanH:fanMin/60,thru,cap0,p,log:L,days,seq};
}
function lifeYears(c,S){
  const cell=CELLS[c.cell],dd=Math.max(0.1,S.smx-S.smn);
  const cyc=cell.cyc*Math.pow(0.8/dd,1.2)*Math.pow(2,-(S.Tavg-25)/12);
  return {cycles:Math.round(cyc),years:Math.min(15,cyc/365)};
}
function evaluate(c){
  const S=simulate(c),p=S.p,cell=p.cell,nomV=c.Ns*cell.V,Enom=nomV*c.Np*cell.Ah,usable=Enom*c.dod/100,need=loadW(c)*c.hours/ETA_D;
  const vOk=S.Vmax<=c.Ns*cell.vmax+0.001&&S.Vmin>=c.Ns*cell.vmin;
  const iOk=S.Icmax<=cell.chg*cell.Ah+0.001&&S.Idmax<=cell.dis*cell.Ah+0.001;
  const tOk=S.Tmax<c.tlim&&S.Tmin>=0;
  const eOk=S.Eun<1&&usable>=need;
  const bOk=p.cost<=c.budget;
  const checks=[
    {k:'Voltage limits',ok:vOk,d:`${fmt(S.Vmin,1)}–${fmt(S.Vmax,1)} V, window ${fmt(c.Ns*cell.vmin,1)}–${fmt(c.Ns*cell.vmax,1)} V`},
    {k:'Current limits',ok:iOk,d:`charge ${fmt(S.Icmax,1)} A, discharge ${fmt(S.Idmax,1)} A per cell (limits ${fmt(cell.chg*cell.Ah,1)} / ${fmt(cell.dis*cell.Ah,1)})`},
    {k:'Temperature limits',ok:tOk,d:`${fmt(S.Tmin,0)}–${fmt(S.Tmax,1)} °C, limit ${c.tlim} °C`},
    {k:'Energy requirement',ok:eOk,d:S.Eun>=1?`${fmt(S.Eun)} Wh of load went unserved`:`usable ${fmt(usable)} Wh, need ${fmt(need)} Wh`},
    {k:'Budget limit',ok:bOk,d:`${rs(p.cost)} of ${rs(c.budget)}`}
  ];
  const Ipk=Math.max(S.Icmax,S.Idmax)*c.Np,fuseMin=1.25*Ipk,fuseMax=cell.dis*cell.Ah*c.Np;
  const Rn=c.Ns*cell.R*c.r0x/c.Np+(c.Ns+1)*p.k.rc+c.rsh/1000,inrush=c.Ns*cell.vmax/(c.rpre+Rn),pbalR=cell.vmax*cell.vmax/c.rbal;
  const ripple=c.hasCap?S.Idmax*c.Np/(8*20000*c.cbus/1000)*1000:0;
  let cm=null;
  if(!c.hasFuse)cm='no fuse fitted, so a short circuit would not be cleared';
  else if(c.fuse<fuseMin)cm=`fuse ${c.fuse} A is under 1.25 × the ${fmt(Ipk,1)} A peak current`;
  else if(c.fuse>fuseMax)cm=`fuse ${c.fuse} A is above the ${fmt(fuseMax)} A the cells can carry`;
  else if(c.hasCap&&inrush>5*c.fuse)cm=`inrush ${fmt(inrush)} A into C_bus is over 5 × the fuse; raise the precharge resistor`;
  else if(c.bal&&c.bms!=='none'&&pbalR>1)cm=`balancing resistor burns ${fmt(pbalR,1)} W, over a 1 W rating`;
  const i3=c.P/Math.max(1,S.Vmin),i4=(c.Pac||0)/ETA_INV/Math.max(1,S.Vmin);
  if(!cm&&i3>15)cm=`DC branch ${fmt(i3,1)} A exceeds the F3 15 A fuse`;
  if(!cm&&i4>30)cm=`inverter branch ${fmt(i4,1)} A exceeds the F4 30 A fuse`;
  checks.push({k:'Circuit protection',ok:!cm,d:cm||`fuse ${c.fuse} A for ${fmt(Ipk,1)} A peak, inrush ${fmt(inrush,1)} A`});
  const out={c,S,p,nomV,Enom,cap:c.Np*cell.Ah,usable,need,inrush,ripple,Ipk,checks,fails:checks.filter(x=>!x.ok).length,life:lifeYears(c,S),surplus:S.Eh-S.Eload-S.Ebase};
  out.tchg=rechargeH(c);out.req=requirements(out);return out;
}
function rechargeH(c){const cell=CELLS[c.cell],cap=c.Np*cell.Ah,R=c.Ns*cell.R*c.r0x/c.Np,cv=cell.ecm?3.65:3.6,end=cell.ecm?0.99:0.999;let s=0.2,m=0;
  while(s<end&&m<1440){const P=c.Ppv*(0.625+0.375*Math.sin(Math.PI*((m/60)%4)/4)),V=c.Ns*ocvOf(cell,s*100);
    let I=Math.min(KD*ETA_CC*P/V,CRATE*cap);if(s>0.95)I*=Math.max(0.05,(1-s)/0.05);I=Math.min(I,Math.max(0,(c.Ns*cv-V)/R));s+=ETA_CH*I/60/cap;m++;}
  return s>=end?m/60:Infinity;}
function requirements(e){const c=e.c,S=e.S,Ic=S.Icmax*c.Np,L=S.log;let cold=false;for(let k=0;k<L.n;k++)if(L.T[k]<=0&&L.Ic[k]>0){cold=true;break;}
  const st=(fail,warn)=>fail?'Fail':warn?'Warn':'Pass',t=e.tchg;
  return [
  ['R1','Pack 4S, 12.8 V, 30 Ah',`${c.Ns}S, ${fmt(e.nomV,1)} V, ${fmt(e.cap,1)} Ah`,st(c.Ns!==4||Math.abs(e.nomV-12.8)>0.01||Math.abs(e.cap-30)>0.01)],
  ['R2','Pack energy ≥ 350 Wh',`${fmt(e.Enom)} Wh`,st(e.Enom<350,e.Enom<=370)],
  ['R3','Cell temperature < 45 °C',`${fmt(S.Tmax,1)} °C`,st(S.Tmax>=45,S.Tmax>=42)],
  ['R4','No charging at ≤ 0 °C',cold?'charged while cold':'no cold charging',st(cold)],
  ['R5','DoD ≤ 80 % (SOC ≥ 20 %)',`lowest SOC ${fmt(S.smn*100,1)} %`,st(S.smn<0.199,S.smn<0.25)],
  ['R6','Night load energy adequacy',`need ${fmt(e.need)} Wh, usable ${fmt(e.usable)} Wh`,st(e.usable<e.need||S.Eun>=1,e.usable<=1.05*e.need)],
  ['R7','Charge current ≤ 9 A',`peak ${fmt(Ic,1)} A`,st(Ic>9.005,Ic>=8.1)],
  ['R8','Recharge 20 → 100 % within 4 h',isFinite(t)?`${fmt(t,1)} h (estimate)`:'not reached',st(!(t<4),t>=3.7)],
  ['R9',`Cost ≤ ${rs(c.budget)} (example budget, PV not priced)`,rs(e.p.cost),st(e.p.cost>c.budget,e.p.cost>=0.95*c.budget)],
  ['R10','OV/UV/OT/OC + balancing',`${BMS[c.bms].name}, ${c.bal?'balancing':'no balancing'}, ${c.hasFuse?'fused':'no fuse'}`,st(!(c.bms==='smart'&&c.bal&&c.hasFuse))]];}
function reqHTML(e){const n=k=>e.req.filter(r=>r[3]===k).length,v=n('Fail')?'Fail':n('Warn')?'Warning':'Pass',col={Pass:'#16a34a',Warn:'#d97706',Warning:'#d97706',Fail:'#dc2626'};
  return `<p><b style="color:${col[v]}">Overall: ${v}</b> · ${n('Pass')} pass, ${n('Warn')} warning, ${n('Fail')} fail</p><table class="dt"><tr><th>ID</th><th>Requirement</th><th>Result</th><th>Status</th></tr>${e.req.map(r=>`<tr><td>${r[0]}</td><td>${r[1]}</td><td>${r[2]}</td><td style="color:${col[r[3]]};font-weight:600">${r[3]}</td></tr>`).join('')}</table>`;}

/* ---------------- state ---------------- */
const DEF={Pac:0,P:40,hours:6,start:18,Ppv:160,Tamb:25,dod:80,budget:6000,Ns:4,Np:5,cell:'lfp32650',bms:'smart',sink:false,fan:false,encl:'none',conn:'nickel',irr:1000,mount:0,wind:1,soc0:50,tlim:45,r0x:1,r1:6,c1:2500,rsh:2,cbus:4.7,rpre:10,rbal:33,bal:1,fuse:25,hasFuse:1,hasShunt:1,hasCap:1};
const S={...DEF};
let EV=null, tMin=720, playing=false, speed=1, explode=0, explodeT=0, rtab='therm', dirty=true, camGoal=null;
const slots={A:{...DEF,Np:4},B:{...DEF},C:{...DEF,Np:6}};

function recompute(){EV=evaluate(S);dirty=true;try{buildPack();}catch(err){console.error(err);}}
// Expose a safe read-only validation bridge to the external module (hourly SOC, 0–100%).
window.__BDS_GET_RUN__=()=>{try{const S=EV&&EV.S;if(!S||!S.log)return null;return {soc:Array.from(S.log.soc),days:S.days,seq:S.seq,sam:(solarModeEl.value==='sam'&&SAM_SOLAR)?{day:SAM_SOLAR.day}:null};}catch(err){return null;}};
window.__BDS_GET_SOC__=()=>{try{return EV&&EV.S&&EV.S.r&&EV.S.r.soc?Array.from(EV.S.r.soc):null;}catch(err){return null;}};

/* ---------------- inputs ---------------- */
$('#selNs').innerHTML=[1,2,3,4,5,6,7,8].map(v=>`<option value="${v}">${v}</option>`).join('');
$('#selNp').innerHTML=[1,2,3,4,5,6,7,8,9,10,11,12].map(v=>`<option value="${v}">${v}</option>`).join('');
$('#selCell').innerHTML=Object.entries(CELLS).map(([k,v])=>`<option value="${k}">${v.name} (${v.sub})</option>`).join('');
function syncInputs(){
  $$('[data-k]').forEach(el=>{const k=el.dataset.k;if(document.activeElement!==el)el.value=S[k];});
  $('#tlim').value=S.tlim;
}
let rq=0;
function onField(e){
  const el=e.target,k=el.dataset.k;if(!k)return;
  if(el.dataset.str!==undefined){S[k]=el.value;}
  else{const v=parseFloat(el.value);if(!isFinite(v))return;const a=el.getAttribute('min'),b=el.getAttribute('max'),mn=a!==null?+a:-1e9,mx=b!==null?+b:1e9;S[k]=clamp(v,mn,mx);}
  if(k==='dod'||k==='cell'||k==='Ns'||k==='Np')syncInputs();
  cancelAnimationFrame(rq);rq=requestAnimationFrame(()=>{recompute();});
}
$$('[data-k]').forEach(el=>{el.addEventListener('input',onField);el.addEventListener('change',onField);});
$('#tlim').addEventListener('input',e=>{const v=parseFloat(e.target.value);if(isFinite(v)){S.tlim=clamp(v,35,80);recompute();}});
$('#speed').addEventListener('change',e=>{speed=+e.target.value;});

$('#autosize').addEventListener('click',()=>{
  const cell=CELLS[S.cell];
  S.Ns=clamp(Math.round(12.8/cell.V),1,8);
  const e=S.P*S.hours/(S.dod/100)*1.2;
  S.Np=clamp(Math.ceil(e/(S.Ns*cell.V*cell.Ah)),1,12);
  syncInputs();recompute();
  setStatus(`Auto-size picked ${S.Ns}S${S.Np}P to cover ${fmt(S.P*S.hours)} Wh with 20% margin.`);
});

/* tabs */
function selectTab(group,attr,val){
  $$(`${group} button`).forEach(b=>b.setAttribute('aria-selected',b.dataset[attr]===val));
}
$('#itabs').addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;showLeft(b.dataset.p);});
function showLeft(p){selectTab('#itabs','p',p);$$('[data-pane]').forEach(x=>x.hidden=x.dataset.pane!==p);}
$('#rtabs').addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;showRes(b.dataset.r);});
function showRes(r){rtab=r;selectTab('#rtabs','r',r);$$('[data-rp]').forEach(x=>x.hidden=x.dataset.rp!==r);updateLegend();dirty=true;}

/* ---------------- component tray ---------------- */
const TRAYS={
  cells:{label:'Cells',kind:'cell',items:()=>Object.entries(CELLS).map(([id,v])=>({id,name:v.name,sub:v.sub,price:rs(v.cost)+' / cell',on:S.cell===id}))},
  bms:{label:'BMS',kind:'bms',items:()=>Object.entries(BMS).map(([id,v])=>({id,name:v.name,sub:v.sub,price:v.cost?rs(v.cost):'₹0',on:S.bms===id}))},
  cooling:{label:'Cooling',kind:'cool',items:()=>[{id:'sink',name:'Heat Sink',sub:'+0.9 W/K',price:rs(SINK.cost),on:S.sink},{id:'fan',name:'Fan',sub:'+2.2 W/K, 3 W',price:rs(FAN.cost),on:S.fan}]},
  encl:{label:'Enclosure',kind:'encl',items:()=>Object.entries(ENCL).map(([id,v])=>({id,name:v.name,sub:v.sub,price:v.cost?rs(v.cost):'₹0',on:S.encl===id}))},
  circ:{label:'Circuit',kind:'circ',items:()=>[
    {id:'bal',name:'Balancing Resistor',sub:S.bms==='none'?'needs a BMS':`${S.rbal} Ω bleed per group`,price:rs(5)+' / group',on:!!S.bal&&S.bms!=='none'},
    ...[1,4.7,10].map(v=>({id:'cap:'+v,name:'Bus Capacitor',sub:v+' mF',price:rs(Math.round(22+6*v)),on:S.cbus===v})),
    ...[15,25,40].map(v=>({id:'fuse:'+v,name:'Fuse',sub:v+' A',price:rs(Math.round(20+0.8*v)),on:S.fuse===v})),
    ...[1,2,5].map(v=>({id:'sh:'+v,name:'Shunt Resistor',sub:v+' mΩ',price:rs(60),on:S.rsh===v}))]},
  conn:{label:'Connectors',kind:'conn',items:()=>Object.entries(CONN).map(([id,v])=>({id,name:v.name,sub:v.sub,price:'',on:S.conn===id}))}
};
let tray='cells';
function thumb(kind,id){
  const st='stroke="currentColor" stroke-width="1.5" fill="none"';
  if(kind==='cell')return `<svg viewBox="0 0 56 56"><rect x="17" y="10" width="22" height="38" rx="3" fill="#1c6ee0"/><rect x="17" y="10" width="22" height="5" fill="#f08a2b"/><rect x="24" y="6" width="8" height="4" fill="#9aa8b8"/></svg>`;
  if(kind==='bms'){return id==='none'?`<svg viewBox="0 0 56 56" ${st} style="color:#8aa2c3"><circle cx="28" cy="28" r="14"/><path d="M18 38L38 18"/></svg>`:`<svg viewBox="0 0 56 56"><rect x="8" y="16" width="40" height="26" rx="3" fill="${id==='smart'?'#1f7a52':'#3d6b4a'}"/><rect x="14" y="22" width="12" height="9" fill="#222"/><g fill="#d8b04a"><rect x="30" y="22" width="3" height="3"/><rect x="36" y="22" width="3" height="3"/><rect x="30" y="29" width="3" height="3"/><rect x="36" y="29" width="3" height="3"/></g></svg>`;}
  if(kind==='cool'){return id==='sink'?`<svg viewBox="0 0 56 56"><rect x="8" y="40" width="40" height="6" fill="#8d99a8"/><g fill="#aab5c2"><rect x="10" y="12" width="4" height="28"/><rect x="17" y="12" width="4" height="28"/><rect x="24" y="12" width="4" height="28"/><rect x="31" y="12" width="4" height="28"/><rect x="38" y="12" width="4" height="28"/></g></svg>`:`<svg viewBox="0 0 56 56"><rect x="8" y="8" width="40" height="40" rx="5" fill="#2a3340"/><circle cx="28" cy="28" r="15" fill="#10151c"/><g fill="#6c7b8e"><path d="M28 28L26 14h6z"/><path d="M28 28l14 2-3 6z"/><path d="M28 28L16 38l-2-6z"/></g></svg>`;}
  if(kind==='encl')return id==='none'?`<svg viewBox="0 0 56 56" ${st} style="color:#8aa2c3"><rect x="10" y="14" width="36" height="28" rx="2" stroke-dasharray="4 3"/></svg>`:`<svg viewBox="0 0 56 56"><path d="M8 20l20-8 20 8v22l-20 8-20-8z" fill="${id==='alu'?'#b9c3cf':'#7e8794'}"/><path d="M8 20l20 8 20-8M28 28v22" ${st} style="color:#00000040"/></svg>`;
  if(kind==='circ'){const a=id.split(':')[0],c1='currentColor';
    if(a==='bal')return `<svg viewBox="0 0 56 56" fill="none" stroke="#c9783a" stroke-width="2.5" stroke-linejoin="round"><path d="M4 28h10l3-9 6 18 6-18 6 18 3-9h14"/></svg>`;
    if(a==='cap')return `<svg viewBox="0 0 56 56"><rect x="16" y="8" width="24" height="40" rx="4" fill="#1c2a3d"/><rect x="16" y="8" width="24" height="7" rx="3" fill="#c0c8d0"/><rect x="16" y="15" width="5" height="33" fill="#8aa2c3"/></svg>`;
    if(a==='fuse')return `<svg viewBox="0 0 56 56" fill="none" stroke="#8a7a3a" stroke-width="2.5"><rect x="12" y="20" width="32" height="16" rx="3" fill="#f1e3a8"/><path d="M4 28h8M44 28h8M16 28h24"/></svg>`;
    return `<svg viewBox="0 0 56 56"><rect x="10" y="20" width="36" height="16" rx="2" fill="#b9c3cf"/><g stroke="#5c6b7c" stroke-width="2"><path d="M18 20v16M28 20v16M38 20v16"/></g><rect x="4" y="26" width="8" height="4" fill="#c9783a"/><rect x="44" y="26" width="8" height="4" fill="#c9783a"/></svg>`;}
  return `<svg viewBox="0 0 56 56"><rect x="6" y="24" width="44" height="8" rx="2" fill="${id==='copper'?'#c9783a':'#aab5c2'}"/><circle cx="14" cy="28" r="2.5" fill="#0006"/><circle cx="42" cy="28" r="2.5" fill="#0006"/></svg>`;
}
function renderTray(){
  $('#ctabs').innerHTML=Object.entries(TRAYS).map(([k,v])=>`<button role="tab" data-t="${k}" aria-selected="${k===tray}">${v.label}</button>`).join('');
  const T=TRAYS[tray];
  $('#cards').innerHTML=T.items().map(it=>`<div class="cc ${it.on?'on':''}" draggable="true" data-kind="${T.kind}" data-id="${it.id}">${thumb(T.kind,it.id)}<div class="n">${it.name}</div><div class="p">${it.sub}</div><div class="p">${it.price}</div><button data-add>${it.on?(T.kind==='cool'?'✓ Added · Remove':'✓ In use'):'+ Add'}</button></div>`).join('');
}
$('#ctabs').addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;tray=b.dataset.t;renderTray();});
function applyPart(kind,id){
  if(kind==='cell')S.cell=id;else if(kind==='bms')S.bms=id;else if(kind==='encl')S.encl=id;else if(kind==='conn')S.conn=id;
  else if(kind==='cool'){S[id]=!S[id];}
  else if(kind==='circ'){const a=id.split(':'),v=+a[1];if(a[0]==='bal')S.bal=S.bal?0:1;else if(a[0]==='cap'){S.cbus=v;S.hasCap=1;}else if(a[0]==='fuse'){S.fuse=v;S.hasFuse=1;}else if(a[0]==='sh'){S.rsh=v;S.hasShunt=1;}}
  syncInputs();renderTray();recompute();
}
$('#cards').addEventListener('click',e=>{const b=e.target.closest('[data-add]');if(!b)return;const c=b.closest('.cc');applyPart(c.dataset.kind,c.dataset.id);});
$('#cards').addEventListener('dragstart',e=>{const c=e.target.closest('.cc');if(!c)return;e.dataTransfer.setData('text/plain',c.dataset.kind+'|'+c.dataset.id);e.dataTransfer.effectAllowed='copy';});
const viewEl=$('#view');
viewEl.addEventListener('dragover',e=>{e.preventDefault();viewEl.classList.add('drop');});
viewEl.addEventListener('dragleave',()=>viewEl.classList.remove('drop'));
viewEl.addEventListener('drop',e=>{e.preventDefault();viewEl.classList.remove('drop');const d=(e.dataTransfer.getData('text/plain')||'').split('|');if(d.length===2){const cur=(d[0]==='cool'&&S[d[1]])||(d[0]==='circ'&&d[1]==='bal'&&S.bal);if(!cur)applyPart(d[0],d[1]);setStatus(`${d[1]} added to the design.`);}});

/* ---------------- charts ---------------- */
const css=()=>getComputedStyle(document.documentElement);
function setup(cv){const dpr=Math.min(2,window.devicePixelRatio||1),w=cv.clientWidth,h=cv.clientHeight;if(!w||!h)return null;if(cv.width!==Math.round(w*dpr)||cv.height!==Math.round(h*dpr)){cv.width=Math.round(w*dpr);cv.height=Math.round(h*dpr);}const x=cv.getContext('2d');x.setTransform(dpr,0,0,dpr,0,0);x.clearRect(0,0,w,h);return {x,w,h};}
function niceRange(arrs,pad){let lo=1e9,hi=-1e9;arrs.forEach(a=>{for(let i=0;i<a.length;i+=5){if(a[i]<lo)lo=a[i];if(a[i]>hi)hi=a[i];}});if(hi-lo<1e-6){hi=lo+1;}const st=Math.pow(10,Math.floor(Math.log10((hi-lo)/4)));let s=st;for(const m of [1,2,2.5,5,10]){if((hi-lo)/(m*st)<=5){s=m*st;break;}}return [Math.floor((lo-(hi-lo)*pad)/s)*s,Math.ceil((hi+(hi-lo)*pad)/s)*s,s];}
function chart(cv,o){
  const c=setup(cv);if(!c)return;const {x,w,h}=c,st=css(),ink=st.getPropertyValue('--muted').trim(),line=st.getPropertyValue('--line').trim();
  const L=38,R=10,Tp=8,B=34,pw=w-L-R,ph=h-Tp-B;
  const [y0,y1,ys]=o.y||niceRange(o.series.map(s=>s.d),0.08);
  const X=t=>L+t/24*pw,Y=v=>Tp+(1-(v-y0)/(y1-y0))*ph;
  x.font='11px IBM Plex Mono, monospace';x.fillStyle=ink;x.strokeStyle=line;x.lineWidth=1;
  x.textAlign='right';x.textBaseline='middle';
  const n=Math.round((y1-y0)/ys);
  for(let i=0;i<=n;i++){const v=y0+i*ys,yy=Y(v);x.beginPath();x.moveTo(L,yy);x.lineTo(L+pw,yy);x.globalAlpha=.7;x.stroke();x.globalAlpha=1;x.fillText(+v.toFixed(2)+'',L-6,yy);}
  x.textAlign='center';x.textBaseline='top';
  [0,6,12,18,24].forEach(t=>x.fillText(t,X(t),Tp+ph+5));
  x.fillText('Time (hours)',L+pw/2,Tp+ph+19);
  if(o.zero!==undefined){x.strokeStyle=ink;x.globalAlpha=.6;x.beginPath();x.moveTo(L,Y(o.zero));x.lineTo(L+pw,Y(o.zero));x.stroke();x.globalAlpha=1;}
  if(o.limit){x.strokeStyle=o.limit.c;x.setLineDash([5,4]);x.beginPath();x.moveTo(L,Y(o.limit.v));x.lineTo(L+pw,Y(o.limit.v));x.stroke();x.setLineDash([]);x.fillStyle=o.limit.c;x.textAlign='right';x.textBaseline='bottom';x.fillText(o.limit.l,L+pw,Y(o.limit.v)-2);}
  o.series.forEach(s=>{
    const d=s.d,len=d.length;x.beginPath();
    for(let i=0;i<len;i+=2){const t=i/len*24,px=X(t),py=Y(d[i]);i?x.lineTo(px,py):x.moveTo(px,py);}
    x.lineTo(X(24),Y(d[len-1]));
    if(s.fill){const base=Y(Math.max(y0,Math.min(y1,s.base!==undefined?s.base:y0)));x.save();x.lineTo(X(24),base);x.lineTo(X(0),base);x.closePath();x.fillStyle=s.c;x.globalAlpha=.16;x.fill();x.restore();
      x.beginPath();for(let i=0;i<len;i+=2){const px=X(i/len*24),py=Y(d[i]);i?x.lineTo(px,py):x.moveTo(px,py);}x.lineTo(X(24),Y(d[len-1]));}
    x.strokeStyle=s.c;x.lineWidth=s.w||2;x.setLineDash(s.dash||[]);x.lineJoin='round';x.stroke();x.setLineDash([]);
  });
  const ct=tMin/60;x.strokeStyle=ink;x.setLineDash([3,3]);x.beginPath();x.moveTo(X(ct),Tp);x.lineTo(X(ct),Tp+ph);x.stroke();x.setLineDash([]);
  const s0=o.series[o.focus||0],ci=Math.min(s0.d.length-1,Math.round(tMin/1440*s0.d.length));
  x.fillStyle=s0.c;x.beginPath();x.arc(X(ct),Y(s0.d[ci]),4,0,7);x.fill();
}
function heat(v){const t=clamp((v-30)/30,0,1),st=[[0,0,255],[0,200,255],[32,224,64],[245,230,21],[255,42,0]],f=t*4,i=Math.min(3,Math.floor(f)),u=f-i,a=st[i],b=st[i+1];return [Math.round(a[0]+(b[0]-a[0])*u),Math.round(a[1]+(b[1]-a[1])*u),Math.round(a[2]+(b[2]-a[2])*u)];}
const heatHex=v=>{const c=heat(v);return (c[0]<<16)|(c[1]<<8)|c[2];};
function cellTemps(k){
  const r=EV.S.r,Ns=EV.c.Ns,Np=EV.c.Np,Tp=r.T[k],Ta=r.Ta[k],Qc=r.Q[k]/(Ns*Np),damp=1/(1+(EV.c.sink?0.35:0)+(r.fan[k]?0.5:0));
  const nb=[];let sum=0;for(let i=0;i<Ns;i++)for(let j=0;j<Np;j++){const n=(i>0)+(i<Ns-1)+(j>0)+(j<Np-1);nb.push(n);sum+=n;}
  const mean=sum/nb.length;
  return nb.map(n=>Tp+0.35*(n-mean)/2*(0.6*(Tp-Ta)+6*Qc)*damp);
}
function drawHeat(){
  const cv=$('#hm'),c=setup(cv);if(!c)return;const {x,w,h}=c,k=Math.min(1439,Math.round(tMin)),T=cellTemps(k),Ns=EV.c.Ns,Np=EV.c.Np;
  const st=css();const ink=st.getPropertyValue('--ink').trim(),mu=st.getPropertyValue('--muted').trim();
  const lw=62,pad=6,gw=w-lw-pad,gh=h-26,cs=Math.min(gw/Ns,gh/Np,52),ox=(gw-cs*Ns)/2+4,oy=(gh-cs*Np)/2+4;
  for(let i=0;i<Ns;i++)for(let j=0;j<Np;j++){const v=T[i*Np+j],col=heat(v);x.fillStyle=`rgb(${col})`;x.beginPath();x.roundRect?x.roundRect(ox+i*cs+1.5,oy+j*cs+1.5,cs-3,cs-3,6):x.rect(ox+i*cs+1.5,oy+j*cs+1.5,cs-3,cs-3);x.fill();
    if(cs>26){x.fillStyle=v>40&&v<52?'#10202f':'#fff';x.font='500 '+Math.min(12,cs/4.2)+'px IBM Plex Mono, monospace';x.textAlign='center';x.textBaseline='middle';x.fillText(v.toFixed(1),ox+i*cs+cs/2,oy+j*cs+cs/2);}}
  x.fillStyle=mu;x.font='11px IBM Plex Sans, sans-serif';x.textAlign='center';x.textBaseline='top';x.fillText(`Series (${Ns}) →   rows: parallel (${Np})`,ox+cs*Ns/2,oy+cs*Np+6);
  const bx=w-lw+16,bw=12,by=6,bh=h-34;
  const g=x.createLinearGradient(0,by+bh,0,by);[[0,'#0030ff'],[.33,'#00c8ff'],[.5,'#20e040'],[.75,'#f5e615'],[1,'#ff2a00']].forEach(s=>g.addColorStop(s[0],s[1]));
  x.fillStyle=g;x.fillRect(bx,by,bw,bh);x.fillStyle=ink;x.font='11px IBM Plex Mono, monospace';x.textAlign='left';x.textBaseline='middle';
  [60,50,40,30].forEach((v,i)=>x.fillText(v,bx+bw+6,by+bh*i/3));
  const mx=Math.max(...T),mn=Math.min(...T);$('#hmTime').textContent=`${fmt(tMin/60,1)} h · ${mn.toFixed(1)}–${mx.toFixed(1)} °C`;
}

/* ---------------- DOM renders ---------------- */
function setStatus(t){$('#status').textContent=t;}
function pct(a,b){return clamp(a/b*100,0,100);}
function renderStatic(){
  const E=EV,p=E.p;
  $('#infoDl').innerHTML=`<dt>Configuration</dt><dd class="num">${S.Ns}S${S.Np}P</dd><dt>Nominal Voltage</dt><dd class="num">${fmt(E.nomV,1)} V</dd><dt>Nominal Energy</dt><dd class="num">${fmt(E.Enom)} Wh</dd><dt>Pack Mass</dt><dd class="num">${fmt(p.mass,1)} kg</dd><dt>Estimated Cost</dt><dd class="num">${rs(p.cost)}</dd>`;
  $('#metrics').innerHTML=`<div><span>Pack Voltage</span><b class="num">${fmt(E.nomV,1)} V</b></div><div><span>Pack Capacity</span><b class="num">${fmt(E.cap,1)} Ah</b></div><div><span>Nominal Energy</span><b class="num">${fmt(E.Enom)} Wh</b></div><div><span>Pack Mass</span><b class="num">${fmt(p.mass,1)} kg</b></div><div><span>Estimated Cost</span><b class="num">${rs(p.cost)}</b></div>`;
  const pill=$('#metricPill');pill.textContent=E.fails?`${E.fails} limit${E.fails>1?'s':''} exceeded`:'Within Limits';pill.classList.toggle('bad',!!E.fails);
  $('#cons').innerHTML=E.checks.map(c=>`<div class="crow"><svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="9" fill="${c.ok?'var(--good)':'var(--bad)'}"/>${c.ok?'<path d="M5.5 10.5l3 3 6-6.5" stroke="#fff" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/>':'<path d="M6.5 6.5l7 7M13.5 6.5l-7 7" stroke="#fff" stroke-width="2" stroke-linecap="round"/>'}</svg><div>${c.k}<small>${c.d}</small></div><span class="${c.ok?'ok':'no'}">${c.ok?'Pass':'Fail'}</span></div>`).join('');
  const cell=p.cell;
  $('#cellSpec').innerHTML=`<dt>Chemistry</dt><dd>${cell.chem}</dd><dt>Nominal</dt><dd class="num">${cell.V} V · ${cell.Ah} Ah</dd><dt>Voltage window</dt><dd class="num">${cell.vmin}–${cell.vmax} V</dd><dt>Charge / discharge</dt><dd class="num">${cell.chg}C / ${cell.dis}C</dd><dt>Internal resistance</dt><dd class="num">${fmt(cell.R*1000)} mΩ</dd><dt>Cell mass</dt><dd class="num">${fmt(cell.m*1000)} g</dd><dt>Rated cycles (80% DoD)</dt><dd class="num">${fmt(cell.cyc)}</dd>`;
  $('#layoutNote').textContent=`${S.Ns*S.Np} cells`;
  // electrical stats
  const R=E.S.r;
  $('#elecStats').innerHTML=[['Pack voltage range',`${fmt(E.S.Vmin,1)}–${fmt(E.S.Vmax,1)} V`],['Peak solar current',`${fmt(Math.max(...R.Ich),1)} A`],['Peak load current',`${fmt(Math.max(...R.Idis),1)} A`],['Peak cell C-rate',`${fmt(Math.max(E.S.Icmax,E.S.Idmax)/cell.Ah,2)} C`],['Precharge inrush',S.hasCap?`${fmt(E.inrush,1)} A`:'n/a'],['Bus ripple',S.hasCap?`${fmt(E.ripple,1)} mV`:'n/a'],['Balancing loss',`${fmt(E.S.Ebal,1)} Wh`],['Fuse headroom',(E.Ipk>0.01&&S.hasFuse)?`${fmt(S.fuse/E.Ipk,1)}×`:'n/a']].map(a=>`<div class="stat"><small>${a[0]}</small><b>${a[1]}</b></div>`).join('');
  $('#socStats').innerHTML=[['SOC range',`${fmt(E.S.smn*100)}–${fmt(E.S.smx*100)} %`],['Solar harvested',`${fmt(E.S.Eh)} Wh`],['Energy to load',`${fmt(E.S.Eload+E.S.Ebase)} Wh`],['Unserved load',`${fmt(E.S.Eun)} Wh`],['Daily surplus',`${E.surplus>=0?'+':''}${fmt(E.surplus)} Wh`],['Fan runtime',`${fmt(E.S.fanH,1)} h`]].map(a=>`<div class="stat"><small>${a[0]}</small><b>${a[1]}</b></div>`).join('');
  const br=p.br,tot=p.cost,items=[['Cells',br.cells],['BMS',br.bms],['Cooling',br.cooling],['Enclosure',br.encl],['Connectors',br.conn],['Circuit parts',br.circ]];
  $('#costTot').textContent=rs(tot);
  $('#costBars').innerHTML=items.map(a=>`<div class="bar-row"><span>${a[0]}</span><div class="tr"><i style="width:${pct(a[1],tot)}%"></i></div><span class="v num">${rs(a[1])}</span></div>`).join('');
  $('#costStats').innerHTML=[['Budget used',`${fmt(tot/S.budget*100)} %`],['Cost per kWh',`${rs(tot/E.Enom*1000)}`],['Est. cycle life',`${fmt(E.life.cycles)} cycles`],['Est. service life',`${fmt(E.life.years,1)} years`],['Cost per kWh delivered',`₹${fmt(tot/(E.Enom*E.life.cycles*Math.max(0.1,E.S.smx-E.S.smn))*1000,1)}`],['Mean cell temp',`${fmt(E.S.Tavg,1)} °C`]].map(a=>`<div class="stat"><small>${a[0]}</small><b>${a[1]}</b></div>`).join('');
}
function renderDynamic(){
  const R=EV.S.r,k=Math.min(1439,Math.round(tMin)),h=tMin/60;
  $('#tlabel').textContent=`${fmt(h,1)} h / 24 h`;
  if(document.activeElement!==$('#tslider'))$('#tslider').value=h;
  const net=R.I[k],mode=R.Ich[k]>0.05&&R.Idis[k]>0.05?'Charging + load':R.Ich[k]>0.05?'Solar charging':R.Idis[k]>0.05?'Discharging':'Idle';
  const dotc=R.Ich[k]>0.05?'var(--good)':R.Idis[k]>0.05?'#f08a2b':'#8aa2c3';
  $('#live').innerHTML=`<span><i class="dot" style="background:${dotc}"></i>${mode}</span><span>I <b>${net>=0?'+':''}${fmt(net,1)} A</b></span><span>V <b>${fmt(R.V[k],1)}</b></span><span>SOC <b>${fmt(R.soc[k])}%</b></span><span>T <b>${fmt(R.T[k],1)}°C</b></span>`;
  const sun=R.sun[k];
  const sunEl=$('#sun'),vw=viewEl.clientWidth,vh=viewEl.clientHeight;
  const frac=clamp((h-6)/12,0,1);sunEl.style.left=(8+frac*84)+'%';sunEl.style.top=(50-Math.sin(frac*Math.PI)*38)+'%';sunEl.style.opacity=sun>0?Math.min(1,sun*3):0;
  $('#night').style.opacity=(1-clamp(sun*2.5,0,1))*0.5;
  chart($('#chV'),{series:[{d:R.V,c:'#1c6ee0'}]});
  const Ineg=Float32Array.from(R.Idis,v=>-v);
  chart($('#chRC'),{series:[{d:Float32Array.from(R.V1,v=>v*1000),c:'#8a5cf5'}],zero:0});
  chart($('#chI'),{series:[{d:R.Ich,c:'#12905a',fill:1,base:0},{d:Ineg,c:'#e5762f',fill:1,base:0}],zero:0,focus:0});
  const lim={v:S.tlim,l:`limit ${S.tlim}°C`,c:'#cf3a34'};
  chart($('#chT'),{series:[{d:R.Ta,c:'#8a9bb5',w:1.5,dash:[4,3]},{d:R.T,c:'#e5412d'}],focus:1,limit:lim,y:[Math.floor((Math.min(...R.Ta)-3)/5)*5,Math.max(Math.ceil((Math.max(...R.T)+3)/5)*5,S.tlim+5),5]});
  const solarN=Float32Array.from(R.sun,v=>v*100),loadN=Float32Array.from(R.pl,v=>v>0?100:0);
  chart($('#chS1'),{series:[{d:solarN,c:'#f0a219',w:1.5,fill:1,base:0},{d:loadN,c:'#1c6ee0',w:1.5,dash:[5,3]},{d:R.soc,c:'#12905a',w:2.4}],y:[0,100,25],focus:2});
  chart($('#chS2'),{series:[{d:R.soc,c:'#12905a',fill:1,base:0},{d:new Float32Array(288).fill((1-S.dod/100)*100),c:'#cf3a34',w:1.5,dash:[5,4]}],y:[0,100,20],focus:0});
  if(rtab==='therm')drawHeat();
}

/* ---------------- Three.js scene ---------------- */
let renderer=null,scene,camera,packGroup=null,cellMats=[],movers=[],glOK=false;
const cam={th:-0.62,ph:1.0,r:44,tgt:null};
const GL=$('#gl');
function initGL(){
  try{
    renderer=new THREE.WebGLRenderer({canvas:GL,antialias:true,alpha:true});
    renderer.setClearColor(0x000000,0);
    scene=new THREE.Scene();camera=new THREE.PerspectiveCamera(34,1,0.5,400);cam.tgt=new THREE.Vector3(0,3,0);
    scene.add(new THREE.HemisphereLight(0xdfeeff,0x4a5a48,0.85));
    window.sunL=new THREE.DirectionalLight(0xfff1cf,1.1);sunL.position.set(20,30,18);scene.add(sunL);
    const ground=new THREE.Mesh(new THREE.CircleGeometry(90,48),new THREE.MeshStandardMaterial({color:0x5b7f86,roughness:.9,transparent:true,opacity:.55}));ground.rotation.x=-Math.PI/2;ground.position.y=-0.55;scene.add(ground);
    const grid=new THREE.GridHelper(120,40,0x7fa0aa,0x7fa0aa);grid.position.y=-0.5;grid.material.transparent=true;grid.material.opacity=.25;scene.add(grid);
    // solar panels
    const tc=document.createElement('canvas');tc.width=tc.height=256;const tx=tc.getContext('2d');tx.fillStyle='#17408f';tx.fillRect(0,0,256,256);tx.strokeStyle='#8fb4ee';tx.lineWidth=2;for(let i=0;i<=4;i++){tx.beginPath();tx.moveTo(i*64,0);tx.lineTo(i*64,256);tx.stroke();tx.beginPath();tx.moveTo(0,i*64);tx.lineTo(256,i*64);tx.stroke();}
    const tex=new THREE.CanvasTexture(tc);window.panelMat=new THREE.MeshStandardMaterial({map:tex,metalness:.4,roughness:.35,emissive:0x0a2a66,emissiveIntensity:.2});
    for(let i=0;i<4;i++){const g=new THREE.Group();const pn=new THREE.Mesh(new THREE.BoxGeometry(14,0.4,9),panelMat);pn.rotation.x=-0.55;pn.position.y=6;g.add(pn);const post=new THREE.Mesh(new THREE.BoxGeometry(0.5,6,0.5),new THREE.MeshStandardMaterial({color:0x9aa6b2}));post.position.y=2.5;g.add(post);g.position.set(-26+i*15,0,-30);g.rotation.y=0.15;scene.add(g);}
    glOK=true;resizeGL();
  }catch(err){glOK=false;GL.style.display='none';$('#nogl').style.display='grid';}
}
function resizeGL(){if(!glOK)return;const w=viewEl.clientWidth,h=viewEl.clientHeight;if(!w||!h)return;renderer.setPixelRatio(Math.min(2,window.devicePixelRatio||1));renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();}
function disposeGroup(g){g.traverse(o=>{if(o.geometry)o.geometry.dispose();if(o.material){(Array.isArray(o.material)?o.material:[o.material]).forEach(m=>m.dispose());}});}
function buildPack(){
  if(!glOK)return;
  if(packGroup){scene.remove(packGroup);disposeGroup(packGroup);}
  packGroup=new THREE.Group();cellMats=[];movers=[];
  const cell=CELLS[S.cell],d=cell.d,hh=cell.h,sp=d+0.35,Ns=S.Ns,Np=S.Np,x0=-(Ns-1)*sp/2,z0=-(Np-1)*sp/2;
  const add=(m,ex)=>{packGroup.add(m);movers.push({m,base:m.position.clone(),ex:ex||new THREE.Vector3()});return m;};
  const std=(c,mt=0.3,rg=0.5)=>new THREE.MeshStandardMaterial({color:c,metalness:mt,roughness:rg});
  const baseW=Ns*sp+1.4,baseD=Np*sp+1.4;
  add(new THREE.Mesh(new THREE.BoxGeometry(baseW,0.6,baseD),std(0x8a96a3,.6,.4))).position.set(0,-0.3,0);
  movers[0].base.set(0,-0.3,0);
  for(let i=0;i<Ns;i++)for(let j=0;j<Np;j++){
    const g=new THREE.Group();
    const mat=new THREE.MeshStandardMaterial({color:0x1b5fd6,metalness:.25,roughness:.4});cellMats.push(mat);
    const body=new THREE.Mesh(new THREE.CylinderGeometry(d/2,d/2,hh,28),mat);body.position.y=hh/2;g.add(body);
    const ring=new THREE.Mesh(new THREE.CylinderGeometry(d/2*1.02,d/2*1.02,0.5,28),std(0xf08a2b,.2,.5));ring.position.y=hh-0.25;g.add(ring);
    const tip=new THREE.Mesh(new THREE.CylinderGeometry(d*0.17,d*0.17,0.35,16),std(0xaab4c0,.8,.3));tip.position.y=hh+0.1;g.add(tip);
    g.position.set(x0+i*sp,0,z0+j*sp);
    add(g,new THREE.Vector3((x0+i*sp)*0.55,0,(z0+j*sp)*0.55));
  }
  const nick=S.conn==='copper'?0xc9783a:0xb8c2cc,top=hh+0.35;
  for(let i=0;i<Ns;i++){const b=new THREE.Mesh(new THREE.BoxGeometry(0.7,0.12,Np*sp-0.3),std(nick,.8,.35));b.position.set(x0+i*sp,top,0);add(b,new THREE.Vector3(x0*0.0+(x0+i*sp)*0.55,7,0));}
  for(let i=0;i<Ns-1;i++){const b=new THREE.Mesh(new THREE.BoxGeometry(sp,0.12,0.9),std(nick,.8,.35));b.position.set(x0+i*sp+sp/2,top+0.12,(i%2?1:-1)*(Np*sp/2-0.5));add(b,new THREE.Vector3((x0+i*sp+sp/2)*0.55,9,0));}
  if(S.bms!=='none'){const b=new THREE.Group();const pcb=new THREE.Mesh(new THREE.BoxGeometry(0.9,3.8,Math.min(8,Np*sp*0.6)),std(S.bms==='smart'?0x2e7d56:0x44624c,.2,.6));b.add(pcb);const chip=new THREE.Mesh(new THREE.BoxGeometry(1.1,1.2,2),std(0x20252b,.1,.7));chip.position.set(0.3,0.2,0);b.add(chip);b.position.set(baseW/2+0.6,2.2,0);add(b,new THREE.Vector3(9,3,0));
    const lbl=document.createElement('canvas');lbl.width=128;lbl.height=64;const lc=lbl.getContext('2d');lc.fillStyle='#c9ced4';lc.fillRect(0,0,128,64);lc.fillStyle='#222';lc.font='700 34px sans-serif';lc.textAlign='center';lc.textBaseline='middle';lc.fillText('BMS',64,34);
    const lm=new THREE.Mesh(new THREE.PlaneGeometry(Math.min(8,Np*sp*0.6)*0.8,2),new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture(lbl)}));lm.rotation.y=Math.PI/2;lm.position.set(0.5,0.3,0);b.add(lm);}
  if(S.sink){const g=new THREE.Group(),n=9,wd=Np*sp;for(let f=0;f<n;f++){const fin=new THREE.Mesh(new THREE.BoxGeometry(2.6,hh*0.8,0.18),std(0xaeb8c4,.8,.3));fin.position.set(0,hh*0.4,-wd/2+(f+0.5)*wd/n);g.add(fin);}const bs=new THREE.Mesh(new THREE.BoxGeometry(0.4,hh*0.8,wd),std(0x8d99a8,.8,.35));bs.position.set(-1.3,hh*0.4,0);g.add(bs);g.position.set(-baseW/2-1.6,0.2,0);add(g,new THREE.Vector3(-9,2,0));}
  if(S.fan){const g=new THREE.Group();const fr=new THREE.Mesh(new THREE.BoxGeometry(Ns*sp*0.5,Ns*sp*0.5,0.8),std(0x232a33,.2,.6));g.add(fr);const hub=new THREE.Mesh(new THREE.CylinderGeometry(0.7,0.7,0.9,16),std(0x6c7b8e));hub.rotation.x=Math.PI/2;g.add(hub);const bl=new THREE.Group();for(let q=0;q<5;q++){const b=new THREE.Mesh(new THREE.BoxGeometry(0.25,Ns*sp*0.18,0.15),std(0x6c7b8e));b.position.y=Ns*sp*0.11;const pv=new THREE.Group();pv.rotation.z=q*Math.PI*2/5;pv.add(b);bl.add(pv);}bl.position.z=0.5;g.add(bl);window.fanBlades=bl;g.position.set(0,Ns*sp*0.25+0.3,baseD/2+0.5);add(g,new THREE.Vector3(0,2,9));}else window.fanBlades=null;
  if(S.encl!=='none'){const hgt=hh+2,gm=new THREE.Mesh(new THREE.BoxGeometry(baseW+0.4,hgt,baseD+0.4),new THREE.MeshStandardMaterial({color:S.encl==='alu'?0xcfd8e2:0x9aa6b4,metalness:S.encl==='alu'?.7:.1,roughness:.3,transparent:true,opacity:S.encl==='alu'?.16:.1,depthWrite:false}));gm.position.set(0,hgt/2-0.3,0);add(gm,new THREE.Vector3(0,16,0));
    const eg=new THREE.LineSegments(new THREE.EdgesGeometry(gm.geometry),new THREE.LineBasicMaterial({color:S.encl==='alu'?0xe0e8f0:0x778392}));eg.position.copy(gm.position);add(eg,new THREE.Vector3(0,16,0));}
  {const px=baseW/2+0.6,capH=3.2,cz=-(Np*sp)/2-1.4;
    if(S.hasCap){const cg=new THREE.Mesh(new THREE.CylinderGeometry(0.9,0.9,capH,20),std(0x1c2a3d,.3,.5));cg.position.set(px,capH/2,cz);add(cg,new THREE.Vector3(9,3,-4));
    const cx=new THREE.Mesh(new THREE.CylinderGeometry(0.92,0.92,0.2,20),std(0xc0c8d0,.8,.3));cx.position.set(px,capH+0.1,cz);add(cx,new THREE.Vector3(9,3,-4));}
    if(S.hasFuse){const fz=new THREE.Mesh(new THREE.BoxGeometry(1.8,0.9,0.9),std(0xe8d9a0,.1,.6));fz.position.set(px,0.6,(Np*sp)/2+1.4);add(fz,new THREE.Vector3(9,3,4));}
    if(S.hasShunt){const sh=new THREE.Mesh(new THREE.BoxGeometry(2.2,0.7,0.9),std(0x2b2f36,.3,.6));sh.position.set(px,0.45,(Np*sp)/2+3.4);add(sh,new THREE.Vector3(9,3,6));}
    if(S.bal&&S.bms!=='none'){for(let i=0;i<Ns;i++){const rb=new THREE.Mesh(new THREE.BoxGeometry(0.6,0.5,1.4),std(0xd9c9a3,.1,.7));rb.position.set(x0+i*sp,top+0.4,Np*sp/2-1.2);add(rb,new THREE.Vector3((x0+i*sp)*0.55,11,0));}}}
  scene.add(packGroup);
  cam.r=clamp(Math.max(baseW,baseD)*1.75+10,34,70);
  paintCells();
}
function paintCells(){
  if(!glOK||!EV)return;
  const therm=rtab==='therm',k=Math.min(1439,Math.round(tMin)),T=cellTemps(k);
  cellMats.forEach((m,i)=>{if(therm&&T[i]!==undefined){m.color.setHex(heatHex(T[i]));m.emissive.setHex(0x000000);}else{m.color.setHex(0x1b5fd6);m.emissive.setHex(0x000000);}});
  if(window.sunL){const sun=EV.S.r.sun[k],a=Math.PI*(tMin/60-6)/12;sunL.position.set(-Math.cos(a)*40,Math.max(4,Math.sin(a)*40+4),18);sunL.intensity=0.25+1.0*sun;panelMat.emissiveIntensity=0.1+0.5*sun;}
}
function setCam(v){
  const t={'3d':[-0.62,1.0],top:[-0.0,0.04],side:[0,1.5]}[v];if(!t)return;camGoal={th:t[0],ph:t[1]};
}
$('#views').addEventListener('click',e=>{
  const b=e.target.closest('button');if(!b)return;const v=b.dataset.v;
  if(v==='explode'){explodeT=explodeT?0:1;b.setAttribute('aria-pressed',explodeT===1);return;}
  $$('#views [data-v]').forEach(x=>{if(x.dataset.v!=='explode')x.setAttribute('aria-pressed',x===b);});setCam(v);
});
let drag=null;
GL.addEventListener('pointerdown',e=>{drag={x:e.clientX,y:e.clientY,th:cam.th,ph:cam.ph};GL.setPointerCapture(e.pointerId);camGoal=null;});
GL.addEventListener('pointermove',e=>{if(!drag)return;cam.th=drag.th-(e.clientX-drag.x)*0.008;cam.ph=clamp(drag.ph-(e.clientY-drag.y)*0.006,0.04,1.52);});
GL.addEventListener('pointerup',()=>{drag=null;});
GL.addEventListener('wheel',e=>{e.preventDefault();cam.r=clamp(cam.r*(1+e.deltaY*0.001),18,90);},{passive:false});
function frame(now){
  requestAnimationFrame(frame);
  const dt=Math.min(0.05,(now-(frame.t||now))/1000);frame.t=now;
  if(playing){tMin+=144*speed*dt;if(tMin>=1439){tMin=1439;playing=false;onDone();}dirty=true;}
  if(dirty&&EV){renderDynamic();paintCells();dirty=false;}
  if(vmode==='lab'){if(LB.play){LB.pos+=dt/6;if(LB.pos>=1){LB.pos=1;LB.play=false;}$('#labSlider').value=Math.round(LB.pos*1000);}drawLab(now);return;}
  if(vmode==='circuit'){drawSchematic(now);return;}
  if(!glOK)return;
  if(camGoal){cam.th+=(camGoal.th-cam.th)*0.12;cam.ph+=(camGoal.ph-cam.ph)*0.12;if(Math.abs(camGoal.th-cam.th)+Math.abs(camGoal.ph-cam.ph)<0.002)camGoal=null;}
  explode+=(explodeT-explode)*0.1;
  movers.forEach(o=>{o.m.position.set(o.base.x+o.ex.x*explode,o.base.y+o.ex.y*explode,o.base.z+o.ex.z*explode);});
  if(window.fanBlades&&EV){const k=Math.min(1439,Math.round(tMin));if(EV.S.r.fan[k])fanBlades.rotation.z+=0.4;}
  camera.position.set(cam.tgt.x+cam.r*Math.sin(cam.ph)*Math.sin(cam.th),cam.tgt.y+cam.r*Math.cos(cam.ph),cam.tgt.z+cam.r*Math.sin(cam.ph)*Math.cos(cam.th));
  camera.lookAt(cam.tgt);renderer.render(scene,camera);
}


/* ---------------- circuit schematic ---------------- */
const SCH=$('#sch');let schSrc='tpl',vmode='3d',hoverKey=null,editKey=null,schT={ox:0,oy:0,sc:1},hits=[];
const EDIT={
  P:{n:'Load power',u:'W',min:1,max:500,step:1},Ppv:{n:'PV rated power',u:'W',min:0,max:400,step:10},
  cbus:{n:'Bus capacitor C_bus',u:'mF',min:0.1,max:50,step:0.1},fuse:{n:'Fuse F1',u:'A',min:5,max:100,step:1},
  rsh:{n:'Shunt resistor Rs',u:'mΩ',min:0.5,max:10,step:0.5},rpre:{n:'Precharge resistor',u:'Ω',min:0,max:100,step:1},
  r0x:{n:'Cell R0 factor',u:'×',min:0.5,max:3,step:0.1},r1:{n:'Polarization R1 (per cell)',u:'mΩ',min:1,max:30,step:0.5},
  c1:{n:'Polarization C1 (per cell)',u:'F',min:100,max:20000,step:100},rbal:{n:'Balancing resistor',u:'Ω',min:10,max:200,step:1}
};
function updateLegend(){$('#legend').style.display=(vmode==='3d'&&rtab==='therm')?'':'none';}
function setVMode(m){
  vmode=m;const sch=m==='circuit',lab=m==='lab',d3=m==='3d';
  viewEl.classList.toggle('circuit',sch||lab);viewEl.classList.toggle('lab',lab);
  $('#schwrap').style.display=sch?'block':'none';$('#labwrap').style.display=lab?'flex':'none';
  GL.style.display=(d3&&glOK)?'block':'none';$('#nogl').style.display=(d3&&!glOK)?'grid':'none';
  ['#sun','#night','#views','#info'].forEach(q=>{$(q).style.display=d3?'':'none';});
  ['#simtime','#live'].forEach(q=>{$(q).style.display=lab?'none':'';});
  $('#modes').style.display=lab?'none':'';$('#schsrc').style.display=sch?'flex':'none';
  updateLegend();if(!sch)closeEdit();
  if(lab){labIcons();labChanged();}else LB.play=false;
  $$('#modes button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.m===m));dirty=true;
}
function updEditHint(){const c=EV&&EV.checks[5];$('#editH').textContent=c?(c.ok?'Circuit protection: pass':c.d):'';}
function openEdit(k){editKey=k;const d=EDIT[k];$('#editT').textContent=d.n;[$('#editR'),$('#editN')].forEach(el=>{el.min=d.min;el.max=d.max;el.step=d.step;el.value=S[k];});$('#editU').textContent=d.u;$('#edit').style.display='flex';updEditHint();}
function closeEdit(){editKey=null;$('#edit').style.display='none';}
function onEdit(e){
  const k=editKey;if(!k)return;const v=parseFloat(e.target.value);if(!isFinite(v))return;const d=EDIT[k];
  S[k]=clamp(v,d.min,d.max);if(e.target.id==='editR')$('#editN').value=S[k];else $('#editR').value=S[k];
  syncInputs();cancelAnimationFrame(rq);rq=requestAnimationFrame(()=>{recompute();updEditHint();});
}
$('#editR').addEventListener('input',onEdit);$('#editN').addEventListener('input',onEdit);$('#editX').addEventListener('click',closeEdit);
function schHit(e){const rc=SCH.getBoundingClientRect(),lx=(e.clientX-rc.left-schT.ox)/schT.sc,ly=(e.clientY-rc.top-schT.oy)/schT.sc;
  for(const h of hits){if(lx>=h.a&&lx<=h.a+h.cw&&ly>=h.b&&ly<=h.b+h.ch)return h.key;}return null;}
SCH.addEventListener('pointermove',e=>{const k=schHit(e);hoverKey=k;SCH.style.cursor=k?'pointer':'default';});
SCH.addEventListener('pointerleave',()=>{hoverKey=null;});
SCH.addEventListener('click',e=>{const k=schHit(e);if(k)openEdit(k);else closeEdit();});
$('#modes').addEventListener('click',e=>{const b=e.target.closest('button');if(b)setVMode(b.dataset.m);});
$('#labwrap').addEventListener('click',e=>{const b=e.target.closest('[data-m]');if(b)setVMode(b.dataset.m);});
$('#toLab').addEventListener('click',()=>setVMode('lab'));
$('#toCircuit').addEventListener('click',()=>setVMode('circuit'));

function drawSchematic(now){
  const cv=SCH,c=setup(cv);if(!c||!EV)return;const {x,w,h}=c;
  if(schSrc==='lab'){drawPackLab(x,w,h);return;}
  const st=css(),g=n=>st.getPropertyValue(n).trim();
  const ink=g('--ink'),mu=g('--muted'),acc=g('--accent'),good=g('--good'),bad=g('--bad'),p2=g('--panel2'),lnc=g('--line'),sunc=g('--sun');
  const LW=1000,LH=640,padT=88,padB=58,aw=w-16,ah=h-padT-padB,sc=Math.min(aw/LW,ah/LH),ox=(w-LW*sc)/2,oy=padT+(ah-LH*sc)/2;
  schT={ox,oy,sc};hits=[];
  x.save();x.translate(ox,oy);x.scale(sc,sc);
  const k=Math.min(1439,Math.round(tMin)),r=EV.S.r,C=EV.c,cell=EV.p.cell;
  const Ich=r.Ich[k],Id=r.Idis[k],I=r.I[k],V=r.V[k],V1=r.V1[k],ocv=r.ocv[k],soc=r.soc[k],Tk=r.T[k],tf=Math.exp(0.03*(25-Tk));
  const R1p=C.Ns*(C.r1/1000)*tf/C.Np,C1p=C.c1*C.Np/C.Ns,R0p=C.Ns*cell.R*C.r0x*tf/C.Np;
  x.lineCap='round';x.lineJoin='round';x.lineWidth=2;x.strokeStyle=ink;x.fillStyle=ink;
  const T=(t,px,py,col,al,font)=>{x.fillStyle=col||ink;x.textAlign=al||'center';x.textBaseline='middle';x.font=font||'500 12.5px IBM Plex Sans, sans-serif';x.fillText(t,px,py);};
  const M=(t,px,py,col,al)=>T(t,px,py,col||ink,al,'500 12px IBM Plex Mono, monospace');
  const L_=(a,b,c2,d)=>{x.beginPath();x.moveTo(a,b);x.lineTo(c2,d);x.stroke();};
  const poly=pts=>{x.beginPath();pts.forEach((q,i)=>i?x.lineTo(q[0],q[1]):x.moveTo(q[0],q[1]));x.stroke();};
  const dv=(x1,y1,x2,y2)=>{const L=Math.hypot(x2-x1,y2-y1)||1,ux=(x2-x1)/L,uy=(y2-y1)/L;return {L,ux,uy,px:-uy,py:ux,mx:(x1+x2)/2,my:(y1+y2)/2};};
  const rr=(px,py,pw,ph,rd)=>{x.beginPath();x.moveTo(px+rd,py);x.arcTo(px+pw,py,px+pw,py+ph,rd);x.arcTo(px+pw,py+ph,px,py+ph,rd);x.arcTo(px,py+ph,px,py,rd);x.arcTo(px,py,px+pw,py,rd);x.closePath();};
  const hit=(key,x1,y1,x2,y2)=>{const a=Math.min(x1,x2)-10,b=Math.min(y1,y2)-10,cw=Math.abs(x2-x1)+20,ch=Math.abs(y2-y1)+20;hits.push({key,a,b,cw,ch});
    if(key===hoverKey||key===editKey){x.save();x.strokeStyle=acc;x.lineWidth=2;x.setLineDash([5,4]);x.strokeRect(a,b,cw,ch);x.restore();}};
  const resi=(x1,y1,x2,y2)=>{const d=dv(x1,y1,x2,y2),lead=d.L*0.2,zl=d.L-2*lead;x.beginPath();x.moveTo(x1,y1);x.lineTo(x1+d.ux*lead,y1+d.uy*lead);
    for(let i=0;i<6;i++){const t=lead+zl*(i+0.5)/6,a=(i%2?1:-1)*7;x.lineTo(x1+d.ux*t+d.px*a,y1+d.uy*t+d.py*a);}
    x.lineTo(x2-d.ux*lead,y2-d.uy*lead);x.lineTo(x2,y2);x.stroke();};
  const capi=(x1,y1,x2,y2)=>{const d=dv(x1,y1,x2,y2),gp=5;L_(x1,y1,d.mx-d.ux*gp,d.my-d.uy*gp);L_(d.mx+d.ux*gp,d.my+d.uy*gp,x2,y2);
    [-1,1].forEach(sg=>{const cx=d.mx+d.ux*gp*sg,cy=d.my+d.uy*gp*sg;L_(cx+d.px*14,cy+d.py*14,cx-d.px*14,cy-d.py*14);});};
  const batt=(x1,y1,x2,y2)=>{const d=dv(x1,y1,x2,y2),gp=5;L_(x1,y1,d.mx-d.ux*gp,d.my-d.uy*gp);L_(d.mx+d.ux*gp,d.my+d.uy*gp,x2,y2);
    let cx=d.mx-d.ux*gp,cy=d.my-d.uy*gp;L_(cx+d.px*15,cy+d.py*15,cx-d.px*15,cy-d.py*15);
    cx=d.mx+d.ux*gp;cy=d.my+d.uy*gp;x.lineWidth=4;L_(cx+d.px*8,cy+d.py*8,cx-d.px*8,cy-d.py*8);x.lineWidth=2;};
  const boxS=(x1,y1,x2,y2,hatch)=>{const d=dv(x1,y1,x2,y2),a=d.L*0.18;L_(x1,y1,x1+d.ux*a,y1+d.uy*a);L_(x2,y2,x2-d.ux*a,y2-d.uy*a);
    x.save();x.translate(d.mx,d.my);x.rotate(Math.atan2(d.uy,d.ux));x.fillStyle=p2;x.fillRect(-d.L*0.32,-7,d.L*0.64,14);x.strokeRect(-d.L*0.32,-7,d.L*0.64,14);
    if(hatch){for(let q=-2;q<=2;q++)L_(q*8-3,6,q*8+3,-6);}else L_(-d.L*0.32,0,d.L*0.32,0);x.restore();};
  const sw=(x1,y1,x2,y2,closed)=>{const d=dv(x1,y1,x2,y2),a=d.L*0.22,t1x=x1+d.ux*a,t1y=y1+d.uy*a,t2x=x2-d.ux*a,t2y=y2-d.uy*a;
    L_(x1,y1,t1x,t1y);L_(t2x,t2y,x2,y2);x.save();x.strokeStyle=closed?good:bad;
    if(closed)L_(t1x,t1y,t2x,t2y);else{const vx=t2x-t1x,vy=t2y-t1y,ca=Math.cos(0.5),sa=Math.sin(0.5);L_(t1x,t1y,t1x+vx*ca-vy*sa,t1y+vx*sa+vy*ca);}
    x.restore();[[t1x,t1y],[t2x,t2y]].forEach(q=>{x.beginPath();x.arc(q[0],q[1],2.6,0,7);x.fill();});};
  const dot=(px,py)=>{x.beginPath();x.arc(px,py,3.4,0,7);x.fill();};
  const flow=(pts,amt,col)=>{if(Math.abs(amt)<0.03)return;const dir=amt>0?1:-1,sp=Math.min(160,30+14*Math.abs(amt));let L=0;const seg=[];
    for(let i=1;i<pts.length;i++){const d=Math.hypot(pts[i][0]-pts[i-1][0],pts[i][1]-pts[i-1][1]);seg.push(d);L+=d;}
    const gap=26,off=(((now/1000)*sp*dir)%gap+gap)%gap;x.save();x.fillStyle=col;x.globalAlpha=0.9;
    for(let q=off;q<L;q+=gap){let d=q,i=0;while(i<seg.length-1&&d>seg[i]){d-=seg[i];i++;}const u=d/seg[i];x.beginPath();x.arc(pts[i][0]+(pts[i+1][0]-pts[i][0])*u,pts[i][1]+(pts[i+1][1]-pts[i][1])*u,2.9,0,7);x.fill();}x.restore();};

  // ---- rails and wires
  x.strokeStyle=ink;
  poly([[70,110],[120,110]]);poly([[200,110],[450,110]]);poly([[510,110],[545,110]]);poly([[605,110],[640,110]]);poly([[700,110],[725,110]]);
  poly([[70,330],[960,330]]);
  // flow dots first so symbols sit on top
  flow([[70,330],[70,110],[270,110]],Ich,good);flow([[270,330],[70,330]],Ich,good);
  flow([[390,110],[390,330]],Id,'#e5762f');
  flow([[270,110],[960,110],[960,330],[270,330]],I,I>=0?acc:'#e5762f');
  // PV
  poly([[70,198],[70,110]]);poly([[70,250],[70,330]]);
  x.fillStyle=p2;x.beginPath();x.arc(70,224,26,0,7);x.fill();x.stroke();
  x.fillStyle=sunc;x.beginPath();x.arc(70,224,7,0,7);x.fill();x.strokeStyle=sunc;
  for(let q=0;q<8;q++){const a=q*Math.PI/4;L_(70+Math.cos(a)*11,224+Math.sin(a)*11,70+Math.cos(a)*16,224+Math.sin(a)*16);}
  x.strokeStyle=ink;T('Solar PV',106,216,ink,'left');M(`${fmt(C.Ppv)} W`,106,233,ink,'left');hit('Ppv',50,198,90,250);
  // MPPT
  rr(120,90,80,40,6);x.fillStyle=p2;x.fill();x.strokeStyle=ink;x.stroke();T('MPPT',160,106,ink,'center','600 12.5px IBM Plex Sans, sans-serif');T('charger',160,121,mu,'center','400 11px IBM Plex Sans, sans-serif');
  // bus cap
  if(C.hasCap){poly([[270,110],[270,190]]);capi(270,190,270,250);poly([[270,250],[270,330]]);
  T('C_bus',288,212,ink,'left');M(`${fmt(C.cbus,1)} mF`,288,229,ink,'left');M(`${fmt(ocv>0?V:0,1)} V`,288,246,mu,'left');hit('cbus',262,190,278,250);}
  else{poly([[270,110],[270,330]]);T('no C_bus',288,220,bad,'left');}
  // load
  const loadOn=r.pl[k]>0;
  poly([[390,110],[390,142]]);sw(390,142,390,190,loadOn);poly([[390,190],[390,205]]);resi(390,205,390,285);poly([[390,285],[390,330]]);
  T('Load',408,222,ink,'left');M(`${fmt(C.P)} W`,408,239,ink,'left');M(`${fmt(Id,1)} A`,408,256,mu,'left');hit('P',380,205,400,285);
  // fuse, shunt, FET, precharge
  if(C.hasFuse){boxS(450,110,510,110,false);T('F1',480,86);M(`${C.fuse} A`,480,134);hit('fuse',450,110,510,110);}else{poly([[450,110],[510,110]]);T('no fuse',480,134,bad);}
  if(C.hasShunt){boxS(545,110,605,110,true);T('Rs',575,86);M(`${fmt(C.rsh,1)} mΩ`,575,134);M(`${fmt(Math.abs(I)*C.rsh,1)} mV`,575,150,mu);hit('rsh',545,110,605,110);}else{poly([[545,110],[605,110]]);T('no shunt',575,134,bad);}
  if(C.bms==='none'){poly([[640,110],[700,110]]);T('no BMS',670,134,bad);}
  else{sw(640,110,700,110,!(r.Ich[k]<0.01&&!loadOn&&false));T('BMS FETs',670,134);M('Q1 · Q2',670,150,mu);}
  poly([[630,110],[630,62],[640,62]]);resi(640,62,700,62);poly([[700,62],[710,62],[710,110]]);
  M(`R_pre ${fmt(C.rpre)} Ω`,670,42);hit('rpre',640,62,700,62);dot(630,110);dot(710,110);
  // pack equivalent
  x.save();x.setLineDash([6,5]);x.strokeStyle=lnc;x.lineWidth=1.5;rr(716,18,264,160,10);x.stroke();x.restore();
  T(`Pack equivalent · ${C.Ns}S${C.Np}P`,728,34,mu,'left','600 12px IBM Plex Sans, sans-serif');
  batt(725,110,765,110);T('Voc',745,86);M(`${fmt(ocv,2)} V`,745,134);
  poly([[765,110],[775,110]]);resi(775,110,835,110);T('R0',805,86);M(`${fmt(R0p*1000,1)} mΩ`,805,134);hit('r0x',775,110,835,110);
  poly([[835,110],[845,110]]);poly([[845,88],[845,132]]);resi(845,88,925,88);capi(845,132,925,132);poly([[925,88],[925,132]]);poly([[925,110],[960,110]]);
  M(`R1 ${fmt(R1p*1000,1)} mΩ`,885,72);M(`C1 ${fmt(C1p/1000,1)} kF`,885,152);hit('r1',845,88,925,88);hit('c1',845,132,925,132);
  M(`${fmt(V1*1000,0)} mV`,885,166,mu);
  [[270,110],[390,110],[270,330],[390,330],[960,330],[845,110],[925,110]].forEach(q=>dot(q[0],q[1]));
  // live readout panel
  rr(468,176,474,136,10);x.fillStyle=p2;x.fill();x.strokeStyle=lnc;x.lineWidth=1;x.stroke();x.lineWidth=2;
  const rows1=[['Bus voltage',`${fmt(V,2)} V`],['Solar current',`${fmt(Ich,1)} A`],['Load current',`${fmt(Id,1)} A`],['Battery current',`${I>=0?'+':''}${fmt(I,1)} A`]];
  const rows2=[['State of charge',`${fmt(soc)} %`],['Open-circuit V',`${fmt(ocv,2)} V`],['Pack resistance',`${fmt(r.R[k]*1000,1)} mΩ`],['Resistive loss',`${fmt(r.Q[k],2)} W`]];
  rows1.forEach((q,i)=>{T(q[0],486,198+i*22,mu,'left','400 12.5px IBM Plex Sans, sans-serif');M(q[1],676,198+i*22,ink,'right');});
  rows2.forEach((q,i)=>{T(q[0],706,198+i*22,mu,'left','400 12.5px IBM Plex Sans, sans-serif');M(q[1],926,198+i*22,ink,'right');});
  M(`Solar ${fmt(Ich*V)} W · Load ${fmt(Id*V)} W · Balancing ${fmt(r.Pb[k],2)} W`,705,296,mu,'center');
  // ---- inset: cell model
  const frame=(fx,fy,fw,fh,t)=>{x.save();rr(fx,fy,fw,fh,10);x.fillStyle=p2;x.globalAlpha=0.5;x.fill();x.globalAlpha=1;x.strokeStyle=lnc;x.lineWidth=1;x.stroke();x.restore();T(t,fx+16,fy+20,ink,'left','700 14px Archivo, sans-serif');};
  frame(10,372,470,258,'Cell model (Thevenin)');
  const cy=460;x.strokeStyle=ink;x.lineWidth=2;
  dot(36,cy);L_(36,cy,46,cy);batt(46,cy,96,cy);L_(96,cy,110,cy);resi(110,cy,190,cy);L_(190,cy,205,cy);L_(205,cy-22,205,cy+22);resi(205,cy-22,285,cy-22);capi(205,cy+22,285,cy+22);L_(285,cy-22,285,cy+22);L_(285,cy,340,cy);dot(340,cy);
  T('+',36,cy-14,mu);T('−',340,cy-14,mu);T('OCV',71,cy-30);T('R0',150,cy-24);T('R1',245,cy-48);T('C1',245,cy+48);
  hit('r0x',110,cy,190,cy);hit('r1',205,cy-22,285,cy-22);hit('c1',205,cy+22,285,cy+22);
  const ocvC=ocv/C.Ns,vcell=V/C.Ns;
  const tx=[`OCV ${fmt(ocvC,3)} V at ${fmt(soc)} % SOC`,`R0 ${fmt(cell.R*C.r0x*tf*1000,1)} mΩ at ${fmt(Tk,0)} °C`,`R1 ${fmt(C.r1,1)} mΩ · C1 ${fmt(C.c1)} F · τ ${fmt(C.r1*C.c1/1000,0)} s`,`Per cell: ${fmt(I/C.Np,2)} A · ${fmt(vcell,2)} V`];
  tx.forEach((t,i)=>M(t,26,548+i*20,i===3?mu:ink,'left'));
  // ---- inset: pack topology
  frame(496,372,494,258,`Pack topology · ${C.Ns} in series × ${C.Np} in parallel`);
  const Ns=C.Ns,Np=C.Np,gw=450/Ns,cw=Math.min(36,gw*0.5),chh=Math.min(22,150/Np-4),y0=410,hgt=Np*(chh+4);
  const temps=rtab==='therm'?cellTemps(k):null;
  for(let q=0;q<Ns;q++){
    const cx=520+gw*(q+0.5),xp=cx-cw/2-6,xm=cx+cw/2+6;
    x.strokeStyle=ink;x.lineWidth=1.6;L_(xp,y0,xp,y0+hgt);L_(xm,y0,xm,y0+hgt);
    for(let j=0;j<Np;j++){const yy=y0+j*(chh+4)+2;L_(xp,yy+chh/2,cx-cw/2,yy+chh/2);L_(cx+cw/2,yy+chh/2,xm,yy+chh/2);
      rr(cx-cw/2,yy,cw,chh,3);x.fillStyle=temps&&temps[q*Np+j]!==undefined?'rgb('+heat(temps[q*Np+j]).join(',')+')':acc;x.fill();x.stroke();
      if(chh>12&&cw>20){T('+',cx-cw/2+7,yy+chh/2,'#fff','center','600 11px IBM Plex Sans, sans-serif');}}
    if(q<Ns-1){const yy=q%2===0?y0+hgt:y0,nx=520+gw*(q+1.5)-cw/2-6;L_(xm,yy,nx,yy);}
    if(C.bal&&C.bms!=='none'){const yb=y0+hgt+16,bleed=r.Pb[k]>0;L_(xp,y0+hgt,xp,yb);L_(xm,y0+hgt,xm,yb);x.strokeStyle=bleed?sunc:ink;x.lineWidth=2;resi(xp,yb,xm,yb);x.strokeStyle=ink;
      if(q===0)hit('rbal',xp,yb,xm,yb);}
  }
  T('+',520+gw*0.5-cw/2-6,y0-10,mu);T('−',520+gw*(Ns-0.5)+cw/2+6,y0-10,mu);
  if(C.bal&&C.bms!=='none'){M(`R_bal ${fmt(C.rbal)} Ω per group${r.Pb[k]>0?' · bleeding':''}`,520,y0+hgt+44,r.Pb[k]>0?sunc:mu,'left');}
  else M(C.bms==='none'?'No BMS: no balancing':'Balancing resistors not fitted',520,y0+hgt+44,mu,'left');
  T('Cells in each group are in parallel; groups are linked in series.',512,612,mu,'left','400 11.5px IBM Plex Sans, sans-serif');
  x.restore();
}


/* ---------------- circuit lab: draw, wire and simulate any circuit ---------------- */
const LAB=$('#lab'),SCV=$('#scV'),SCI=$('#scI');
const PT={
  CELL:{n:'Battery cell',pre:'B',p:[{k:'v',l:'Open-circuit V',u:'V',d:12.8},{k:'r',l:'Internal R',u:'Ω',d:0.02}]},
  V:{n:'DC source',pre:'V',p:[{k:'v',l:'Voltage',u:'V',d:5}]},
  R:{n:'Resistor',pre:'R',p:[{k:'v',l:'Resistance',u:'Ω',d:100}]},
  C:{n:'Capacitor',pre:'C',p:[{k:'v',l:'Capacitance',u:'F',d:1e-4},{k:'v0',l:'Initial voltage',u:'V',d:0}]},
  L:{n:'Inductor',pre:'L',p:[{k:'v',l:'Inductance',u:'H',d:1e-3},{k:'i0',l:'Initial current',u:'A',d:0}]},
  SW:{n:'Switch',pre:'S',p:[{k:'tc',l:'Closes at',u:'s',d:1},{k:'to',l:'Opens at (0 = never)',u:'s',d:0}]},
  FUSE:{n:'Fuse',pre:'F',p:[{k:'v',l:'Rating',u:'A',d:10}]},
  D:{n:'Diode',pre:'D',p:[{k:'vf',l:'Forward drop',u:'V',d:0.7}]},
  ISRC:{n:'Current source',pre:'I',p:[{k:'v',l:'Current',u:'A',d:1}]},
  PV:{n:'Solar panel',pre:'PV',p:[{k:'v',l:'Peak current',u:'A',d:8}]},
  GND:{n:'Ground',pre:'GND',p:[]}
};
const PAL=['CELL','V','R','C','L','SW','FUSE','D','ISRC','PV','GND'];
const DIR=[[1,0],[0,1],[-1,0],[0,-1]],LEN=3,TRC=['#1c6ee0','#e5762f','#12905a','#8a5cf5','#cf3a34','#f0a219'];
const LB={parts:[],wires:[],probes:[],pins:[],T:60,tool:'select',place:null,rot:0,sel:null,selWire:-1,wireStart:null,g:[0,0],drag:null,res:null,pos:0,play:false,gs:20,ox:20,oy:20,hist:[],id:1};
if(window.__LABDEBUG)window.__LB=LB;

function fe(v,u){if(!isFinite(v))return '—';if(v===0)return '0 '+u;const a=Math.abs(v),P=[[1e9,'G'],[1e6,'M'],[1e3,'k'],[1,''],[1e-3,'m'],[1e-6,'µ'],[1e-9,'n'],[1e-12,'p']];
  for(const q of P){if(a>=q[0]*0.9995)return (+(v/q[0]).toPrecision(3))+' '+q[1]+u;}return v.toExponential(1)+' '+u;}
function pe(str){const m=String(str).trim().match(/^([-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?)\s*([GMkKmuµnp]?)/);if(!m)return NaN;
  const mul={G:1e9,M:1e6,k:1e3,K:1e3,m:1e-3,u:1e-6,'µ':1e-6,n:1e-9,p:1e-12}[m[2]]||1;return parseFloat(m[1])*mul;}
function term(p){if(p.t==='GND')return [[p.x,p.y]];const d=DIR[p.rot];return [[p.x,p.y],[p.x+d[0]*LEN,p.y+d[1]*LEN]];}
function nextRef(t){const pre=PT[t].pre;let n=1;LB.parts.forEach(p=>{if(p.t===t)n=Math.max(n,(parseInt(String(p.ref).replace(pre,''),10)||0)+1);});return pre+n;}
function mk(t,x,y,rot,o){const p={id:LB.id++,t,x,y,rot:rot||0};PT[t].p.forEach(f=>{p[f.k]=f.d;});Object.assign(p,o||{});p.ref=nextRef(t);LB.parts.push(p);return p;}
const selPart=()=>LB.parts.find(p=>p.id===LB.sel)||null;
function setLabMsg(t,k){const m=$('#labMsg');m.textContent=t;m.className=k||'';}

function labSnap(){LB.userEdit=true;LB.hist.push(JSON.stringify({parts:LB.parts,wires:LB.wires,probes:LB.probes,pins:LB.pins,id:LB.id}));if(LB.hist.length>60)LB.hist.shift();}
function labUndo(){const h=LB.hist.pop();if(!h)return;const o=JSON.parse(h);Object.assign(LB,{parts:o.parts,wires:o.wires,probes:o.probes,pins:o.pins,id:o.id,sel:null,selWire:-1,wireStart:null});renderProps();LB.userEdit=true;labChanged();}
let labRq=0,liveRq=0;
function labChanged(){try{localStorage.setItem('bds.lab',JSON.stringify({parts:LB.parts,wires:LB.wires,probes:LB.probes,pins:LB.pins,T:LB.T,id:LB.id}));}catch(e){}
  cancelAnimationFrame(labRq);labRq=requestAnimationFrame(labRun);
  if(LB.live&&LB.userEdit){LB.userEdit=false;cancelAnimationFrame(liveRq);liveRq=requestAnimationFrame(()=>{if(labExtract().ok){if(schSrc!=='lab'){schSrc='lab';syncSchSrc();}labApply(true);}});}}

const W=(...a)=>a.forEach(w=>LB.wires.push(w));
function loadTpl(n){
  LB.parts=[];LB.wires=[];LB.probes=[];LB.pins=[];LB.sel=null;LB.selWire=-1;LB.id=1;LB.hist=[];LB.wireStart=null;
  if(n==='rc'){LB.T=0.5;mk('V',4,6,1,{v:5});mk('R',8,6,0,{v:1000});mk('C',14,6,1,{v:1e-4,v0:0});mk('GND',9,12,0);
    W([4,9,4,12],[4,12,14,12],[4,6,8,6],[11,6,14,6],[14,9,14,12]);LB.probes.push([14,6]);}
  else if(n==='thev'||n==='pack'){
    let E=12.8,R0=0.028,R1=0.0048,C1=3125,Rs=0.002,F=25,Cb=0.0047,Rl=4.096,nm='Battery';
    if(n==='pack'&&EV){const C=EV.c,cell=EV.p.cell,k=Math.min(1439,Math.round(tMin));E=EV.S.r.ocv[k];R0=C.Ns*cell.R*C.r0x/C.Np+(C.Ns+1)*EV.p.k.rc;R1=C.Ns*(C.r1/1000)/C.Np;C1=C.c1*C.Np/C.Ns;Rs=C.rsh/1000;F=C.fuse;Cb=C.cbus/1000;Rl=Math.max(0.1,E*E/C.P);}
    const P=n==='pack'&&EV?EV.c:S,hF=P?!!P.hasFuse:true,hS=P?!!P.hasShunt:true,hC=P?!!P.hasCap:true;
    LB.T=60;mk('CELL',4,6,1,{v:E,r:R0});mk('R',7,3,0,{v:R1});mk('C',7,9,0,{v:C1,v0:0});
    if(hS)mk('R',16,6,0,{v:Rs});if(hF)mk('FUSE',21,6,0,{v:F});if(hC)mk('C',26,6,1,{v:Cb,v0:E});
    mk('SW',33,6,1,{tc:5,to:0});mk('R',33,9,1,{v:Rl});mk('GND',4,14,0);
    if(P&&P.bal&&P.bms!=='none'){mk('R',0,6,1,{v:P.rbal});W([0,6,4,6],[0,9,4,9]);}
    W([4,9,4,14],[4,6,7,6],[7,6,7,3],[10,3,13,3],[13,3,13,6],[7,6,7,9],[10,9,13,9],[13,9,13,6],[26,6,33,6],[33,12,33,14],[4,14,33,14]);
    W(hS?[13,6,16,6]:[13,6,21,6]);if(hS)W([19,6,21,6]);W(hF?[24,6,26,6]:[21,6,26,6]);if(hC)W([26,9,26,14]);
    LB.probes.push([26,6]);}
  else if(n==='solar'){LB.T=24;mk('PV',4,6,1,{v:8});mk('D',8,6,0,{vf:0.7});mk('C',15,6,1,{v:0.0047,v0:12.8});mk('CELL',22,6,1,{v:12.8,r:0.02});
    mk('SW',29,6,1,{tc:16,to:0});mk('R',29,9,1,{v:6});mk('GND',4,14,0);
    W([4,9,4,14],[4,6,8,6],[11,6,15,6],[15,9,15,14],[15,6,22,6],[22,9,22,14],[22,6,29,6],[29,12,29,14],[4,14,29,14]);LB.probes.push([15,6]);}
  else LB.T=10;
  $('#labT').value=fe(LB.T,'').trim();LB.pos=0;LB.play=true;renderProps();labChanged();
}
function labInit(){buildPalette();let saved=null;try{saved=JSON.parse(localStorage.getItem('bds.lab')||'null');}catch(e){}
  if(saved&&Array.isArray(saved.parts)&&saved.parts.length&&Array.isArray(saved.wires)){LB.parts=saved.parts;LB.wires=saved.wires;LB.probes=saved.probes||[];LB.pins=saved.pins||[];LB.T=saved.T||60;LB.id=saved.id||(Math.max(0,...LB.parts.map(q=>q.id))+1);$('#labT').value=fe(LB.T,'').trim();}
  else loadTpl('thev');
  try{LB.live=localStorage.getItem('bds.live')!=='0';}catch(e){LB.live=true;}
  LB.userEdit=false;syncLive();LB.play=false;setTool('select');}

/* ---- solver: modified nodal analysis with backward Euler ---- */
function labBuild(){
  const par=new Map(),key=(x,y)=>x+','+y;
  const find=k=>{if(!par.has(k))par.set(k,k);let r=k;while(par.get(r)!==r)r=par.get(r);while(par.get(k)!==r){const n=par.get(k);par.set(k,r);k=n;}return r;};
  const uni=(a,b)=>{const x=find(a),y=find(b);if(x!==y)par.set(x,y);};
  LB.wires.forEach(w=>{let x=w[0],y=w[1];const dx=Math.sign(w[2]-x),dy=Math.sign(w[3]-y);find(key(x,y));let g=0;while((x!==w[2]||y!==w[3])&&g++<600){uni(key(x,y),key(x+dx,y+dy));x+=dx;y+=dy;}});
  const tn=new Map();LB.parts.forEach(p=>tn.set(p.id,term(p).map(t=>find(key(t[0],t[1])))));
  return {find:(gx,gy)=>find(key(gx,gy)),tn};
}
function solveMat(A,b,N){
  for(let c=0;c<N;c++){let piv=c,mx=Math.abs(A[c][c]);for(let r=c+1;r<N;r++){const v=Math.abs(A[r][c]);if(v>mx){mx=v;piv=r;}}
    if(mx<1e-14)return null;if(piv!==c){const t=A[c];A[c]=A[piv];A[piv]=t;const tb=b[c];b[c]=b[piv];b[piv]=tb;}
    for(let r=c+1;r<N;r++){const f=A[r][c]/A[c][c];if(f!==0){for(let k=c;k<N;k++)A[r][k]-=f*A[c][k];b[r]-=f*b[c];}}}
  const x=new Float64Array(N);for(let r=N-1;r>=0;r--){let sm=b[r];for(let k=r+1;k<N;k++)sm-=A[r][k]*x[k];x[r]=sm/A[r][r];}return x;
}
function labRun(){
  LB.res=null;
  if(!LB.parts.some(p=>p.t!=='GND')){setLabMsg('Pick a part on the left, then click the grid to place it. Use Wire to connect the ends.','');return;}
  const b=labBuild(),gnds=LB.parts.filter(p=>p.t==='GND');
  if(!gnds.length){setLabMsg('Add a ground symbol so the circuit has a 0 V reference.','warn');return;}
  const gset=new Set(gnds.map(p=>b.tn.get(p.id)[0])),nodeIdx=new Map();let n=0;
  const nid=r=>gset.has(r)?-1:(nodeIdx.has(r)?nodeIdx.get(r):(nodeIdx.set(r,n),n++));
  const els=[];LB.parts.forEach(p=>{if(p.t==='GND')return;const t=b.tn.get(p.id);els.push({p,a:nid(t[0]),b:nid(t[1]),vp:p.v0||0,ip:p.i0||0,blown:false,on:false});});
  let m=0;els.forEach(e=>{if(e.p.t==='V'||e.p.t==='CELL'||e.p.t==='L')e.j=n+m++;});
  const N=n+m,steps=600,T=Math.max(1e-9,LB.T),dt=T/steps;
  const nodeV=[];for(let q=0;q<n;q++)nodeV.push(new Float32Array(steps));
  els.forEach(e=>{e.ev=new Float32Array(steps);e.ei=new Float32Array(steps);});
  const blown=[],swOn=(p,t)=>t>=p.tc&&(!p.to||t<p.to);
  for(let k=0;k<steps;k++){
    const t=(k+1)*dt;let sol=null,it=0,changed;
    do{changed=false;
      const A=[];for(let r=0;r<N;r++)A.push(new Float64Array(N));const rhs=new Float64Array(N);
      for(let q=0;q<n;q++)A[q][q]+=1e-10;
      const G=(a,c2,gv)=>{if(a>=0)A[a][a]+=gv;if(c2>=0)A[c2][c2]+=gv;if(a>=0&&c2>=0){A[a][c2]-=gv;A[c2][a]-=gv;}};
      const Inj=(a,c2,iv)=>{if(a>=0)rhs[a]+=iv;if(c2>=0)rhs[c2]-=iv;};
      els.forEach(e=>{const p=e.p,a=e.a,c2=e.b;
        if(p.t==='R')G(a,c2,1/Math.max(p.v,1e-6));
        else if(p.t==='C'){const g=Math.max(p.v,1e-15)/dt;G(a,c2,g);Inj(a,c2,g*e.vp);}
        else if(p.t==='SW')G(a,c2,swOn(p,t)?1e3:1e-9);
        else if(p.t==='FUSE')G(a,c2,e.blown?1e-9:500);
        else if(p.t==='D'){if(e.on){G(a,c2,50);Inj(a,c2,50*p.vf);}else G(a,c2,1e-9);}
        else if(p.t==='ISRC')Inj(a,c2,p.v);
        else if(p.t==='PV')Inj(a,c2,p.v*Math.max(0,Math.sin(Math.PI*t/T)));
        else{const j=e.j;if(a>=0){A[a][j]+=1;A[j][a]+=1;}if(c2>=0){A[c2][j]-=1;A[j][c2]-=1;}
          if(p.t==='L'){const lv=Math.max(p.v,1e-12)/dt;A[j][j]-=lv;rhs[j]=-lv*e.ip;}else{A[j][j]-=(p.t==='CELL'?Math.max(p.r,0):0);rhs[j]=p.v;}}
      });
      sol=solveMat(A,rhs,N);
      if(!sol){setLabMsg('This circuit cannot be solved. Look for a loop made only of voltage sources, cells or inductors, or a part with an unconnected end.','bad');return;}
      els.forEach(e=>{if(e.p.t==='D'){const vab=(e.a<0?0:sol[e.a])-(e.b<0?0:sol[e.b]);
        if(e.on){if(50*(vab-e.p.vf)<0){e.on=false;changed=true;}}else if(vab>e.p.vf){e.on=true;changed=true;}}});
    }while(changed&&++it<10);
    const V=q=>q<0?0:sol[q];
    for(let q=0;q<n;q++)nodeV[q][k]=sol[q];
    els.forEach(e=>{const p=e.p,vab=V(e.a)-V(e.b);let i=0;
      if(p.t==='R')i=vab/Math.max(p.v,1e-6);
      else if(p.t==='C'){i=(Math.max(p.v,1e-15)/dt)*(vab-e.vp);e.vp=vab;}
      else if(p.t==='SW')i=vab*(swOn(p,t)?1e3:1e-9);
      else if(p.t==='FUSE'){i=vab*(e.blown?1e-9:500);if(!e.blown&&Math.abs(i)>p.v){e.blown=true;blown.push(p.ref+' blew at '+fe(t,'s'));}}
      else if(p.t==='D')i=e.on?50*(vab-p.vf):vab*1e-9;
      else if(p.t==='ISRC')i=-p.v;
      else if(p.t==='PV')i=-p.v*Math.max(0,Math.sin(Math.PI*t/T));
      else{i=sol[e.j];if(p.t==='L')e.ip=i;}
      e.ev[k]=vab;e.ei[k]=i;});
  }
  const byId=new Map();els.forEach(e=>byId.set(e.p.id,e));
  LB.res={steps,dt,T,nodeV,byId,zero:new Float32Array(steps),n,netOf:(gx,gy)=>{const r=b.find(gx,gy);return gset.has(r)?-1:(nodeIdx.has(r)?nodeIdx.get(r):-1);}};
  setLabMsg(blown.length?blown.join('; ')+'. The fuse opened the circuit.':`Solved ${n} node${n===1?'':'s'} and ${els.length} part${els.length===1?'':'s'} over ${fe(T,'s')}. Click a part to plot its voltage and current.`,blown.length?'warn':'');
}

/* ---- symbols ---- */
function drawSym(x,t,x1,y1,x2,y2,o){
  x.save();
  if(t==='GND'){x.beginPath();x.moveTo(x1,y1);x.lineTo(x1,y1+9);x.stroke();[14,9,4].forEach((wd,i)=>{x.beginPath();x.moveTo(x1-wd,y1+9+i*4);x.lineTo(x1+wd,y1+9+i*4);x.stroke();});x.restore();return;}
  const Ln=Math.hypot(x2-x1,y2-y1),ang=Math.atan2(y2-y1,x2-x1),hl=Ln/2;
  x.translate((x1+x2)/2,(y1+y2)/2);x.rotate(ang);
  const bw=Math.min(Ln*0.55,44),lead=(a,c)=>{x.beginPath();x.moveTo(a,0);x.lineTo(c,0);x.stroke();},circ=()=>{x.beginPath();x.arc(0,0,11,0,7);x.stroke();};
  if(t==='R'){lead(-hl,-bw/2);lead(bw/2,hl);x.beginPath();x.moveTo(-bw/2,0);for(let i=0;i<6;i++)x.lineTo(-bw/2+bw*(i+0.5)/6,(i%2?1:-1)*6);x.lineTo(bw/2,0);x.stroke();}
  else if(t==='C'){lead(-hl,-4);lead(4,hl);[-4,4].forEach(px=>{x.beginPath();x.moveTo(px,-9);x.lineTo(px,9);x.stroke();});}
  else if(t==='CELL'){lead(-hl,-4);lead(4,hl);x.beginPath();x.moveTo(-4,-10);x.lineTo(-4,10);x.stroke();x.lineWidth=4;x.beginPath();x.moveTo(4,-5);x.lineTo(4,5);x.stroke();}
  else if(t==='V'){lead(-hl,-11);lead(11,hl);circ();x.lineWidth=1.5;x.beginPath();x.moveTo(-7,0);x.lineTo(-3,0);x.moveTo(-5,-2);x.lineTo(-5,2);x.moveTo(3,0);x.lineTo(7,0);x.stroke();}
  else if(t==='L'){lead(-hl,-bw/2);lead(bw/2,hl);x.beginPath();for(let i=0;i<4;i++){const cx=-bw/2+(i+0.5)*bw/4;x.moveTo(cx-bw/8,0);x.arc(cx,0,bw/8,Math.PI,0);}x.stroke();}
  else if(t==='SW'){const a=hl*0.45;lead(-hl,-a);lead(a,hl);[-a,a].forEach(px=>{x.beginPath();x.arc(px,0,2.5,0,7);x.fill();});x.beginPath();x.moveTo(-a,0);if(o.closed)x.lineTo(a,0);else x.lineTo(a*0.8,-a*0.9);x.stroke();}
  else if(t==='FUSE'){lead(-hl,-bw/2);lead(bw/2,hl);x.strokeRect(-bw/2,-5,bw,10);lead(-bw/2,bw/2);}
  else if(t==='D'){lead(-hl,-6);lead(7,hl);x.beginPath();x.moveTo(-6,-8);x.lineTo(-6,8);x.lineTo(7,0);x.closePath();x.stroke();x.beginPath();x.moveTo(7,-8);x.lineTo(7,8);x.stroke();}
  else if(t==='ISRC'||t==='PV'){lead(-hl,-11);lead(11,hl);circ();x.beginPath();x.moveTo(6,0);x.lineTo(-6,0);x.moveTo(-6,0);x.lineTo(-2,-3.5);x.moveTo(-6,0);x.lineTo(-2,3.5);x.stroke();
    if(t==='PV'){x.save();if(o.sun)x.strokeStyle=o.sun;for(let i=0;i<3;i++){const a=-Math.PI/2-0.5+i*0.5;x.beginPath();x.moveTo(Math.cos(a)*15,Math.sin(a)*15);x.lineTo(Math.cos(a)*20,Math.sin(a)*20);x.stroke();}x.restore();}}
  x.restore();
}
function labIcons(){const ink=css().getPropertyValue('--ink').trim();$$('#labPal canvas').forEach(cv=>{const x=cv.getContext('2d');x.clearRect(0,0,52,28);x.strokeStyle=ink;x.fillStyle=ink;x.lineWidth=1.8;x.lineCap='round';
  const t=cv.dataset.ic;if(t==='WIRE'){x.lineWidth=2;x.beginPath();x.moveTo(5,20);x.lineTo(26,20);x.lineTo(26,8);x.lineTo(47,8);x.stroke();[[5,20],[47,8]].forEach(q=>{x.beginPath();x.arc(q[0],q[1],2.6,0,7);x.fill();});}
  else if(t==='GND')drawSym(x,'GND',26,4,0,0,{});else drawSym(x,t,3,14,49,14,{closed:true});});}
function buildPalette(){const pal=$('#labPal');
  pal.innerHTML=`<button data-t="WIRE" aria-pressed="false" title="Wire (W): click a point, then click where the wire ends"><canvas width="52" height="28" data-ic="WIRE"></canvas><span>Wire</span></button>`+PAL.map(t=>`<button data-t="${t}" aria-pressed="false" title="${PT[t].n}"><canvas width="52" height="28" data-ic="${t}"></canvas><span>${PT[t].n}</span></button>`).join('');
  pal.addEventListener('click',e=>{const b=e.target.closest('button[data-t]');if(!b)return;if(b.dataset.t==='WIRE'){setTool('wire');return;}LB.rot=0;setTool('place',b.dataset.t);});labIcons();}
function setTool(t,place){LB.tool=t;LB.place=place||null;LB.wireStart=null;
  $$('#labwrap [data-tool]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.tool===t));
  $$('#labPal button').forEach(b=>b.setAttribute('aria-pressed',(t==='place'&&b.dataset.t===place)||(t==='wire'&&b.dataset.t==='WIRE')));
  if(t==='place')setLabMsg(`Placing ${PT[place].n}. Click the grid to drop it, R rotates, Esc stops.`,'');
  else if(t==='wire')setLabMsg('Wire: click a grid point, then click where the wire should end. Keep clicking to continue the wire. Esc or double-click finishes.','');}

/* ---- drawing ---- */
function drawLab(now){
  const c=setup(LAB);if(!c)return;const {x,w,h}=c;
  const gs=clamp(Math.floor(Math.min(w/40,h/20)),14,30);LB.gs=gs;LB.ox=gs;LB.oy=gs;
  const st=css(),gv=q=>st.getPropertyValue(q).trim(),ink=gv('--ink'),mu=gv('--muted'),acc=gv('--accent'),lnc=gv('--line'),sunc=gv('--sun');
  const PX=gx=>LB.ox+gx*gs,PY=gy=>LB.oy+gy*gs,cols=Math.floor((w-LB.ox)/gs),rows=Math.floor((h-LB.oy)/gs);
  x.fillStyle=lnc;for(let i=0;i<=cols;i++)for(let j=0;j<=rows;j++)x.fillRect(PX(i)-0.8,PY(j)-0.8,1.6,1.6);
  const res=LB.res,k=res?Math.min(res.steps-1,Math.floor(LB.pos*(res.steps-1))):0,tc=res?(k+1)*res.dt:0;
  paintCircuit(x,gs,LB.ox,LB.oy,'lab',k,tc);
  // ghost and previews
  if(LB.tool==='place'&&LB.place){x.save();x.globalAlpha=0.55;x.strokeStyle=acc;x.fillStyle=acc;x.lineWidth=2;const gp={t:LB.place,x:LB.g[0],y:LB.g[1],rot:LB.rot},ts=term(gp);
    if(gp.t==='GND')drawSym(x,'GND',PX(ts[0][0]),PY(ts[0][1]),0,0,{});else drawSym(x,gp.t,PX(ts[0][0]),PY(ts[0][1]),PX(ts[1][0]),PY(ts[1][1]),{closed:true,sun:sunc});x.restore();}
  if(LB.tool==='wire'||LB.tool==='probe'){x.strokeStyle=acc;x.lineWidth=1.5;x.beginPath();x.arc(PX(LB.g[0]),PY(LB.g[1]),6,0,7);x.stroke();}
  if(LB.wireStart){x.save();x.setLineDash([6,4]);x.strokeStyle=acc;x.lineWidth=2;x.beginPath();x.moveTo(PX(LB.wireStart[0]),PY(LB.wireStart[1]));x.lineTo(PX(LB.g[0]),PY(LB.wireStart[1]));x.lineTo(PX(LB.g[0]),PY(LB.g[1]));x.stroke();x.restore();}
  if(!LB.parts.length){x.fillStyle=mu;x.textAlign='center';x.textBaseline='middle';x.font='400 14px IBM Plex Sans, sans-serif';x.fillText('Blank grid. Pick a part on the left or start from a template above.',w/2,h/2);}
  const tl=res?'t = '+fe(tc,'s'):'';const te=$('#labTime');if(te.textContent!==tl)te.textContent=tl;
  const tr=labTraces();drawScope(SCV,tr.v,'V','Voltage');drawScope(SCI,tr.i,'A','Current');
}
function labTraces(){const res=LB.res,v=[],i=[];if(!res)return {v,i};let ci=0;
  const ids=LB.pins.slice();if(LB.sel!==null&&!ids.includes(LB.sel))ids.unshift(LB.sel);
  ids.forEach(pid=>{const e=res.byId.get(pid);if(!e)return;const col=TRC[ci++%TRC.length];v.push({n:e.p.ref+' across',d:e.ev,c:col});i.push({n:e.p.ref+' through',d:e.ei,c:col});});
  LB.probes.forEach((q,n)=>{const idx=res.netOf(q[0],q[1]);v.push({n:'P'+(n+1),d:idx<0?res.zero:res.nodeV[idx],c:TRC[(ci++)%TRC.length]});});
  return {v,i};}
function drawScope(cv,tr,unit,title){
  const c=setup(cv);if(!c)return;const {x,w,h}=c,st=css(),mu=st.getPropertyValue('--muted').trim(),ln=st.getPropertyValue('--line').trim(),ink=st.getPropertyValue('--ink').trim(),res=LB.res;
  x.font='11px IBM Plex Mono, monospace';x.textBaseline='top';x.textAlign='left';x.fillStyle=ink;x.fillText(title,10,6);
  if(!res||!tr.length){x.fillStyle=mu;x.fillText(res?'Select a part, pin it, or place a probe to plot it here.':'Waveforms appear once the circuit is complete.',10,30);return;}
  let lo=1e30,hi=-1e30;tr.forEach(t=>{for(let q=0;q<t.d.length;q+=2){const v=t.d[q];if(v<lo)lo=v;if(v>hi)hi=v;}});
  if(!(hi-lo>1e-12)){lo-=1;hi+=1;}const pad=(hi-lo)*0.1;lo-=pad;hi+=pad;
  const L=58,R=10,Tp=26,B=22,pw=w-L-R,ph=h-Tp-B,X=t=>L+t/res.T*pw,Y=v=>Tp+(1-(v-lo)/(hi-lo))*ph;
  x.strokeStyle=ln;x.lineWidth=1;x.fillStyle=mu;x.textAlign='right';x.textBaseline='middle';
  for(let q=0;q<=4;q++){const v=lo+(hi-lo)*q/4,yy=Y(v);x.beginPath();x.moveTo(L,yy);x.lineTo(L+pw,yy);x.stroke();x.fillText(fe(v,unit),L-6,yy);}
  x.textAlign='center';x.textBaseline='top';for(let q=0;q<=5;q++){x.fillText(fe(res.T*q/5,'s'),X(res.T*q/5),Tp+ph+5);}
  tr.forEach(t=>{x.beginPath();for(let q=0;q<t.d.length;q++){const px=X((q+1)*res.dt),py=Y(t.d[q]);q?x.lineTo(px,py):x.moveTo(px,py);}x.strokeStyle=t.c;x.lineWidth=2;x.lineJoin='round';x.stroke();});
  const k=Math.min(res.steps-1,Math.floor(LB.pos*(res.steps-1))),cx=X((k+1)*res.dt);x.strokeStyle=ink;x.lineWidth=1;x.setLineDash([3,3]);x.beginPath();x.moveTo(cx,Tp);x.lineTo(cx,Tp+ph);x.stroke();x.setLineDash([]);
  let lx=70;x.textAlign='left';x.textBaseline='top';tr.forEach(t=>{x.fillStyle=t.c;x.fillText('■ '+t.n+' '+fe(t.d[k],unit),lx,6);lx+=x.measureText('■ '+t.n+' '+fe(t.d[k],unit)).width+14;});
}

/* ---- interaction ---- */
function gpt(e){const rc=LAB.getBoundingClientRect();return [Math.round((e.clientX-rc.left-LB.ox)/LB.gs),Math.round((e.clientY-rc.top-LB.oy)/LB.gs)];}
function segDist(px,py,x1,y1,x2,y2){const dx=x2-x1,dy=y2-y1,L=dx*dx+dy*dy||1;let t=((px-x1)*dx+(py-y1)*dy)/L;t=Math.max(0,Math.min(1,t));return Math.hypot(px-(x1+t*dx),py-(y1+t*dy));}
function partAt(e){const rc=LAB.getBoundingClientRect(),px=e.clientX-rc.left,py=e.clientY-rc.top,gs=LB.gs,ox=LB.ox,oy=LB.oy;
  for(let i=LB.parts.length-1;i>=0;i--){const p=LB.parts[i],ts=term(p);
    if(p.t==='GND'){if(Math.hypot(px-(ox+ts[0][0]*gs),py-(oy+ts[0][1]*gs+10))<16)return p;continue;}
    if(segDist(px,py,ox+ts[0][0]*gs,oy+ts[0][1]*gs,ox+ts[1][0]*gs,oy+ts[1][1]*gs)<12)return p;}return null;}
function wireAt(e){const rc=LAB.getBoundingClientRect(),px=e.clientX-rc.left,py=e.clientY-rc.top,gs=LB.gs,ox=LB.ox,oy=LB.oy;
  for(let i=LB.wires.length-1;i>=0;i--){const w=LB.wires[i];if(segDist(px,py,ox+w[0]*gs,oy+w[1]*gs,ox+w[2]*gs,oy+w[3]*gs)<6)return i;}return -1;}
function addWire(a,b){if(a[0]===b[0]&&a[1]===b[1])return;labSnap();
  if(a[0]!==b[0]&&a[1]!==b[1]){LB.wires.push([a[0],a[1],b[0],a[1]],[b[0],a[1],b[0],b[1]]);}else LB.wires.push([a[0],a[1],b[0],b[1]]);labChanged();}
LAB.addEventListener('pointermove',e=>{const g=gpt(e);LB.g=g;
  if(LB.drag){const p=LB.parts.find(q=>q.id===LB.drag.id);if(p){const nx=g[0]-LB.drag.dx,ny=g[1]-LB.drag.dy;if(nx!==p.x||ny!==p.y){if(!LB.drag.moved){labSnap();LB.drag.moved=true;}p.x=nx;p.y=ny;labChanged();}}}
  LAB.style.cursor=LB.tool==='select'?((partAt(e)||wireAt(e)>=0)?'pointer':'default'):'crosshair';});
LAB.addEventListener('pointerdown',e=>{try{LAB.setPointerCapture(e.pointerId);}catch(err){}const g=gpt(e);LB.g=g;
  if(e.button===2){endTool();return;}
  if(LB.tool==='place'&&LB.place){labSnap();const p=mk(LB.place,g[0],g[1],LB.rot);LB.sel=p.id;renderProps();labChanged();return;}
  if(LB.tool==='wire'){if(!LB.wireStart)LB.wireStart=g;else{const s0=LB.wireStart;addWire(s0,g);LB.wireStart=(g[0]===s0[0]&&g[1]===s0[1])?null:g;}return;}
  if(LB.tool==='probe'){const i=LB.probes.findIndex(q=>q[0]===g[0]&&q[1]===g[1]);labSnap();if(i>=0)LB.probes.splice(i,1);else if(LB.probes.length<4)LB.probes.push(g);labChanged();return;}
  const p=partAt(e);
  if(p){LB.sel=p.id;LB.selWire=-1;LB.drag={id:p.id,dx:g[0]-p.x,dy:g[1]-p.y,moved:false};}
  else{LB.sel=null;LB.selWire=wireAt(e);}
  renderProps();});
LAB.addEventListener('pointerup',()=>{LB.drag=null;});
LAB.addEventListener('dblclick',()=>{LB.wireStart=null;});
LAB.addEventListener('contextmenu',e=>e.preventDefault());
function endTool(){if(LB.wireStart){LB.wireStart=null;return;}if(LB.tool!=='select'){setTool('select');setLabMsg('','');}else{LB.sel=null;LB.selWire=-1;renderProps();}}
function rotateSel(){if(LB.tool==='place'){LB.rot=(LB.rot+1)%4;return;}const p=selPart();if(p&&p.t!=='GND'){labSnap();p.rot=(p.rot+1)%4;labChanged();}}
function deleteSel(){if(LB.sel!==null){labSnap();LB.parts=LB.parts.filter(p=>p.id!==LB.sel);LB.pins=LB.pins.filter(i=>i!==LB.sel);LB.sel=null;renderProps();labChanged();}
  else if(LB.selWire>=0){labSnap();LB.wires.splice(LB.selWire,1);LB.selWire=-1;labChanged();}}
function renderProps(){const el=$('#labProps'),p=selPart();if(!p){el.style.display='none';return;}
  const d=PT[p.t];el.style.display='flex';
  el.innerHTML=`<h3>${p.ref} · ${d.n}</h3>`+d.p.map(f=>`<label class="pf"><span>${f.l}</span><input data-f="${f.k}" value="${fe(p[f.k],'').trim()}" inputmode="decimal" aria-label="${f.l}"><i>${f.u}</i></label>`).join('')+
  `<div class="pbtn">${p.t==='GND'?'':`<button data-a="pin">${LB.pins.includes(p.id)?'Unpin from scope':'Pin to scope'}</button><button data-a="rot">Rotate</button>`}<button data-a="del">Delete</button></div>`+
  (d.p.length?'<div style="font-size:11.5px;opacity:.7">Type values like 4.7m, 100k or 2.5u.</div>':'');}
$('#labProps').addEventListener('change',e=>{const inp=e.target.closest('input[data-f]');const p=selPart();if(!inp||!p)return;const v=pe(inp.value);if(!isFinite(v))return;labSnap();p[inp.dataset.f]=v;renderProps();labChanged();});
$('#labProps').addEventListener('click',e=>{const b=e.target.closest('button[data-a]'),p=selPart();if(!b||!p)return;const a=b.dataset.a;
  if(a==='pin'){const i=LB.pins.indexOf(p.id);if(i>=0)LB.pins.splice(i,1);else LB.pins.push(p.id);renderProps();}else if(a==='rot')rotateSel();else if(a==='del')deleteSel();});
$$('#labwrap [data-tool]').forEach(b=>b.addEventListener('click',()=>setTool(b.dataset.tool)));
$('#labRot').addEventListener('click',rotateSel);$('#labDel').addEventListener('click',deleteSel);$('#labUndo').addEventListener('click',labUndo);
$('#labRun').addEventListener('click',()=>{LB.pos=0;LB.play=true;});
$('#labSlider').addEventListener('input',e=>{LB.pos=parseFloat(e.target.value)/1000;LB.play=false;});
$('#labT').addEventListener('change',e=>{const v=pe(e.target.value);if(isFinite(v)&&v>0){LB.T=v;labChanged();}e.target.value=fe(LB.T,'').trim();});
$('#labTpl').addEventListener('change',e=>{const v=e.target.value;if(v){loadTpl(v);setLabMsg('Template loaded. Click any part to change its value.','');}e.target.value='';});
let labClr=0;$('#labClear').addEventListener('click',e=>{const b=e.currentTarget;if(!labClr){b.textContent='Click again to clear';labClr=setTimeout(()=>{labClr=0;b.textContent='Clear';},2500);return;}
  clearTimeout(labClr);labClr=0;b.textContent='Clear';labSnap();LB.parts=[];LB.wires=[];LB.probes=[];LB.pins=[];LB.sel=null;LB.selWire=-1;renderProps();labChanged();});
document.addEventListener('keydown',e=>{if(vmode!=='lab')return;const tg=e.target.tagName||'';if(tg==='INPUT'||tg==='SELECT'||tg==='TEXTAREA')return;
  if(e.key==='r'||e.key==='R')rotateSel();else if(e.key==='Delete'||e.key==='Backspace'){deleteSel();e.preventDefault();}
  else if(e.key==='Escape')endTool();else if(e.key==='w'||e.key==='W')setTool('wire');else if(e.key==='v'||e.key==='V')setTool('select');
  else if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){labUndo();e.preventDefault();}});


function paintCircuit(x,gs,ox,oy,mode,k,tc){
  const st=css(),gv=q=>st.getPropertyValue(q).trim(),ink=gv('--ink'),mu=gv('--muted'),acc=gv('--accent'),sunc=gv('--sun');
  const PX=gx=>ox+gx*gs,PY=gy=>oy+gy*gs,res=LB.res;
  const roles=mode==='pack'?labExtract().roles:null,kk=Math.min(1439,Math.round(tMin));
  const packClosed=p=>EV.S.r.pl[kk]>0;
  const packSub=p=>{const role=roles.get(p.id),R=EV.S.r,C=EV.c,V=R.V[kk],I=R.I[kk];
    if(role==='cell')return fmt(R.soc[kk])+'% · '+(I>=0?'+':'')+fmt(I,1)+' A';
    if(role==='fuse')return fmt(Math.abs(I),1)+' A';
    if(role==='shunt')return fmt(Math.abs(I)*C.rsh,1)+' mV';
    if(role==='r1'||role==='c1')return fmt(R.V1[kk]*1000,0)+' mV';
    if(role==='bus')return fmt(V,1)+' V';
    if(role==='load')return fmt(R.Idis[kk],1)+' A';
    if(role==='bal')return R.Pb[kk]>0?'bleeding':'idle';
    return '';};
  x.lineCap='round';x.lineJoin='round';x.lineWidth=2;
  LB.wires.forEach((wr,i)=>{x.strokeStyle=i===LB.selWire?acc:ink;x.beginPath();x.moveTo(PX(wr[0]),PY(wr[1]));x.lineTo(PX(wr[2]),PY(wr[3]));x.stroke();});
  const deg=new Map(),seen=new Set(),inc=(a,b)=>{deg.set(a,(deg.get(a)||0)+1);deg.set(b,(deg.get(b)||0)+1);};
  LB.wires.forEach(wr=>{let X=wr[0],Y=wr[1];const dx=Math.sign(wr[2]-X),dy=Math.sign(wr[3]-Y);let q=0;
    while((X!==wr[2]||Y!==wr[3])&&q++<600){const a=X+','+Y,b=(X+dx)+','+(Y+dy),ek=a<b?a+'|'+b:b+'|'+a;if(!seen.has(ek)){seen.add(ek);inc(a,b);}X+=dx;Y+=dy;}});
  LB.parts.forEach(p=>term(p).forEach(t=>{const kk=t[0]+','+t[1];deg.set(kk,(deg.get(kk)||0)+1);}));
  x.fillStyle=ink;deg.forEach((v,kk)=>{if(v>=3){const q=kk.split(',');x.beginPath();x.arc(PX(+q[0]),PY(+q[1]),3.8,0,7);x.fill();}});
  const font1='600 11px IBM Plex Mono, monospace',font2='400 10.5px IBM Plex Mono, monospace';
  const txt=(t,px,py,col,al,f)=>{x.fillStyle=col;x.textAlign=al;x.textBaseline='middle';x.font=f;x.fillText(t,px,py);};
  LB.parts.forEach(p=>{const ts=term(p),sel=p.id===LB.sel,col=sel?acc:ink;x.strokeStyle=col;x.fillStyle=col;x.lineWidth=2;
    if(p.t==='GND'){drawSym(x,'GND',PX(ts[0][0]),PY(ts[0][1]),0,0,{});return;}
    drawSym(x,p.t,PX(ts[0][0]),PY(ts[0][1]),PX(ts[1][0]),PY(ts[1][1]),{closed:mode==='pack'?packClosed(p):(p.t==='SW'?(tc>=p.tc&&(!p.to||tc<p.to)):false),sun:sunc});
    ts.forEach(t=>{x.beginPath();x.arc(PX(t[0]),PY(t[1]),2.4,0,7);x.fill();});
    const mx=(PX(ts[0][0])+PX(ts[1][0]))/2,my=(PY(ts[0][1])+PY(ts[1][1]))/2,hor=p.rot%2===0;
    const vtxt={R:fe(p.v,'Ω'),C:fe(p.v,'F'),L:fe(p.v,'H'),CELL:fe(p.v,'V')+' · '+fe(p.r,'Ω'),V:fe(p.v,'V'),SW:'on '+fe(p.tc,'s'),FUSE:fe(p.v,'A'),D:'',ISRC:fe(p.v,'A'),PV:'pk '+fe(p.v,'A')}[p.t];
    const cur=mode==='pack'?packSub(p):(res&&res.byId.get(p.id)?fe(res.byId.get(p.id).ei[k],'A'):'');
    if(hor){txt(p.ref+' '+vtxt,mx,my-17,col,'center',font1);if(cur)txt(cur,mx,my+17,mu,'center',font2);}
    else{txt(p.ref+' '+vtxt,mx+16,my-6,col,'left',font1);if(cur)txt(cur,mx+16,my+9,mu,'left',font2);}
  });
  // probes
  if(mode==='lab')LB.probes.forEach((q,i)=>{const px=PX(q[0]),py=PY(q[1]);x.strokeStyle=sunc;x.fillStyle=sunc;x.lineWidth=2;x.beginPath();x.moveTo(px,py-7);x.lineTo(px+6,py);x.lineTo(px,py+7);x.lineTo(px-6,py);x.closePath();x.stroke();
    const idx=res?res.netOf(q[0],q[1]):-1,vv=res?(idx<0?0:res.nodeV[idx][k]):null;txt('P'+(i+1)+(vv===null?'':' '+fe(vv,'V')),px+9,py-11,sunc,'left',font1);});
}

/* ---- link between the Circuit Lab and the pack ---- */
function labExtract(){
  const roles=new Map(),notes=[],b=labBuild(),gset=new Set(LB.parts.filter(p=>p.t==='GND').map(p=>b.tn.get(p.id)[0]));
  const nets=p=>b.tn.get(p.id),isG=r=>gset.has(r),by=t=>LB.parts.filter(p=>p.t===t);
  const cell=by('CELL')[0];
  if(!cell)return {ok:false,roles,notes:['The drawing has no battery cell. Add one in the Circuit Lab.'],found:{}};
  roles.set(cell.id,'cell');
  const R=by('R'),C=by('C'),touchG=p=>nets(p).some(isG),same=(p,q)=>{const a=nets(p),c=nets(q);return (a[0]===c[0]&&a[1]===c[1])||(a[0]===c[1]&&a[1]===c[0]);};
  const f={cell};
  f.bal=R.find(r=>same(r,cell));if(f.bal)roles.set(f.bal.id,'bal');
  for(const r of R){if(roles.has(r.id)||touchG(r))continue;const c=C.find(q=>!roles.has(q.id)&&same(r,q));if(c){f.r1=r;f.c1=c;roles.set(r.id,'r1');roles.set(c.id,'c1');break;}}
  f.bus=C.filter(q=>!roles.has(q.id)&&touchG(q)).sort((a,c)=>c.v-a.v)[0];if(f.bus)roles.set(f.bus.id,'bus');
  f.fuse=by('FUSE')[0];if(f.fuse)roles.set(f.fuse.id,'fuse');
  f.load=R.find(r=>!roles.has(r.id)&&touchG(r));if(f.load)roles.set(f.load.id,'load');
  f.shunt=R.find(r=>!roles.has(r.id)&&!touchG(r));if(f.shunt)roles.set(f.shunt.id,'shunt');
  f.sw=by('SW')[0];if(f.sw)roles.set(f.sw.id,'sw');
  const ign=LB.parts.filter(p=>p.t!=='GND'&&!roles.has(p.id)).map(p=>p.ref);
  if(ign.length)notes.push('Not used by the pack model: '+ign.join(', '));
  return {ok:true,roles,notes,found:f};
}
function labApply(quiet){
  quiet=quiet===true;const ex=labExtract();if(!ex.ok){if(quiet)return;LB.applyNote=ex.notes[0];setLabMsg(ex.notes[0],'warn');return;}
  const f=ex.found,cell=CELLS[S.cell],ch=[],cl=(v,a,b,nm)=>{const c=clamp(v,a,b);if(c!==v)ch.push(nm+' limited to '+fe(c,''));return c;};
  const nS=clamp(Math.round(f.cell.v/cell.V),1,8);S.Ns=nS;ch.push(nS+'S');
  const conn=CONN[S.conn],base=nS*cell.R/S.Np;S.r0x=cl((f.cell.r-(nS+1)*conn.rc)/base,0.5,3,'R0 factor');ch.push('R0 ×'+fmt(S.r0x,2));
  if(f.shunt){S.hasShunt=1;S.rsh=cl(f.shunt.v*1000,0.5,10,'shunt');ch.push('shunt '+fmt(S.rsh,1)+' mΩ');}else{S.hasShunt=0;ch.push('no shunt');}
  if(f.r1){S.r1=cl(f.r1.v*1000*S.Np/nS,1,30,'R1');S.c1=cl(f.c1.v*nS/S.Np,100,20000,'C1');ch.push('R1 '+fmt(S.r1,1)+' mΩ, C1 '+fmt(S.c1)+' F');}else{S.r1=1;S.c1=100;ch.push('no R1‖C1 pair');}
  if(f.bus){S.hasCap=1;S.cbus=cl(f.bus.v*1000,0.1,50,'bus capacitor');ch.push('bus capacitor '+fmt(S.cbus,1)+' mF');}else{S.hasCap=0;ch.push('no bus capacitor');}
  if(f.fuse){S.hasFuse=1;S.fuse=cl(f.fuse.v,5,100,'fuse');ch.push('fuse '+fmt(S.fuse)+' A');}else{S.hasFuse=0;ch.push('no fuse');}
  if(f.bal&&S.bms!=='none'){S.bal=1;S.rbal=cl(f.bal.v,10,200,'balancing R');ch.push('balancing '+fmt(S.rbal)+' Ω');}else{S.bal=0;ch.push(f.bal?'balancing needs a BMS':'no balancing resistor');}
  if(f.load&&f.load.v>0){S.P=Math.round(cl(f.cell.v*f.cell.v/f.load.v,1,500,'load power')*10)/10;ch.push('load '+fmt(S.P)+' W');}
  syncInputs();renderTray();recompute();
  const msg='Applied to the pack: '+ch.join(', ')+'.'+(ex.notes.length?' '+ex.notes[0]+'.':'');
  LB.applyNote=msg;if(!quiet)setLabMsg(msg,'');setStatus(msg);
}
function drawPackLab(x,w,h){
  hits=[];const st=css(),mu=st.getPropertyValue('--muted').trim(),ink=st.getPropertyValue('--ink').trim(),ex=labExtract();
  x.font='500 13px IBM Plex Sans, sans-serif';x.textAlign='center';x.textBaseline='middle';x.fillStyle=mu;
  if(!LB.parts.length||!ex.ok){x.fillText(!LB.parts.length?'Your Circuit Lab drawing is empty. Open the Circuit Lab, draw a circuit with a battery cell, then come back.':ex.notes[0],w/2,h/2,w-32);return;}
  let x0=1e9,x1=-1e9,y0=1e9,y1=-1e9;
  const ext=(px,py)=>{x0=Math.min(x0,px);x1=Math.max(x1,px);y0=Math.min(y0,py);y1=Math.max(y1,py);};
  LB.parts.forEach(p=>term(p).forEach(t=>ext(t[0],t[1])));LB.wires.forEach(q=>{ext(q[0],q[1]);ext(q[2],q[3]);});
  const rw=w-24,rh=h-170,bw=x1-x0+6,bh=y1-y0+4,gs=clamp(Math.min(rw/bw,rh/bh),12,34);
  const ox=12+Math.max(0,(rw-bw*gs)/2)-x0*gs+gs,oy=90+Math.max(0,(rh-bh*gs)/2)-y0*gs+gs*1.5;
  paintCircuit(x,gs,ox,oy,'pack',0,0);
  x.font='400 12.5px IBM Plex Sans, sans-serif';x.fillStyle=mu;x.textAlign='center';x.textBaseline='middle';
  x.fillText(LB.applyNote||'Your Circuit Lab drawing with live values from the 24-hour pack simulation. Press "Apply drawing to pack" to use its part values in the pack design.',w/2,h-42,w-32);
}
function syncSchSrc(){$$('#schsrc [data-src]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.src===schSrc));$('#schApply').hidden=schSrc!=='lab';}
$('#schsrc').addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;
  if(b.dataset.src){schSrc=b.dataset.src;syncSchSrc();closeEdit();}else if(b.id==='schApply')labApply();});
$('#labApply').addEventListener('click',()=>labApply());
function syncLive(){const b=$('#labLive');b.setAttribute('aria-pressed',!!LB.live);}
$('#labLive').addEventListener('click',()=>{LB.live=!LB.live;try{localStorage.setItem('bds.live',LB.live?'1':'0');}catch(e){}syncLive();
  if(LB.live){if(labExtract().ok){schSrc='lab';syncSchSrc();labApply();}else setLabMsg('Live link is on. Add a battery cell to the drawing and the pack will follow your edits.','');}
  else setLabMsg('Live link is off. Press Apply to pack to copy the drawing into the pack when you want.','');});
$('#labShow').addEventListener('click',()=>{schSrc='lab';syncSchSrc();setVMode('circuit');});

/* ---------------- playback + modals ---------------- */
function setPlay(v){playing=v;$('#playIco').innerHTML=v?'<path d="M3.5 2.5h3.5v11H3.5zM9 2.5h3.5v11H9z" fill="#fff"/>':'<path d="M4 2.5v11l9-5.5z" fill="#fff"/>';}
const _sp=setPlay;setPlay=function(v){playing=v;_sp(v);};
function onDone(){_sp(false);const E=EV;setStatus(E.fails?`Simulation complete: ${E.fails} constraint${E.fails>1?'s':''} failed. Open Results for fixes.`:`Simulation complete: all ${E.checks.length} constraints pass. Daily surplus ${fmt(E.surplus)} Wh.`);}
$('#play').addEventListener('click',()=>{if(tMin>=1438)tMin=0;setPlay(!playing);});
$('#tslider').addEventListener('input',e=>{tMin=clamp(parseFloat(e.target.value)*60,0,1439);setPlay(false);dirty=true;});
function runSim(){tMin=0;setPlay(true);setStatus('Running 24 hours of simulated time…');}
$('#run').addEventListener('click',runSim);

function openModal(id){$(id).hidden=false;const b=$(id).querySelector('[data-close]');if(b)b.focus();}
function closeModals(){$$('.modal').forEach(m=>m.hidden=true);}
$$('.modal').forEach(m=>m.addEventListener('click',e=>{if(e.target===m||e.target.closest('[data-close]'))closeModals();}));
document.addEventListener('keydown',e=>{if(e.key==='Escape'){closeModals();$('#settings').hidden=true;}});
$('#helpBtn').addEventListener('click',()=>openModal('#helpModal'));
$('#gearBtn').addEventListener('click',()=>{const s=$('#settings');s.hidden=!s.hidden;$('#gearBtn').setAttribute('aria-expanded',!s.hidden);});

function setStep(s){$$('#steps button').forEach(b=>b.setAttribute('aria-current',b.dataset.step===s));}
$('#steps').addEventListener('click',e=>{
  const b=e.target.closest('button');if(!b)return;const s=b.dataset.step;setStep(s);
  if(s==='setup'){showLeft('load');setVMode('3d');$('#inputs').scrollIntoView({behavior:'smooth',block:'nearest'});}
  if(s==='design'){showLeft('circuit');tray='circ';renderTray();setVMode('circuit');$('.comps').scrollIntoView({behavior:'smooth',block:'nearest'});}
  if(s==='simulate'){runSim();viewEl.scrollIntoView({behavior:'smooth',block:'nearest'});}
  if(s==='compare')openCompare();
  if(s==='results')openResults();
  if(s==='decide')openDecide();
});
$('#cmpBtn').addEventListener('click',()=>{setStep('compare');openCompare();});

function cfgText(c){return `${c.Ns}S${c.Np}P ${CELLS[c.cell].name}`;}
function openCompare(){
  const ev={A:evaluate(slots.A),B:evaluate(slots.B),C:evaluate(slots.C)},ks=['A','B','C'],col={A:'var(--c-a)',B:'var(--c-b)',C:'var(--c-c)'};
  const rowsDef=[
    ['Design',e=>cfgText(e.c)],['Extras',e=>[BMS[e.c.bms].name,ENCL[e.c.encl].name,e.c.sink?'heat sink':'',e.c.fan?'fan':''].filter(Boolean).join(', ')],
    ['Pack voltage',e=>fmt(e.nomV,1)+' V'],['Energy',e=>fmt(e.Enom)+' Wh',e=>e.Enom,1],['Mass',e=>fmt(e.p.mass,1)+' kg',e=>e.p.mass,-1],
    ['Cost',e=>rs(e.p.cost),e=>e.p.cost,-1],['Peak cell temp',e=>fmt(e.S.Tmax,1)+' °C',e=>e.S.Tmax,-1],['Lowest SOC',e=>fmt(e.S.smn*100)+' %',e=>e.S.smn,1],['Full recharge',e=>chargeH(e)==null?'not full':fmt(chargeH(e),1)+' h',e=>chargeH(e)==null?99:chargeH(e),-1],
    ['Daily surplus',e=>(e.surplus>=0?'+':'')+fmt(e.surplus)+' Wh',e=>e.surplus,1],['Service life',e=>fmt(e.life.years,1)+' yr',e=>e.life.years,1],['Checks passed',e=>`${e.checks.length-e.fails} of ${e.checks.length}`,e=>-e.fails,1]
  ];
  let h='<div class="lab"></div>'+ks.map(k=>`<div class="h"><i class="sw" style="background:${col[k]}"></i>Design ${k}</div>`).join('');
  rowsDef.forEach(r=>{
    let best=null;if(r[2]){const vals=ks.map(k=>r[2](ev[k])*r[3]);best=Math.max(...vals);}
    h+=`<div class="lab">${r[0]}</div>`+ks.map(k=>`<div class="${best!==null&&r[2](ev[k])*r[3]===best?'best':''} ${r[0]==='Design'?'':'num'}">${r[1](ev[k])}</div>`).join('');
  });
  h+='<div class="lab">Actions</div>'+ks.map(k=>`<div><div class="slotbtns"><button data-save="${k}">Save current here</button><button data-load="${k}">Load into studio</button></div></div>`).join('');
  $('#cmpGrid').innerHTML=h;openModal('#cmpModal');
}
$('#cmpGrid').addEventListener('click',e=>{
  const b=e.target.closest('button');if(!b)return;
  if(b.dataset.save){slots[b.dataset.save]={...S};openCompare();}
  if(b.dataset.load){Object.assign(S,slots[b.dataset.load]);syncInputs();renderTray();recompute();closeModals();setStatus(`Design ${b.dataset.load} loaded.`);}
});
function openResults(){
  const E=EV,adv=[];
  if(E.S.Eun>=1){ if(E.S.Eh<E.S.Eload+E.S.Ebase)adv.push(`Solar harvest (${fmt(E.S.Eh)} Wh) is below daily use (${fmt(E.S.Eload+E.S.Ebase)} Wh). Raise the PV rating or shorten the runtime.`);else adv.push(`The pack ran flat before the load finished. Add a parallel string or raise the max DoD.`);}
  else if(E.usable<E.need)adv.push(`Usable energy ${fmt(E.usable)} Wh is under the ${fmt(E.need)} Wh you need. Add a parallel string.`);
  if(E.S.Tmax>S.tlim)adv.push(`Peak cell temperature is ${fmt(E.S.Tmax,1)} °C. Add a heat sink or fan, switch to an aluminium case, or shade the pack.`);
  if(E.S.Tmin<0)adv.push(`Cells drop below 0 °C. Charging cold lithium cells damages them; add insulation or a heater.`);
  if(!E.checks[1].ok)adv.push(`Cell current is over its C-rate limit. Add parallel cells, lower the charging current, or fit a BMS.`);
  if(!E.checks[0].ok)adv.push(`Pack voltage leaves the cell window. Check the series count against the chemistry.`);
  if(!E.checks[4].ok)adv.push(`Over budget by ${rs(E.p.cost-S.budget)}. Try the cheaper LFP 26650, drop cooling, or use a basic BMS.`);
  if(!E.checks[5].ok)adv.push(`Circuit protection: ${E.checks[5].d}. Adjust it in the Circuit tab or click the part in the circuit view.`);
  if(!E.fails){
    adv.push(`All checks pass with ${fmt(E.surplus)} Wh of daily surplus.`);
    if(S.Np>1){const t=evaluate({...S,Np:S.Np-1});if(!t.fails&&!t.req.some(r=>r[3]==='Fail'))adv.push(`${S.Ns}S${S.Np-1}P also passes and saves ${rs(E.p.cost-t.p.cost)}.`);}
  }
  $('#resBody').innerHTML=`<div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap"><span class="pill ${E.fails?'bad':''}" style="font-size:14px">${E.fails?E.fails+' check'+(E.fails>1?'s':'')+' failed':'All checks pass'}</span><span style="color:var(--muted)">${cfgText(S)} · ${fmt(E.nomV,1)} V · ${fmt(E.Enom)} Wh · ${rs(E.p.cost)}</span></div>
  <div class="stats" style="grid-template-columns:repeat(auto-fit,minmax(150px,1fr))">${[['Peak cell temp',fmt(E.S.Tmax,1)+' °C'],['Lowest SOC',fmt(E.S.smn*100)+' %'],['Solar harvested',fmt(E.S.Eh)+' Wh'],['Daily surplus',(E.surplus>=0?'+':'')+fmt(E.surplus)+' Wh'],['Service life',fmt(E.life.years,1)+' yr'],['Cost per kWh',rs(E.p.cost/E.Enom*1000)]].map(a=>`<div class="stat"><small>${a[0]}</small><b>${a[1]}</b></div>`).join('')}</div>
  <h3>Constraint checks</h3><div>${E.checks.map(c=>`<div class="crow" style="grid-template-columns:1fr auto"><div>${c.k}<small>${c.d}</small></div><span class="${c.ok?'ok':'no'}">${c.ok?'Pass':'Fail'}</span></div>`).join('')}</div>
  <h3>Requirements R1–R10</h3>${reqHTML(E)}
  <h3>What to change</h3><ul class="adv">${adv.map(a=>`<li>${a}</li>`).join('')}</ul>`;
  openModal('#resModal');
}


/* ---------------- Decision engine: gate, ranking, BMS log, validation, sweep, sensitivity, export ---------------- */
const WT={safe:30,cost:20,energy:20,life:15,size:15},WN={safe:'Safety & temperature margin',cost:'Cost',energy:'Usable energy',life:'Life indicator',size:'Size / weight'};
function inputErrors(c){const er=[],num=(k,n,lo,hi)=>{const v=c[k];if(v===undefined||v===null||v===''||!isFinite(v))er.push(`${n} is missing or not a number`);else if(v<lo||v>hi)er.push(`${n} must be between ${lo} and ${hi}`);};
  num('P','Load power',0.1,5000);num('hours','Runtime',0.1,24);num('Ns','Series cells',1,16);num('Np','Parallel cells',1,40);num('dod','Max DoD',1,100);num('budget','Budget',1,1e7);num('Ppv','PV rated power',0,700);num('Tamb','Ambient temperature',-30,60);
  if(!CELLS[c.cell])er.push('Cell type not selected');return er;}
function chargeH(e){return isFinite(e.tchg)?e.tchg:null;}
function chargeH_old(e){const r=e.S.r;let st=-1;for(let m=0;m<1440;m++)if(r.sun[m]>0){st=m;break;}if(st<0)return null;for(let m=st;m<1440;m++)if(r.soc[m]>=99)return (m-st)/60;return null;}
const HARD=['Voltage limits','Current limits','Temperature limits','Circuit protection'];
let dtab='rank',dcache={};
function scoreOf(e){const c=e.c,cov=c.bms==='smart'?1:c.bms==='basic'?.6:0,tm=clamp((c.tlim-e.S.Tmax)/(c.tlim-25),0,1);
  const pt={safe:.5*tm+.5*cov*(e.checks[5].ok?1:.5),cost:clamp((c.budget-e.p.cost)/(.4*c.budget),0,1),energy:.5*clamp(e.usable/e.need/1.5,0,1)+.2*clamp(e.surplus/e.need,0,1)+.3*(chargeH(e)==null?0:clamp(1-(chargeH(e)-1)/8,0,1)),life:clamp(e.life.years/15,0,1),size:clamp(1-e.p.mass/8,0,1)};
  const sw=Object.values(WT).reduce((a,b)=>a+b,0)||1,tot=Object.keys(WT).reduce((a,k)=>a+WT[k]*pt[k],0)/sw*100;
  const hard=e.checks.filter(x=>!x.ok&&HARD.includes(x.k)),soft=e.checks.filter(x=>!x.ok&&!HARD.includes(x.k)).concat(e.req.filter(r=>r[3]==='Fail').map(r=>({k:r[0],d:r[2]})));
  return {pt,tot,hard,soft,status:hard.length?'Rejected (safety gate)':soft.length?'Unmet requirement':'Feasible'};}
function rankAll(cfgs){return Object.keys(cfgs).map(k=>{const e=evaluate(cfgs[k]);return {k,e,...scoreOf(e)};});}
function pick(rs){const f=rs.filter(r=>!r.hard.length&&!r.soft.length).sort((a,b)=>b.tot-a.tot);return f[0]||null;}
const sc=(ok)=>ok?'g':'r';
function tabRank(){const RK=rankAll(slots),best=pick(RK),ord=RK.slice().sort((a,b)=>b.tot-a.tot);
  let h=`<p>Safety gate first: any hard-limit failure (voltage, current, temperature, circuit protection) rejects a design. Feasible designs are then scored with the weights below.</p><div class="wts">${Object.keys(WT).map(k=>`<label>${WN[k]} <input type="number" min="0" max="100" data-w="${k}" value="${WT[k]}">%</label>`).join('')}<small>${Object.values(WT).reduce((a,b)=>a+b,0)}% total (normalised)</small></div>
  <table class="dt"><tr><th>Design</th><th>Status</th><th>Score</th><th>Safety</th><th>Cost</th><th>Energy · recharge</th><th>Life</th><th>Size</th><th>Reason</th></tr>${ord.map(r=>`<tr><td><b>${r.k}</b> ${cfgText(r.e.c)}</td><td class="${r.hard.length?'r':r.soft.length?'y':'g'}">${r.status}</td><td>${r.hard.length?'0 (gated)':fmt(r.tot,1)}</td>${['safe','cost','energy','life','size'].map(k=>`<td>${fmt(r.pt[k]*100)}${k==='energy'?' · '+(chargeH(r.e)==null?'not full':fmt(chargeH(r.e),1)+' h'):''}</td>`).join('')}<td>${[...r.hard,...r.soft].map(x=>x.k+': '+x.d).join('; ')||'all checks pass'}</td></tr>`).join('')}</table>`;
  if(best){const o=ord.filter(r=>r!==best&&!r.hard.length),ru=o[0],e=best.e,tr=[];
    if(ru){const dc=e.p.cost-ru.e.p.cost,dt=ru.e.S.Tmax-e.S.Tmax;tr.push(`vs Design ${ru.k}: ${dc>=0?'costs '+rs(dc)+' more':'saves '+rs(-dc)}, ${dt>=0?fmt(dt,1)+' °C cooler':fmt(-dt,1)+' °C hotter'}, ${fmt(e.p.mass-ru.e.p.mass,2)} kg mass difference.`);}
    tr.push(`Peak estimated cell temperature ${fmt(e.S.Tmax,1)} °C against the ${e.c.tlim} °C limit (margin ${fmt(e.c.tlim-e.S.Tmax,1)} °C). Temperatures are model estimates, not measurements.`);
    h+=`<div class="rec"><b>Recommended: Design ${best.k}</b> (${cfgText(e.c)}, score ${fmt(best.tot,1)}).<ul class="adv"><li>Passes all ${e.checks.length} checks; usable ${fmt(e.usable)} Wh vs ${fmt(e.need)} Wh needed; daily surplus ${fmt(e.surplus)} Wh.</li>${tr.map(x=>`<li>${x}</li>`).join('')}<li>Assumptions: lumped thermal model, preset thermal and cost values, one representative day. Preliminary design only, not certified safety validation.</li></ul></div>`;}
  else h+=`<div class="rec" style="border-color:#dc262688"><b>No feasible design.</b> Every design fails a hard limit or a requirement. See the reasons above, then adjust cooling, protection or capacity.</div>`;
  return h;}
function bmsLog(e){const r=e.S.r,c=e.c,cell=e.p.cell,N=c.Ns,ev=[],defs=[
  ['Cell over-voltage',(m)=>r.V[m]/N>cell.vmax,'critical','Stop charging'],['Cell under-voltage',(m)=>r.V[m]/N<cell.vmin&&r.Idis[m]>0,'critical','Stop discharging'],
  ['Charge over-current',(m)=>r.Ich[m]/c.Np>cell.chg*cell.Ah+.001,'warning','Warn / limit charge'],['Discharge over-current',(m)=>r.Idis[m]/c.Np>cell.dis*cell.Ah+.001,'warning','Warn / cut load'],
  ['Over-temperature',(m)=>r.T[m]>c.tlim,'critical','Warn / stop'],['Cold charging (<0 °C)',(m)=>r.T[m]<0&&r.Ich[m]>0,'critical','Block charging'],['Low SOC',(m)=>r.soc[m]<100-c.dod+2,'info','Low SOC alert'],['Load unserved (SOC floor)',(m)=>r.pl[m]===0&&r.Idis[m]>0&&r.soc[m]<=100-c.dod+.3,'warning','Load cut-off']];
  defs.forEach(([n,f,sev,act])=>{let first=-1,cnt=0,prev=false;for(let m=0;m<1440;m++){const x=f(m);if(x){cnt++;if(first<0)first=m;}prev=x;}if(cnt)ev.push({n,sev,act,first,mins:cnt});});
  if(c.bms==='none')ev.push({n:'No BMS fitted',sev:'critical',act:'No cut-offs exist; protections are not simulated',first:0,mins:1440});
  if(!c.hasFuse)ev.push({n:'No fuse in main current path',sev:'critical',act:'Add a fuse',first:0,mins:1440});
  return ev;}
function tabBms(){const RK=rankAll(slots);return `<p>Virtual BMS: each rule is checked at every minute of the simulated day using the selected cell's datasheet limits.</p>`+RK.map(r=>{const ev=bmsLog(r.e);return `<h3>Design ${r.k}: ${ev.length?ev.length+' triggered':'no triggers'}</h3>`+(ev.length?`<table class="dt"><tr><th>Event</th><th>Severity</th><th>First at</th><th>Duration</th><th>Response</th></tr>${ev.map(x=>`<tr><td>${x.n}</td><td class="${x.sev==='critical'?'r':x.sev==='warning'?'y':''}">${x.sev}</td><td>${String(Math.floor(x.first/60)).padStart(2,'0')}:${String(x.first%60).padStart(2,'0')}</td><td>${x.mins>=1440?'always':fmt(x.mins/60,1)+' h'}</td><td>${x.act}</td></tr>`).join('')}</table>`:'<p class="g">All BMS rules stayed within limits.</p>');}).join('');}
function valTests(e){const c=e.c,cell=e.p.cell,S0=e.S,T=[],add=(n,a,b,tol,u)=>T.push({n,a,b,u,ok:Math.abs(a-b)<=tol*Math.max(1e-9,Math.abs(a))});
  const V=c.Ns*cell.V,C=c.Np*cell.Ah,En=V*C,Rh=c.Ns*cell.R*c.r0x/c.Np;
  add('V_pack = Ns·V_cell',V,e.nomV,.001,'V');add('C_pack = Np·C_cell',C,e.cap,.001,'Ah');add('E_nom = Ns·Np·V·C',En,e.Enom,.001,'Wh');add('E_use = E_nom·DoD',En*c.dod/100,e.usable,.001,'Wh');
  const Rm=S0.r.R[Math.round(S0.r.R.length*0.5)];add('R_pack ≈ Ns·R_cell/Np (engine adds strips, shunt, temperature)',Rh,Rm,.5,'Ω');
  const Ip=loadW(c)/V;let mx=0;for(let m=0;m<1440;m++)if(S0.r.pl[m]>0)mx=Math.max(mx,S0.r.Idis[m]);add('I_pack ≈ P_load / V_pack (peak night discharge)',Ip,mx,.35,'A');
  let Im=0,mi=0;for(let m=0;m<1440;m++)if(Math.abs(S0.r.I[m])>Im){Im=Math.abs(S0.r.I[m]);mi=m;}const Pl=Im*Im*Rh,Qm=Im*Im*S0.r.R[mi];add('P_loss = I²·R_pack (at peak current, hand R vs engine R)',Pl,Qm,.5,'W');
  const Ta=c.Tamb,Tm=S0.Tmax;T.push({n:'T_est within physical bounds (T_amb ≤ T_max ≤ T_amb + 40 °C)',a:Ta,b:Tm,u:'°C',ok:Tm>=Ta-6&&Tm<=Ta+40});
  {const g=geom(c),ab=g.Asun*c.irr*e.p.e.abs*c.mount/1,n=1440;let q=0,G=0,ta=0,su=0;for(let m=0;m<n;m++){q+=S0.r.Q[m];G+=S0.r.G[m];ta+=S0.r.Ta[m];su+=S0.r.sun[m];}q/=n;G/=n;ta/=n;su/=n;const dT=(q+ab*su)/G,Te=ta+dT;T.push({n:'ΔT ≈ Q·R_th and T_est = T_amb + ΔT (daily mean, R_th = 1/G)',a:Te,b:S0.Tavg,u:'°C',ok:Math.abs(Te-S0.Tavg)<=4});}
  T.push({n:'Energy balance: harvested − load − BMS ≈ surplus',a:S0.Eh-S0.Eload-S0.Ebase,b:e.surplus,u:'Wh',ok:Math.abs(S0.Eh-S0.Eload-S0.Ebase-e.surplus)<1});
  T.push({n:'SOC stays within 0–100 %',a:0,b:S0.smn*100,u:'%',ok:S0.smn>=0&&S0.smx<=1});
  T.push({n:'Repeatability (rerun gives same T_max)',a:Tm,b:evaluate(c).S.Tmax,u:'°C',ok:true});T[T.length-1].ok=Math.abs(T[T.length-1].a-T[T.length-1].b)<1e-6;
  return T;}
function tabVal(){const e=EV,T=valTests(e),np=T.filter(x=>x.ok).length;return `<p>Current studio design (${cfgText(S)}): hand-calculated equations from the case study compared with the simulation engine. Tolerances are wide where the engine adds effects the simple formula ignores. Spreadsheet or datasheet checks are still needed for full validation.</p><p><b class="${np===T.length?'g':'y'}">${np} of ${T.length} tests pass</b></p><table class="dt"><tr><th>Test</th><th>Hand / reference</th><th>Engine</th><th>Result</th></tr>${T.map(x=>`<tr><td>${x.n}</td><td>${fmt(x.a,3)} ${x.u}</td><td>${fmt(x.b,3)} ${x.u}</td><td class="${sc(x.ok)}">${x.ok?'PASS':'FAIL'}</td></tr>`).join('')}</table>`;}
const JW={t:40,m:30,c:30};
function sweepRows(){const rows=[];for(let ns=3;ns<=6;ns++)for(let np=2;np<=8;np++){const c={...S,Ns:ns,Np:np},e=evaluate(c),s=scoreOf(e),J=JW.t/100*e.S.Tmax/c.tlim+JW.m/100*e.p.mass/5+JW.c/100*e.p.cost/c.budget;rows.push({ns,np,e,s,J});}return rows;}
function tabSweep(){const rows=sweepRows(),feas=rows.filter(r=>!r.s.hard.length&&!r.s.soft.length),best=feas.slice().sort((a,b)=>a.J-b.J)[0];
  return `<p>Grid search over series × parallel counts using the current studio settings. Objective J = w_t·(T_max/T_lim) + w_m·(M/5 kg) + w_c·(C/budget); lower is better, feasible designs only.</p><div class="wts">${[['t','w_t temperature'],['m','w_m mass'],['c','w_c cost']].map(x=>`<label>${x[1]} <input type="number" min="0" max="100" data-j="${x[0]}" value="${JW[x[0]]}">%</label>`).join('')}</div><p> <b>${feas.length}</b> of ${rows.length} are feasible.</p>${best?`<div class="rec"><b>Best feasible: ${best.ns}S${best.np}P</b> · J ${fmt(best.J,3)} · ${fmt(best.e.nomV,1)} V · ${fmt(best.e.Enom)} Wh · ${fmt(best.e.S.Tmax,1)} °C · ${fmt(best.e.p.mass,1)} kg · ${rs(best.e.p.cost)}</div>`:'<div class="rec" style="border-color:#dc262688">No feasible grid point. Loosen the budget or temperature limit.</div>'}
  <table class="dt"><tr><th>Config</th><th>V</th><th>Wh</th><th>T_max °C</th><th>kg</th><th>Cost</th><th>J</th><th>Status</th></tr>${rows.slice().sort((a,b)=>(a.s.hard.length+a.s.soft.length>0)-(b.s.hard.length+b.s.soft.length>0)||a.J-b.J).slice(0,14).map(r=>`<tr><td>${r.ns}S${r.np}P</td><td>${fmt(r.e.nomV,1)}</td><td>${fmt(r.e.Enom)}</td><td>${fmt(r.e.S.Tmax,1)}</td><td>${fmt(r.e.p.mass,1)}</td><td>${rs(r.e.p.cost)}</td><td>${fmt(r.J,3)}</td><td class="${r.s.hard.length?'r':r.s.soft.length?'y':'g'}">${r.s.status}</td></tr>`).join('')}</table><small>Showing the 14 best rows.</small>`;}
function tabSens(){const mods=[['Ambient +10 °C',c=>({...c,Tamb:c.Tamb+10})],['Ambient −10 °C',c=>({...c,Tamb:c.Tamb-10})],['Load +25 %',c=>({...c,P:c.P*1.25})],['Load −25 %',c=>({...c,P:c.P*.75})],['Cell resistance +30 %',c=>({...c,r0x:c.r0x*1.3})],['Sun −30 %',c=>({...c,irr:c.irr*.7})]];
  const base=pick(rankAll(slots));let flips=0;
  const rows=mods.map(([n,f])=>{const cf={};['A','B','C'].forEach(k=>cf[k]=f(slots[k]));const rs_=rankAll(cf),b=pick(rs_),ch=(b?b.k:'none')!==(base?base.k:'none');if(ch)flips++;return `<tr><td>${n}</td><td>${rs_.map(r=>`${r.k}: ${fmt(r.e.S.Tmax,1)} °C, ${r.status==='Feasible'?'ok':'fail'}`).join(' · ')}</td><td>${b?'Design '+b.k:'none feasible'}</td><td class="${ch?'y':'g'}">${ch?'Changes':'Stable'}</td></tr>`;}).join('');
  return `<p>Each assumption is changed on all three designs, the full simulation is rerun, and the recommendation is recomputed. Baseline pick: <b>${base?'Design '+base.k:'none'}</b>.</p><table class="dt"><tr><th>Assumption changed</th><th>Result</th><th>Recommended</th><th>Verdict</th></tr>${rows}</table><p>${flips?`<b class="y">The preferred design changes in ${flips} of ${mods.length} cases, so the recommendation is sensitive to these assumptions.</b>`:'<b class="g">The recommendation holds in every case tested.</b>'}</p>`;}
function tabTrace(){const e=EV,p=e.p,c=S;const row=(r,a,m,res,ev)=>`<tr><td>${r}</td><td>${a}</td><td>${m}</td><td>${res}</td><td>${ev}</td></tr>`;
  return `<p>Traceability for the current studio design (${cfgText(c)}): requirement → input/assumption → calculation → result → evidence status.</p><table class="dt"><tr><th>Requirement</th><th>Inputs / assumptions</th><th>Calculation</th><th>Result</th><th>Evidence</th></tr>
  ${row('R1/R2 Voltage, energy',`Ns ${c.Ns}, Np ${c.Np}, ${p.cell.V} V, ${p.cell.Ah} Ah`,'E_nom = Ns·Np·V·C',`${fmt(e.nomV,1)} V, ${fmt(e.Enom)} Wh`,'Equation test (Validate tab)')}
  ${row('R3/R4 Temperature',`T_amb ${c.Tamb} °C, cell R, thermal capacity, cooling G`,'Q = I²R, lumped dT/dt',`${fmt(e.S.Tmin,0)}–${fmt(e.S.Tmax,1)} °C`,'Estimate, not validated')}
  ${row('R5/R6 DoD, night load',`DoD ${c.dod} %, ${c.P} WT × ${c.hours} h`,'E_use = E_nom·DoD',`${fmt(e.usable)} Wh vs ${fmt(e.need)} Wh`,'Equation test')}
  ${row('R7 Charge current',`PV ${c.Ppv} W, limit ${fmt(p.cell.chg*p.cell.Ah,1)} A/cell`,'CC-CV charge, BMS limit',`${fmt(e.S.Icmax,1)} A/cell`,'Datasheet limit (assumed values)')}
  ${row('R9 Budget',`Component costs (assumed)`,'Σ cells, BMS, cooling, enclosure, connections, circuit',rs(p.cost)+' of '+rs(c.budget),'Prices need current check')}
  ${row('R10 Safety',`BMS ${BMS[c.bms].name}, fuse ${c.hasFuse?c.fuse+' A':'none'}`,'Virtual BMS + circuit rules',`${e.checks[5].ok?'Pass':'Fail'}; ${bmsLog(e).length} BMS events`,'Rule-based check')}
  </table><small>Results are model estimates for preliminary design and education. They are not certified safety validation.</small>`;}
/* ---- External reference validation: published values, datasheet form, NSRDB and NASA CSV uploads ---- */
const REF={ns:null,na:null,ds:{}};
function csvRows(t){return t.split(/\r?\n/).filter(l=>l.trim()).map(l=>l.split(',').map(x=>x.replace(/^"|"$/g,'').trim()));}
function parseNSRDB(text){const R=csvRows(text),hi=R.findIndex(r=>r.some(x=>x.toUpperCase()==='GHI'));if(hi<0)return parseNSRDBTemp(R);
  const H=R[hi].map(x=>x.toLowerCase()),iG=H.indexOf('ghi'),iH=H.indexOf('hour'),iM=H.indexOf('month'),iD=H.indexOf('day');if(iH<0||iM<0||iD<0)return {err:'Need Month, Day and Hour columns.'};
  const days={};
  for(let i=hi+1;i<R.length;i++){const r=R[i],g=+r[iG],h=+r[iH];if(!isFinite(g)||!isFinite(h)||h<0||h>23)continue;const k=r[iM]+'-'+r[iD];const d=days[k]=days[k]||{s:0,n:0,p:Array.from({length:24},()=>({s:0,n:0}))};d.s+=g;d.n++;d.p[h].s+=g;d.p[h].n++;}
  const ks=Object.keys(days);if(ks.length<5)return {err:'Too few days of data.'};
  const dl=ks.map(k=>({kwh:days[k].s*(24/days[k].n)/1000,d:days[k]})).sort((a,b)=>b.kwh-a.kwh),top=dl.slice(0,Math.max(3,Math.round(dl.length*.2))),prof=Array(24).fill(0);
  top.forEach(x=>x.d.p.forEach((c,h)=>{prof[h]+=c.n?c.s/c.n:0;}));
  return {days:dl.length,mean:dl.reduce((a,x)=>a+x.kwh,0)/dl.length,clear:top.reduce((a,x)=>a+x.kwh,0)/top.length,prof:prof.map(v=>v/top.length)};}
function nsrdbCmp(N){const eng=Array.from({length:24},(_,h)=>Math.max(0,Math.sin(Math.PI*(h+.5-6)/12))),mx=Math.max(...N.prof)||1,d=N.prof.map(v=>v/mx),ma=d.reduce((a,b)=>a+b)/24,mb=eng.reduce((a,b)=>a+b)/24;let sxy=0,sxx=0,syy=0;
  d.forEach((v,i)=>{sxy+=(v-ma)*(eng[i]-mb);sxx+=(v-ma)**2;syy+=(eng[i]-mb)**2;});
  return {r:sxy/Math.sqrt(sxx*syy||1),pk:d.indexOf(1)+.5,dl:N.prof.filter(v=>v>10).length,ei:S.irr*12*2/Math.PI/1000};}
function parseNSRDBTemp(R){const hi=R.findIndex(r=>r.some(x=>/^temperature$/i.test(x))&&r.some(x=>/^hour$/i.test(x)));if(hi<0)return {err:'No GHI or Temperature column found. Download the NSRDB file with GHI selected.'};
  const H=R[hi].map(x=>x.toLowerCase()),iT=H.indexOf('temperature'),iH=H.indexOf('hour'),iM=H.indexOf('month'),nm=R[0].map(x=>x.toLowerCase()),a=nm.indexOf('local time zone'),b=nm.indexOf('time zone'),off=hi>=2&&a>=0&&b>=0?(+R[1][a])-(+R[1][b]):0,o=isFinite(off)?off:0;
  const mo=Array.from({length:13},()=>Array.from({length:24},()=>({s:0,n:0})));let mx=-99,mn=99,s=0,n=0;
  for(let i=hi+1;i<R.length;i++){const r=R[i],t=+r[iT],h=+r[iH],m=+r[iM];if(!isFinite(t)||!isFinite(h)||!(m>=1&&m<=12))continue;const hl=((Math.floor(h+o)%24)+24)%24;mo[m][hl].s+=t;mo[m][hl].n++;mx=Math.max(mx,t);mn=Math.min(mn,t);s+=t;n++;}
  if(n<24*28)return {err:'Too few temperature rows.'};let best=null;
  for(let m=1;m<=12;m++){const p=mo[m].map(c=>c.n?c.s/c.n:NaN);if(p.some(isNaN))continue;const mean=p.reduce((x,y)=>x+y)/24,pk=Math.max(...p);if(!best||mean>best.mean)best={m,mean,pk,lo:Math.min(...p),pkh:p.indexOf(pk)};}
  return {temp:true,off:o,annual:s/n,mx,mn,hot:best,n};}
function tempHtml(N){const h=N.hot,MN=['','Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'],rg=h.pk-h.lo,p1=Math.abs(S.Tamb-h.pk)<=3,p2=Math.abs(rg-8)<=3,cf=k=>({...slots[k],Tamb:Math.round(h.pk*10)/10}),R2=rankAll({A:cf('A'),B:cf('B'),C:cf('C')});
  return `<p class="y"><b>This file has temperature only and no GHI, so the solar comparison was skipped.</b> Download it again with GHI selected to run that. Hours were shifted ${N.off} h from UTC using the file header (India is UTC+5.5, so times can be 30 min off).</p>
  <table class="dt"><tr><th>Ambient check (${N.n} hourly rows)</th><th>File</th><th>Engine</th><th>Result</th></tr>
  <tr><td>Hottest month (${MN[h.m]}): afternoon peak</td><td>${fmt(h.pk,1)} °C at ${h.pkh}:00</td><td>${S.Tamb} °C (Ambient setting is the daily peak)</td><td class="${p1?'g':'y'}">${p1?'consistent':'set ambient to about '+Math.round(h.pk)+' °C'}</td></tr>
  <tr><td>Hottest month: day-night range</td><td>${fmt(rg,1)} °C</td><td>8 °C (fixed)</td><td class="${p2?'g':'y'}">${p2?'consistent':'engine swing is too small'}</td></tr>
  <tr><td>Whole year: mean, lowest, highest</td><td>${fmt(N.annual,1)}, ${fmt(N.mn,1)}, ${fmt(N.mx,1)} °C</td><td>—</td><td>info</td></tr></table>
  <p>Designs rerun with ambient set to the hottest-month peak (${fmt(h.pk,1)} °C). This is conservative because the engine's mean is about 4 °C below its peak.</p>
  <table class="dt"><tr><th>Design</th><th>Peak cell temperature</th><th>Limit</th><th>Status</th></tr>${R2.map(r=>`<tr><td>${r.k}</td><td>${fmt(r.e.S.Tmax,1)} °C</td><td>${r.e.c.tlim} °C</td><td class="${r.hard.length?'r':r.soft.length?'y':'g'}">${r.status}</td></tr>`).join('')}</table>`;}
function parseNASA(text){const R=csvRows(text),hi=R.findIndex(r=>r.some(x=>/volt/i.test(x))&&r.some(x=>/curr/i.test(x)));if(hi<0)return {err:'Need a header row with Voltage and Current columns (e.g. Voltage_measured, Current_measured, Time).'};
  const H=R[hi].map(x=>x.toLowerCase()),iV=H.findIndex(x=>/volt.*meas|^voltage$/.test(x)),iI=H.findIndex(x=>/curr.*meas|^current$/.test(x)),iT=H.findIndex(x=>/^time/.test(x));if(iV<0||iI<0||iT<0)return {err:'Need Voltage_measured, Current_measured and Time columns.'};
  let rows=R.slice(hi+1).map(r=>[+r[iT],+r[iV],+r[iI]]).filter(r=>r.every(isFinite));const neg=rows.filter(r=>r[2]<-0.05).length>rows.length/4;rows=rows.filter(r=>neg?r[2]<-0.05:r[2]>0.05);
  const cut=rows.findIndex((r,i)=>i&&(r[0]-rows[i-1][0]>60||r[0]<rows[i-1][0]));if(cut>0)rows=rows.slice(0,cut);if(rows.length<20)return {err:'Too few discharge rows. Use one discharge cycle per file.'};
  let q=0;const cum=rows.map((r,i)=>{if(i)q+=Math.abs(r[2])*(r[0]-rows[i-1][0])/3600;return q;});return {rows,cum,Q:q};}
function nasaCmp(N){const c=CELLS.nmc21700,Rs=c.R*c.Ah/(N.Q||1),pts=N.rows.map((r,i)=>({o:ocvOf(c,clamp(1-N.cum[i]/N.Q,0,1)*100),I:Math.abs(r[2]),v:r[1]}));let sx=0,sy=0;pts.forEach(p=>{sx+=(p.o-p.v)*p.I;sy+=p.I*p.I;});
  const Rf=sx/(sy||1),rm=R=>Math.sqrt(pts.reduce((a,p)=>a+(p.o-R*p.I-p.v)**2,0)/pts.length);return {Q:N.Q,Rs,Rf,e1:rm(Rs),e2:rm(Rf),n:pts.length};}
const DSF=[['V','Nominal voltage (V)',c=>c.V,.03],['Ah','Capacity (Ah)',c=>c.Ah,.03],['R','Internal resistance (mΩ)',c=>c.R*1000,.25],['vmax','Max cell voltage (V)',c=>c.vmax,.02],['vmin','Min cell voltage (V)',c=>c.vmin,.04],['chg','Max charge rate (C)',c=>c.chg,.1],['dis','Max discharge rate (C)',c=>c.dis,.1]];
function tabRef(){const cell=CELLS[S.cell],lfp=cell.chem==='LiFePO4',nm=CELLS.nmc21700,eI=S.irr*12*2/Math.PI/1000,near=(a,b,t)=>Math.abs(a-b)<=t?'g':'r';
  const lab={g:'consistent',y:'check',r:'differs',n:'n/a'},row=(p,e,rf,src,st)=>`<tr><td>${p}</td><td>${e}</td><td>${rf}</td><td class="${st==='n'?'':st}">${lab[st]}</td><td><small>${src}</small></td></tr>`;
  const LF='Common LFP datasheet figure; confirm against your own cell sheet';
  let rows=lfp?[row('LFP nominal cell voltage',fmt(cell.V,2)+' V','3.2 ± 0.1 V',LF,near(cell.V,3.2,.1)),row('LFP charge cut-off',fmt(cell.vmax,2)+' V','3.65 ± 0.05 V',LF,near(cell.vmax,3.65,.05)),row('LFP discharge cut-off',fmt(cell.vmin,2)+' V','2.5 ± 0.1 V',LF,near(cell.vmin,2.5,.1)),row('LFP plateau voltage at 50 % SOC',fmt(ocvOf(cell,50),2)+' V','3.2–3.35 V',LF,ocvOf(cell,50)>=3.2&&ocvOf(cell,50)<=3.35?'g':'r')]:[row('LFP checks','selected cell is '+cell.chem,'—','Select an LFP cell to run these','n')];
  rows=rows.concat([row('NMC charge limit (engine NMC 21700)',fmt(nm.vmax,2)+' V','4.2 V','NASA PCoE Li-ion Aging Datasets (data.nasa.gov)',near(nm.vmax,4.2,.02)),
   row('NMC discharge cut-off',fmt(nm.vmin,2)+' V','2.7 V (OEM limit of the NASA 2 Ah 18650 cells)','NASA PCoE Li-ion Aging Datasets',near(nm.vmin,2.7,.15)),
   row('NMC charge rate vs NASA test (1.5 A on 2 Ah = 0.75 C)',fmt(nm.chg,2)+' C limit','≤ 0.75 C tested','NASA PCoE test protocol (CC-CV, 20 mA cut-off)',nm.chg<=.75?'g':'y'),
   row('Clear-sky daily insolation at irradiance '+fmt(S.irr)+' W/m²',fmt(eI,2)+' kWh/m²/day','4–7 kWh/m²/day for India','Kumar et al. 2010 / MNRE 2006, quoted in ISPRS Archives XLIII-B4-2022',eI>=4&&eI<=7?'g':'y')]);
  const nsr=REF.ns,nas=REF.na;
  const dsrows=DSF.filter(f=>REF.ds[f[0]]!==undefined&&REF.ds[f[0]]!=='').map(f=>{const a=f[2](cell),b=+REF.ds[f[0]],dv=(a-b)/b;return `<tr><td>${f[1]}</td><td>${fmt(a,3)}</td><td>${fmt(b,3)}</td><td>${fmt(dv*100,1)} %</td><td class="${Math.abs(dv)<=f[3]?'g':'r'}">${Math.abs(dv)<=f[3]?'matches':'differs'} (±${f[3]*100} %)</td></tr>`;}).join('');
  let ns='<p><small>No file loaded.</small></p>';
  if(nsr&&nsr.err)ns=`<p class="r">${nsr.err}</p>`;else if(nsr&&nsr.temp)ns=tempHtml(nsr);else if(nsr){const c=nsrdbCmp(nsr),ch=Math.abs(c.ei-nsr.clear)/nsr.clear;ns=`<table class="dt"><tr><th>Check (${nsr.name||'file'}, ${nsr.days} days)</th><th>Data</th><th>Engine</th><th>Result</th></tr>
   <tr><td>Daily shape correlation (clearest 20 % of days)</td><td>r = ${fmt(c.r,3)}</td><td>sine profile</td><td class="${c.r>=.97?'g':'r'}">${c.r>=.97?'consistent':'differs'}</td></tr>
   <tr><td>Peak hour</td><td>${fmt(c.pk,1)} h</td><td>12.0 h</td><td class="${Math.abs(c.pk-12)<=1?'g':'y'}">${Math.abs(c.pk-12)<=1?'consistent':'check time zone'}</td></tr>
   <tr><td>Daylight hours (GHI above 10 W/m²)</td><td>${c.dl} h</td><td>12 h</td><td class="${Math.abs(c.dl-12)<=1.5?'g':'y'}">${Math.abs(c.dl-12)<=1.5?'consistent':'check'}</td></tr>
   <tr><td>Clear-day insolation</td><td>${fmt(nsr.clear,2)} kWh/m²</td><td>${fmt(c.ei,2)} kWh/m²</td><td class="${ch<=.15?'g':'y'}">${ch<=.15?'within 15 %':'set the irradiance slider to about '+fmt(S.irr*nsr.clear/c.ei)+' W/m²'}</td></tr>
   <tr><td>Mean daily insolation, all days</td><td>${fmt(nsr.mean,2)} kWh/m²</td><td>—</td><td>info</td></tr></table>`;}
  let na='<p><small>No file loaded.</small></p>';
  if(nas&&nas.err)na=`<p class="r">${nas.err}</p>`;else if(nas){const c=nasaCmp(nas);na=`<table class="dt"><tr><th>Check (${nas.name||'file'}, ${c.n} points)</th><th>Value</th><th>Result</th></tr>
   <tr><td>Discharged capacity</td><td>${fmt(c.Q,2)} Ah</td><td>info</td></tr>
   <tr><td>Fitted resistance vs engine NMC resistance scaled to this capacity</td><td>${fmt(c.Rf*1000,0)} mΩ vs ${fmt(c.Rs*1000,0)} mΩ</td><td class="${Math.abs(c.Rf-c.Rs)/c.Rs<=.5?'g':'y'}">${Math.abs(c.Rf-c.Rs)/c.Rs<=.5?'within 50 %':'check'}</td></tr>
   <tr><td>Voltage RMSE with the scaled engine resistance</td><td>${fmt(c.e1,3)} V</td><td class="${c.e1<=.15?'g':'y'}">${c.e1<=.15?'consistent':'check'}</td></tr>
   <tr><td>Voltage RMSE with the fitted resistance (curve-shape check)</td><td>${fmt(c.e2,3)} V</td><td class="${c.e2<=.15?'g':'r'}">${c.e2<=.15?'consistent':'differs'}</td></tr></table>`;}
  return `<p>Compares the engine with published values and with data you load. The 0.15 V and 0.97 thresholds are my own screening limits, not published standards. NASA's cells are 2 Ah NMC-type 18650s, so they test the engine's NMC model and not the LFP cell.</p>
  <h3>1. Published reference values</h3><table class="dt"><tr><th>Parameter</th><th>Engine</th><th>Reference</th><th>Result</th><th>Source</th></tr>${rows.join('')}</table>
  <h3>2. Your cell datasheet (${cell.name})</h3><p><small>Type the values from your TI or manufacturer datasheet. Blank fields are skipped.</small></p><div class="wts">${DSF.map(f=>`<label>${f[1]} <input type="number" step="any" style="width:80px" data-ds="${f[0]}" value="${REF.ds[f[0]]??''}"></label>`).join('')}</div>${dsrows?`<table class="dt"><tr><th>Parameter</th><th>Engine</th><th>Datasheet</th><th>Difference</th><th>Result</th></tr>${dsrows}</table>`:''}
  <h3>3. NREL NSRDB solar file (CSV)</h3><p><small>Download the hourly CSV for your site from the NSRDB viewer or API (it needs Month, Day, Hour and GHI columns).</small></p><input type="file" id="fNs" accept=".csv,.txt">${ns}
  <h3>4. NASA discharge file (CSV)</h3><p><small>One discharge cycle with Time, Voltage_measured and Current_measured columns, for example exported from B0005.mat.</small></p><input type="file" id="fNa" accept=".csv,.txt">${na}`;}
$('#decBody').addEventListener('change',e=>{const t=e.target;
  if(t.dataset.ds){REF.ds[t.dataset.ds]=t.value;renderDec();return;}
  if((t.id==='fNs'||t.id==='fNa')&&t.files&&t.files[0]){const k=t.id==='fNs'?'ns':'na',fr=new FileReader();fr.onload=()=>{let o;try{o=(k==='ns'?parseNSRDB:parseNASA)(String(fr.result));}catch(x){o={err:'Could not read file: '+x.message};}o.name=t.files[0].name;REF[k]=o;renderDec();};fr.readAsText(t.files[0]);}});
const tabReq=()=>reqHTML(EV);
function saveText(name,text){const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([text],{type:'text/plain'}));a.download=name;document.body.appendChild(a);a.click();a.remove();}
function spiceNetlist(c){const cell=CELLS[c.cell],p=parts(c),cap=c.Np*cell.Ah,R0=c.Ns*cell.R*c.r0x/c.Np,R1=c.Ns*c.r1/1000/c.Np,C1=c.c1*c.Np/c.Ns,Cth=p.N*cell.m*1100+Math.max(0,p.mass-p.N*cell.m)*900+200;
  const tab=cell.ocv.map(x=>`${x[0]/100},${x[1]}`).join(', '),h='(time/3600)',w=`(${h}-${c.start}+24-24*floor((${h}-${c.start}+24)/24) < ${c.hours})`,on=`(${w} && v(soc)>${1-c.dod/100})`;
  return `* Battery Design Studio behavioral netlist (ngspice) ${c.Ns}S${c.Np}P ${cell.name}
* Pack: OCV(SOC) + R0 + R1||C1
${cell.ecm?'':''}Bocv ocv 0 V={${c.Ns}*pwl(v(soc), ${tab})}
Vsense a ocv 0
${cell.ecm?ecmNet(c,cell):`R1 m a ${R1}
C1 m a ${C1} ic=0
R0 bus m ${R0}`}
* SOC as capacitor voltage (charge 0.98, discharge 0.95)
Csoc soc 0 ${cap*3600} ic=${c.soc0/100}
Bsoc 0 soc I={i(Vsense)>0 ? ${ETA_CH}*i(Vsense) : i(Vsense)/${ETA_D}}
* PV + CC-CV charger (0.3C, 14.4 V for 4S)
Bchg 0 bus I={(v(soc)<0.999 && v(bus)<${(cell.ecm?3.65:3.6)*c.Ns}) ? min(${KD*ETA_CC*c.Ppv*c.irr/1000}*max(0,sin(3.14159265*(${h}-6)/12))/max(v(bus),1), ${CRATE*cap})*min(1,max(0.05,(1-v(soc))/0.05)) : 0}
* F3 (15 A) DC load branch, F4 (30 A) inverter branch
Vf3 bus dc 0
Bdc dc 0 I={${on} ? ${c.P}/max(v(dc),8) : 0}
Vf4 bus inv 0
Bac inv 0 I={${on} ? ${(c.Pac||0)/ETA_INV}/max(v(inv),8) : 0}
* Lumped thermal node (volts = deg C)
Vamb amb 0 ${c.Tamb}
Bheat 0 t I={${cell.ecm?ecmHeat(c,cell):`i(Vsense)*i(Vsense)*${R0} + v(m,a)*v(m,a)/${R1}`}}
Cth t 0 ${Cth} ic=${c.Tamb}
Rth t amb ${RTH}
.tran 60 86400 0 60 uic
.control
run
meas tran vmin min v(bus)
meas tran vmax max v(bus)
meas tran tmax max v(t)
meas tran socmin min v(soc)
meas tran if3 max i(Vf3)
meas tran if4 max i(Vf4)
wrdata bds_out.txt v(bus) v(soc) v(t)
.endc
.end
`;}
function ecmPwl(cell,i,k){return `pwl(v(soc), ${cell.ecm.map(x=>`${x[0]},${+(x[i]*k).toPrecision(6)}`).join(', ')})`;}
function ecmNet(c,cell){const z=c.Ns/c.Np,r=i=>ecmPwl(cell,i,z/1000),cap=i=>ecmPwl(cell,i,1/z);
  return `Br0 bus m V={i(Vsense)*${r(2)}}
Bv1 m n V={v(x1)}
Bv2 n a V={v(x2)}
Cx1 x1 0 1 ic=0
Bx1 0 x1 I={(i(Vsense)-v(x1)/${r(3)})/${cap(4)}}
Cx2 x2 0 1 ic=0
Bx2 0 x2 I={(i(Vsense)-v(x2)/${r(5)})/${cap(6)}}`;}
function ecmHeat(c,cell){const z=c.Ns/c.Np,r=i=>ecmPwl(cell,i,z/1000);return `i(Vsense)*i(Vsense)*${r(2)} + v(x1)*v(x1)/${r(3)} + v(x2)*v(x2)/${r(5)} + i(Vsense)*(v(t)+273.15)*${ecmPwl(cell,7,c.Ns/1000)}`;}
function pybammScript(){const c=S,cell=CELLS[c.cell],r=EV.S.r,I=Array.from(r.I,x=>+(-(x>0?x*ETA_CH:x/ETA_D)/c.Np).toFixed(4));
  return `# pip install pybamm numpy  ->  python pybamm_reference.py  ->  load pybamm_ref.csv in the studio
# Same current profile and cell parameters as the studio (code-to-code check, not lab validation)
import numpy as np, pybamm
I = np.array(${JSON.stringify(I)})
t = np.arange(len(I))*60.0
ocv = np.array(${JSON.stringify(cell.ocv)})
m = pybamm.equivalent_circuit.Thevenin(${cell.ecm?'options={"number of rc elements": 2}':''})
p = m.default_parameter_values
p.update({"Cell capacity [A.h]": ${cell.Ah}, "Nominal cell capacity [A.h]": ${cell.Ah},
  "Initial SoC": ${(r.soc[0]/100).toFixed(4)}, "R0 [Ohm]": ${cell.R*c.r0x}, "R1 [Ohm]": ${c.r1/1000}, "C1 [F]": ${c.c1},
  "Open-circuit voltage [V]": lambda s: pybamm.Interpolant(ocv[:,0]/100, ocv[:,1], s),
  "Current function [A]": pybamm.Interpolant(t, I, pybamm.t),
  "Entropic change [V/K]": 0, "Upper voltage cut-off [V]": 4.5, "Lower voltage cut-off [V]": 2.0})
${cell.ecm?`E = np.array(${JSON.stringify(cell.ecm)})
f = lambda i, k: (lambda T, cur, s: pybamm.Interpolant(E[:,0], E[:,i]*k, s))
p.update({"R0 [Ohm]": f(2, 0.001), "R1 [Ohm]": f(3, 0.001), "C1 [F]": f(4, 1), "R2 [Ohm]": f(5, 0.001),
  "C2 [F]": f(6, 1), "Element-2 initial overpotential [V]": 0})`:''}
sol = pybamm.Simulation(m, parameter_values=p).solve(t)
V = sol["Voltage [V]"](t)*${c.Ns}
np.savetxt("pybamm_ref.csv", np.c_[t/3600, V], delimiter=",", header="time_h,pack_V", comments="")
`;}
let refMsg='No reference file loaded.';
function comparePy(text){const rows=text.trim().split(/\r?\n/).slice(1).map(l=>l.split(',').map(Number)).filter(x=>x.length>1&&x.every(isFinite));
  if(!rows.length)return 'No numeric rows found. Expected columns time_h,pack_V.';
  let se=0,mx=0;rows.forEach(([h,v])=>{const d=EV.S.r.V[clamp(Math.round(h*60),0,1439)]-v;se+=d*d;mx=Math.max(mx,Math.abs(d)/v*100);});
  return `${rows.length} points: RMSE ${fmt(Math.sqrt(se/rows.length),3)} V, largest difference ${fmt(mx,2)} %`;}
function tabExtra(){const e=EV;return `<p><button data-x="cir">Download SPICE netlist (.cir)</button> <button data-x="py">Download PyBaMM script</button> <label>PyBaMM result CSV <input type="file" accept=".csv" data-x="csv"></label></p><p id="refMsg">${refMsg}</p>
  <p><button data-x="scaled">Load 100 Ah reference case</button> <button data-x="base">Return to 4S5P 30 Ah design</button></p><p>Current: ${cfgText(S)}, ${fmt(e.cap)} Ah, ${fmt(e.Enom)} Wh · recharge ${isFinite(e.tchg)?fmt(e.tchg,1)+' h':'not reached'} · peak ${fmt(e.S.Tmax,1)} °C · SOC at 24 h ${fmt(e.S.r.soc[1439],1)} %</p><small>The 100 Ah case uses assumed 20 Ah cell resistance, mass and cost. It is illustrative, not experimentally validated.</small>`;}
document.addEventListener('click',ev=>{const x=ev.target.dataset&&ev.target.dataset.x;if(!x)return;
  if(x==='cir')saveText('battery_pack.cir',spiceNetlist(S));
  if(x==='py')saveText('pybamm_reference.py',pybammScript());
  if(x==='scaled'||x==='base'){Object.assign(S,DEF,x==='scaled'?{cell:'lfp20',Ppv:600,fuse:50}:{});refMsg='No reference file loaded.';syncInputs();recompute();ev.target.closest('p').nextElementSibling.textContent='Loaded '+cfgText(S)+'. Reopen this tab to refresh the figures.';}});
document.addEventListener('change',ev=>{if(!ev.target.dataset||ev.target.dataset.x!=='csv'||!ev.target.files[0])return;ev.target.files[0].text().then(t=>{refMsg=comparePy(t);$('#refMsg').textContent=refMsg;});});
const TABS=[['extra','SPICE, PyBaMM & 100 Ah case',tabExtra],['req','Requirements R1–R10',tabReq],['rank','Ranking & recommendation',tabRank],['bms','Virtual BMS log',tabBms],['val','Validation',tabVal],['sweep','Parameter sweep',tabSweep],['sens','Sensitivity',tabSens],['ref','External references',tabRef],['trace','Traceability',tabTrace]];
function openDecide(){renderDec();openModal('#decModal');}
function renderDec(){$('#decTabs').innerHTML=TABS.map(x=>`<button data-t="${x[0]}" aria-pressed="${x[0]===dtab}">${x[1]}</button>`).join('');const f=TABS.find(x=>x[0]===dtab);const er=inputErrors(S);$('#decBody').innerHTML=(er.length?`<div class="rec" style="border-color:#dc262688"><b>Invalid input:</b> ${er.join('; ')}</div>`:'')+f[2]();}
$('#decTabs').addEventListener('click',e=>{const b=e.target.closest('button');if(b){dtab=b.dataset.t;renderDec();}});
$('#decBody').addEventListener('change',e=>{const k=e.target.dataset.w;if(k){WT[k]=clamp(+e.target.value||0,0,100);renderDec();}const j=e.target.dataset.j;if(j){JW[j]=clamp(+e.target.value||0,0,100);renderDec();}});
$('#decBtn').addEventListener('click',()=>{setStep('decide');openDecide();});
function dl(name,text,type){const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([text],{type}));a.download=name;document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove();},500);}
$('#dCsv').addEventListener('click',()=>{const L=[['Section','Item','Value','Unit/Note']],rs_=rankAll(slots),E=EV;
  rs_.forEach(r=>{L.push(['Design '+r.k,'Config',cfgText(r.e.c),r.status],['Design '+r.k,'Score',r.hard.length?0:r.tot.toFixed(1),'0-100'],['Design '+r.k,'Cost',Math.round(r.e.p.cost),'INR'],['Design '+r.k,'Peak temp',r.e.S.Tmax.toFixed(1),'C (estimate)'],['Design '+r.k,'Usable energy',Math.round(r.e.usable),'Wh'],['Design '+r.k,'Mass',r.e.p.mass.toFixed(2),'kg']);r.e.checks.forEach(c=>L.push(['Design '+r.k,'Check: '+c.k,c.ok?'PASS':'FAIL',c.d]));});
  valTests(E).forEach(x=>L.push(['Validation',x.n,x.ok?'PASS':'FAIL',`ref ${x.a.toFixed(3)} / engine ${x.b.toFixed(3)} ${x.u}`]));
  L.push(['Hourly (current design)','hour','SOC %','Temp C | V | I A']);for(let h=0;h<24;h++){const m=h*60;L.push(['Hourly',h,E.S.r.soc[m].toFixed(1),`${E.S.r.T[m].toFixed(1)} | ${E.S.r.V[m].toFixed(2)} | ${E.S.r.I[m].toFixed(2)}`]);}
  dl('battery-design-results.csv',L.map(r=>r.map(v=>'"'+String(v).replace(/"/g,'""')+'"').join(',')).join('\n'),'text/csv');});
$('#dHtml').addEventListener('click',()=>{const o=dtab;const body=TABS.map(x=>`<h2>${x[1]}</h2>`+x[2]()).join('');dtab=o;
  dl('battery-design-report.html',`<!doctype html><meta charset=utf-8><title>Battery Design Studio report</title><style>body{font:14px system-ui;max-width:960px;margin:24px auto;padding:0 12px}table{border-collapse:collapse;width:100%}td,th{border-bottom:1px solid #ccc;padding:5px 8px;text-align:left;font-size:13px}.g{color:#16a34a}.r{color:#dc2626}.y{color:#d97706}input{width:48px}</style><h1>Battery Design Studio report</h1><p>Generated ${new Date().toLocaleString()}. Preliminary estimates, not certified safety validation.</p>${body}`,'text/html');});
$('#dPdf').addEventListener('click',()=>window.print());

/* theme */
const mq=window.matchMedia('(prefers-color-scheme: dark)');
function isDark(){const t=document.documentElement.dataset.theme;return t?t==='dark':mq.matches;}
function modeLabel(){$('#modeLabel').textContent=isDark()?'Night Mode':'Solar Mode';dirty=true;labIcons();}
$('#modeBtn').addEventListener('click',()=>{document.documentElement.dataset.theme=isDark()?'light':'dark';modeLabel();});
mq.addEventListener&&mq.addEventListener('change',modeLabel);

/* simulation CSV export (minute resolution, full run) */
$('#simExport').addEventListener('click',()=>{const S=EV&&EV.S;if(!S||!S.log){setStatus('Nothing to export yet.');return;}const L=S.log,c=S.p?EV.c:S,sam=(solarModeEl.value==='sam'&&SAM_SOLAR),d0=sam?(SAM_SOLAR.seq?(SAM_SOLAR.day||1):SAM_SOLAR.day):'';
  const f=(v,d)=>Number(v).toFixed(d),hd=['Run_day','SAM_day','Minute_of_day','Time','Hour','PV_kW_scaled','Sun_shape','Charge_A','Discharge_A','Net_A','Pack_V','OCV_V','SOC_pct','Cell_T_C','Ambient_C','Load_W','Balance_W','Heat_W'],out=[hd.join(',')];
  for(let k=0;k<L.n;k++){const m=k%1440,dd=Math.floor(k/1440),hh=Math.floor(m/60),mm=m%60,sd=sam?(SAM_SOLAR.seq?(((SAM_SOLAR.day>0?SAM_SOLAR.day:1)-1+dd)%365)+1:d0):'';
    out.push([dd+1,sd,m,String(hh).padStart(2,'0')+':'+String(mm).padStart(2,'0'),hh,sam?f(L.pv[k],5):'',f(L.sun[k],4),f(L.Ic[k],4),f(L.Id[k],4),f(L.I[k],4),f(L.V[k],4),f(L.ocv[k],4),f(L.soc[k],4),f(L.T[k],3),f(L.Ta[k],3),f(L.Pl[k],3),f(L.Pbal[k],4),f(L.Qj[k],4)].join(','));}
  const cc=EV.c,name=`battery-sim_${cc.Ns}S${cc.Np}P_${cc.cell}_${S.seq?'seq'+S.days+'d':'4dx'}.csv`;dl(name,out.join('\n'),'text/csv');setStatus(`Exported ${L.n} minute rows (${S.days} simulated day${S.days>1?'s':''}). SOC is recorded at the end of each minute; Minute_of_day 59 of each hour is end-of-hour.`);});
/* init */
new ResizeObserver(()=>{resizeGL();dirty=true;}).observe(viewEl);
window.addEventListener('resize',()=>{dirty=true;});
syncInputs();renderTray();initGL();showRes('therm');labInit();setVMode('3d');modeLabel();recompute();renderStatic();
const _rc=recompute;recompute=function(){_rc();renderStatic();{const sm=solarModeEl.value==='sam'&&!!SAM_SOLAR,ip=document.querySelector('[data-k="Ppv"]');if(ip){ip.disabled=sm;ip.title=sm?'Not used while the SAM profile drives charging':'';}}window.dispatchEvent(new Event('bds-recompute'));const f=EV.checks.filter(x=>!x.ok).map(x=>x.k);const ie=inputErrors(S);setStatus(ie.length?'Invalid input: '+ie.join('; ')+'.':f.length?'Needs attention: '+f.join(', ')+'.':'All constraints pass.');};
requestAnimationFrame(frame);
})();

/* SAM CSV external validation: generic CSV parser + SOC comparison */
(function initSamValidation(){
  const fileEl=document.getElementById('samCsv'),colEl=document.getElementById('samSocCol'),runEl=document.getElementById('samValidate'),dlEl=document.getElementById('samDownload'),msgEl=document.getElementById('samValidationMsg'),metricsEl=document.getElementById('samMetrics'),canvas=document.getElementById('samChart');
  if(!fileEl||!colEl||!runEl||!canvas)return;
  let rows=[],headers=[],ref=[],resultRows=[];const samplEl=document.getElementById('samSample');
  function parseCSV(text){
    const out=[];let row=[],cell='',q=false;
    for(let i=0;i<text.length;i++){const ch=text[i],nx=text[i+1];
      if(ch==='"'){if(q&&nx==='"'){cell+='"';i++;}else q=!q;}
      else if(ch===','&&!q){row.push(cell);cell='';}
      else if((ch==='\n'||ch==='\r')&&!q){if(ch==='\r'&&nx==='\n')i++;row.push(cell);cell='';if(row.some(v=>v.trim()!==''))out.push(row);row=[];}
      else cell+=ch;
    }row.push(cell);if(row.some(v=>v.trim()!==''))out.push(row);return out;
  }
  fileEl.addEventListener('change',()=>{const f=fileEl.files&&fileEl.files[0];if(!f)return;const reader=new FileReader();reader.onload=()=>{const parsed=parseCSV(String(reader.result||''));if(parsed.length<2){msgEl.textContent='CSV has no data rows.';colEl.innerHTML='<option>CSV has no data rows</option>';colEl.disabled=true;runEl.disabled=true;return;}headers=parsed[0].map((h,i)=>h.trim()||('Column '+(i+1)));rows=parsed.slice(1);const socCols=headers.map((h,i)=>({h,i})).filter(x=>/\bSOC\b|state.?of.?charge|battery.?charge|charge.?level/i.test(x.h)&&!/power|energy|irradiance|generation|yield/i.test(x.h));if(!socCols.length){colEl.innerHTML='<option value="">No SOC column found</option>';colEl.disabled=true;runEl.disabled=true;dlEl.disabled=true;resultRows=[];metricsEl.innerHTML=['SOC MAE','SOC RMSE','Maximum error','Compared points'].map(t=>`<div class="validation-metric"><small>${t}</small><b>—</b></div>`).join('');msgEl.textContent=`Loaded ${rows.length} CSV rows, but no SOC column was detected. “System power generated (kW)” is PV power—not battery SOC—and cannot be compared as SOC. Export a battery SOC time series from SAM or use a separate SOC reference CSV.`;return;}colEl.innerHTML=socCols.map(({h,i})=>`<option value="${i}">${h.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}</option>`).join('');colEl.disabled=false;runEl.disabled=false;dlEl.disabled=true;resultRows=[];msgEl.textContent=`Loaded ${rows.length} CSV rows. Only SOC-like columns are offered; choose the reference SOC and compare.`;};reader.readAsText(f);});
  function getRef(){const idx=Number(colEl.value);return rows.map(r=>{const raw=String(r[idx]??'').trim().replace('%','');const v=Number(raw);return raw!==''&&Number.isFinite(v)?v:NaN;});}
  function getStudioRun(){const R=window.__BDS_GET_RUN__&&window.__BDS_GET_RUN__();if(!R||!R.soc||R.soc.length<1440)return null;const off=samplEl&&samplEl.value==='start'?0:59,from=R.seq?0:R.soc.length-1440,hourly=[];for(let m=from;m<R.soc.length;m+=60)hourly.push(Number(R.soc[m+off]));return {hourly,seq:R.seq,sam:R.sam,days:R.days};}
  function normalizeSoc(values){const f=values.filter(Number.isFinite);const max=f.length?Math.max(...f):0;return max<=1.01?values.map(v=>v*100):values;}
  function draw(a,b){const ctx=canvas.getContext('2d'),w=canvas.width,h=canvas.height;ctx.clearRect(0,0,w,h);ctx.font='12px sans-serif';ctx.fillStyle=getComputedStyle(document.body).color;ctx.strokeStyle='rgba(120,130,145,.35)';
    for(let k=0;k<=4;k++){const y=20+(h-50)*k/4;ctx.beginPath();ctx.moveTo(45,y);ctx.lineTo(w-12,y);ctx.stroke();ctx.fillText((100-25*k)+'%',8,y+4);}
    const drawLine=(vals,color)=>{if(!vals||vals.length<2)return;ctx.strokeStyle=color;ctx.lineWidth=2;ctx.beginPath();vals.forEach((v,i)=>{const x=45+(w-60)*i/(vals.length-1),y=20+(h-50)*(100-Math.max(0,Math.min(100,v)))/100;i?ctx.lineTo(x,y):ctx.moveTo(x,y);});ctx.stroke();};
    drawLine(a,'#1c6ee0');drawLine(b,'#12905a');ctx.fillStyle='#1c6ee0';ctx.fillText('SAM reference',55,h-8);ctx.fillStyle='#12905a';ctx.fillText('Battery Design Studio',170,h-8);
  }
  runEl.addEventListener('click',()=>{const empty=()=>{metricsEl.innerHTML=['SOC MAE','SOC RMSE','Maximum error','Compared points'].map(t=>`<div class="validation-metric"><small>${t}</small><b>—</b></div>`).join('');};
    const all=normalizeSoc(getRef());if(!all.some(Number.isFinite)){msgEl.textContent='Selected column has no numeric SOC values.';return;}
    const run=getStudioRun();if(!run){msgEl.textContent='Run the Battery Design Studio simulation first, then compare again.';empty();draw(all.slice(0,24),null);return;}
    let start=0,len=run.hourly.length,ref,note;
    if(run.sam&&run.seq){start=((run.sam.day||1)-1)*24;ref=all.slice(start,start+len);note=`SAM rows ${start+1}–${start+ref.length} (day ${run.sam.day||1} onward) vs ${run.days} consecutive Studio days.`;}
    else if(run.sam&&run.sam.day>0){start=(run.sam.day-1)*24;ref=all.slice(start,start+24);note=`SAM day ${run.sam.day} vs Studio day 4 of the repeated-day run. Studio is a periodic steady state, so enable "consecutive real days" for a like-for-like trace.`;}
    else if(run.sam){if(all.length<8760){msgEl.textContent='Annual-average comparison needs 8,760 hourly SAM rows.';return;}ref=Array.from({length:24},(_,h)=>{let s=0,n=0;for(let d=0;d<365;d++){const v=all[d*24+h];if(Number.isFinite(v)){s+=v;n++;}}return n?s/n:NaN;});note='SAM annual-average SOC by hour vs Studio annual-average day (day 4 of repeated run).';}
    else{ref=all.slice(0,24);note='Built-in solar is active, so there is no SAM day to match; comparing SAM hours 1–24 only. Switch the solar source to SAM for a meaningful check.';}
    const n=Math.min(ref.length,run.hourly.length);if(n<2){msgEl.textContent='At least two overlapping hourly SOC points are required (check the SAM file length and the profile day).';empty();return;}
    const errs=[];resultRows=[];for(let i=0;i<n;i++){const e=run.hourly[i]-ref[i];if(!Number.isFinite(e))continue;errs.push(e);resultRows.push({hour:i,studio:run.hourly[i],reference:ref[i],absoluteError:Math.abs(e)});}
    if(errs.length<2){msgEl.textContent='Too few valid reference values in the selected range.';empty();return;}const m=errs.length,mae=errs.reduce((s,e)=>s+Math.abs(e),0)/m,rmse=Math.sqrt(errs.reduce((s,e)=>s+e*e,0)/m),max=Math.max(...errs.map(Math.abs)),mbe=errs.reduce((s,e)=>s+e,0)/m;
    metricsEl.innerHTML=[['SOC MAE',mae.toFixed(3)+' pp'],['SOC RMSE',rmse.toFixed(3)+' pp'],['Mean bias (Studio − SAM)',mbe.toFixed(3)+' pp'],['Maximum error',max.toFixed(3)+' pp'],['Compared points',m]].map(a=>`<div class="validation-metric"><small>${a[0]}</small><b>${a[1]}</b></div>`).join('');
    draw(ref.slice(0,n),run.hourly.slice(0,n));msgEl.textContent=`Compared ${m} hourly points. ${note} Match initial SOC, SOC limits, load profile and PV size in SAM; this is a reference-model check, not experimental validation.`;dlEl.disabled=false;});
  window.addEventListener('bds-recompute',()=>{if(resultRows.length&&!runEl.disabled)runEl.click();});
  dlEl.addEventListener('click',()=>{if(!resultRows.length)return;const csv='Hour index,Studio SOC,Reference SOC,Absolute error\n'+resultRows.map(r=>`${r.hour},${r.studio},${r.reference},${r.absoluteError}`).join('\n');const blob=new Blob([csv],{type:'text/csv'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='battery_studio_validation.csv';a.click();URL.revokeObjectURL(url);});
})();
