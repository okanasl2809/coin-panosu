/* OBV ve hacim tarama motoru (pano + ileride bulut ortak kullanır).
   Mum biçimi: {t, o, h, l, c, v, tb (alıcı tarafı hacim), ct}  — sadece KAPANMIŞ mumlar.
   OBV uyumsuzluğu v7 göstergesiyle aynı mantıkla bulunur: OBV'nin dip/tepe noktaları (pivot) seçilir,
   fiyatın aynı mumlardaki dip/tepesiyle karşılaştırılır. Fark: dip/tepe 10 değil 3 mum sonra kesinleşir (daha erken). */
(function(root){
"use strict";
const TFS=[{k:"15",lbl:"15 dk",iv:"15m",ms:9e5,w:.10},{k:"60",lbl:"1 sa",iv:"1h",ms:36e5,w:.15},{k:"240",lbl:"4 sa",iv:"4h",ms:144e5,w:.20},{k:"D",lbl:"Gün",iv:"1d",ms:864e5,w:.25},{k:"W",lbl:"Hafta",iv:"1w",ms:6048e5,w:.30}];
const WEIGHT={bull:.8,hbull:.5,acc:.6,absorb:.5,upvol:.3,vbuy:.35,bear:-.8,hbear:-.5,dist:-.6,pump:-.6,dnvol:-.3,vsell:-.35,vmix:0};
const P={ left:8, right:3, minGap:5, maxGap:60, fresh:12, win:20, volBase:20 };
function fromBinance(rows, now){ now=now||Date.now(); return rows.map(r=>({t:+r[0],o:+r[1],h:+r[2],l:+r[3],c:+r[4],v:+r[5],ct:+r[6],tb:+r[9]})).filter(b=>b.ct<now); }
function obvSeries(B){ const o=[0]; for(let i=1;i<B.length;i++) o.push(o[i-1]+(B[i].c>B[i-1].c?B[i].v:B[i].c<B[i-1].c?-B[i].v:0)); return o; }
function atr(B,n){ const tr=B.map((b,i)=>i?Math.max(b.h-b.l,Math.abs(b.h-B[i-1].c),Math.abs(b.l-B[i-1].c)):b.h-b.l); const o=new Array(B.length).fill(null); let p=null; for(let i=0;i<B.length;i++){ if(i<n-1) continue; if(p==null){ let s=0; for(let j=i-n+1;j<=i;j++) s+=tr[j]; p=s/n; } else p=(p*(n-1)+tr[i])/n; o[i]=p; } return o; }
function median(a){ if(!a.length) return 0; const s=a.slice().sort((x,y)=>x-y), m=s.length>>1; return s.length%2?s[m]:(s[m-1]+s[m])/2; }
function slope(a,from,to){ const n=to-from+1; if(n<3) return 0; let sx=0,sy=0,sxy=0,sxx=0; for(let k=0;k<n;k++){ const y=a[from+k]; sx+=k; sy+=y; sxy+=k*y; sxx+=k*k; } return (n*sxy-sx*sy)/(n*sxx-sx*sx); }
function pivots(a,L,R,isLow){ const out=[]; for(let i=L;i<a.length-R;i++){ let ok=true; for(let j=i-L;j<=i+R;j++){ if(j===i) continue; if(isLow ? (j<i ? a[j]<=a[i] : a[j]<a[i]) : (j<i ? a[j]>=a[i] : a[j]>a[i])){ ok=false; break; } } if(ok) out.push(i); } return out; }

/* Tek zaman dilimi analizi */
function analyze(B, tfKey){
  const N=B.length, res={tf:tfKey, n:N, flags:[], score:0, vol:null, trend:0, ok:N>=40};
  if(!res.ok) return res;
  const O=obvSeries(B), A=atr(B,14), V=B.map(b=>b.v), last=N-1, a=A[last]||((B[last].h-B[last].l)||B[last].c*0.01);
  const avgV=V.slice(Math.max(0,N-P.volBase-1),N-1).reduce((s,x)=>s+x,0)/Math.min(P.volBase,N-1) || 1;
  // OBV eğilimi: OBV, 20 mumluk ortalamasının üstünde mi ve yükseliyor mu
  let e=null; const k=2/21; for(let i=0;i<N;i++) e = e==null ? O[i] : O[i]*k + e*(1-k);
  const oSl=slope(O,N-10,last);
  res.trend = O[last]>e && oSl>0 ? 1 : O[last]<e && oSl<0 ? -1 : 0;
  // --- uyumsuzluklar (OBV pivotları, fiyat karşılaştırması) ---
  const thr = 0.35*avgV;  // OBV farkı anlamlı olsun
  const pl=pivots(O,P.left,P.right,true), ph=pivots(O,P.left,P.right,false);
  const pair=(arr)=>{ if(arr.length<2) return null; const i2=arr[arr.length-1]; if(last-i2>P.fresh) return null;
    for(let j=arr.length-2;j>=0;j--){ const g=i2-arr[j]; if(g<P.minGap) continue; if(g>P.maxGap) break; return [arr[j],i2]; } return null; };
  const lo=pair(pl);
  if(lo){ const [i1,i2]=lo, p1=B[i1].l, p2=B[i2].l, o1=O[i1], o2=O[i2], dp=(p2-p1)/a;
    const broken = B[last].c < Math.min(p2,p1) - 0.25*a;  // fiyat dibin altına kapattıysa geçersiz
    if(!broken){
      if(p2<p1 && o2-o1>thr) res.flags.push({k:"bull", s:Math.min(1,.5+(o2-o1)/(avgV*6)+Math.min(.3,Math.abs(dp)*.1)), i1,i2,p1,p2,o1,o2, t1:B[i1].t, t2:B[i2].t});
      else if(p2>p1 && dp>0.3 && o1-o2>thr) res.flags.push({k:"hbull", s:Math.min(1,.4+(o1-o2)/(avgV*8)), i1,i2,p1,p2,o1,o2, t1:B[i1].t, t2:B[i2].t});
    }
  }
  const hi=pair(ph);
  if(hi){ const [i1,i2]=hi, p1=B[i1].h, p2=B[i2].h, o1=O[i1], o2=O[i2], dp=(p2-p1)/a;
    const broken = B[last].c > Math.max(p2,p1) + 0.25*a;
    if(!broken){
      if(p2>p1 && o1-o2>thr) res.flags.push({k:"bear", s:Math.min(1,.5+(o1-o2)/(avgV*6)+Math.min(.3,Math.abs(dp)*.1)), i1,i2,p1,p2,o1,o2, t1:B[i1].t, t2:B[i2].t});
      else if(p2<p1 && dp<-0.3 && o2-o1>thr) res.flags.push({k:"hbear", s:Math.min(1,.4+(o2-o1)/(avgV*8)), i1,i2,p1,p2,o1,o2, t1:B[i1].t, t2:B[i2].t});
    }
  }
  // --- birikme / dağıtım / şişme (son 20 mum, regresyon eğimleri) ---
  const W=Math.min(P.win,N-2), f=last-W+1;
  const sumV=V.slice(f,last+1).reduce((s,x)=>s+x,0)||1;
  const mP = slope(B.map(b=>b.c),f,last)*(W-1)/a;      // fiyat hareketi, ATR cinsinden
  const mO = slope(O,f,last)*(W-1)/sumV;                // OBV hareketi, toplam hacmin payı
  const pc = (B[last].c/B[f].c-1)*100;
  res.mP=mP; res.mO=mO; res.pc=pc;
  if(mO>=0.20 && Math.abs(mP)<=1.0) res.flags.push({k:"acc", s:Math.min(1,mO/0.5), mO, mP, pc, W});
  else if(mO<=-0.20 && Math.abs(mP)<=1.0) res.flags.push({k:"dist", s:Math.min(1,-mO/0.5), mO, mP, pc, W});
  else if(mP>=1.5 && mO<=0) res.flags.push({k:"pump", s:Math.min(1,.4+mP/6+(-mO)), mO, mP, pc, W});
  else if(mP<=-1.5 && mO>=0.10) res.flags.push({k:"absorb", s:Math.min(1,.4+mO), mO, mP, pc, W});
  else if(mP>=2.5 && mO>=0.30) res.flags.push({k:"upvol", s:Math.min(1,mO/0.6), mO, mP, pc, W});
  else if(mP<=-2.5 && mO<=-0.30) res.flags.push({k:"dnvol", s:Math.min(1,-mO/0.6), mO, mP, pc, W});
  // --- hacim patlaması ve alım payı (son kapanmış mum + son 3 mum) ---
  const base=median(V.slice(Math.max(0,N-1-P.volBase),N-1))||avgV;
  const r1=V[last]/base, r3=(V[last]+V[last-1]+V[last-2])/(3*base);
  const tbOk=B[last].tb>0 || B[last-1].tb>0;
  const buy1 = tbOk && V[last]>0 ? B[last].tb/V[last] : null;
  const buy3 = tbOk ? (B[last].tb+B[last-1].tb+B[last-2].tb)/Math.max(1e-9,V[last]+V[last-1]+V[last-2]) : null;
  res.vol={r1, r3, buy1, buy3, up:B[last].c>=B[last].o, quote:V[last]*B[last].c};
  if(r1>=2.5 || r3>=2){ const r=Math.max(r1,r3), b=r1>=2.5?buy1:buy3, side=b==null ? (B[last].c>=B[last].o?1:-1) : b>=0.58?1:b<=0.42?-1:0;
    res.flags.push({k: side>0?"vbuy":side<0?"vsell":"vmix", s:Math.min(1,r/6), r, b}); }
  // --- zaman dilimi puanı ---
  const W8=WEIGHT; const _unused={bull:.8,hbull:.5,acc:.6,absorb:.5,upvol:.3,vbuy:.35,bear:-.8,hbear:-.5,dist:-.6,pump:-.6,dnvol:-.3,vsell:-.35,vmix:0};
  let s=res.trend*.15; for(const fl of res.flags) s+=W8[fl.k]*fl.s;
  res.score=Math.max(-1,Math.min(1,s));
  res.close=B[last].c; res.t=B[last].ct;
  return res;
}

/* Zaman dilimleri arası bağlantı */
function combine(per){
  let sc=0, wsum=0; const by={}; for(const tf of TFS){ const r=per[tf.k]; if(!r || !r.ok) continue; by[tf.k]=r; sc+=tf.w*r.score; wsum+=tf.w; }
  if(!wsum) return {score:0, label:"Veri yok", notes:[], cls:"flat"};
  let score=sc/wsum*100;
  const has=(k,tfs)=>tfs.filter(t=>by[t] && by[t].flags.some(f=>f.k===k));
  const big=["D","W"], mid=["240"], small=["15","60"];
  const bigBull=big.filter(t=>by[t] && by[t].score>0.25), bigBear=big.filter(t=>by[t] && by[t].score<-0.25);
  const lowBull=[...small,...mid].filter(t=>by[t] && by[t].flags.some(f=>["bull","hbull","acc","absorb","vbuy"].includes(f.k)));
  const lowBear=[...small,...mid].filter(t=>by[t] && by[t].flags.some(f=>["bear","hbear","dist","pump","vsell"].includes(f.k)));
  const notes=[]; const L=t=>TFS.find(x=>x.k===t).lbl;
  if(bigBull.length && lowBull.length){ score+=10; notes.push({c:"up", t:`Büyük resim alıcılardan yana (${bigBull.map(L).join(", ")}) ve ${lowBull.map(L).join(", ")} grafikte alım işareti var: zaman dilimleri birbirini destekliyor.`}); }
  else if(bigBear.length && lowBear.length){ score-=10; notes.push({c:"down", t:`Büyük resim satıcılardan yana (${bigBear.map(L).join(", ")}) ve ${lowBear.map(L).join(", ")} grafikte de satış işareti var: düşüş baskısı birden çok zaman diliminde.`}); }
  else if(bigBear.length && lowBull.length){ score-=5; notes.push({c:"warn", t:`${lowBull.map(L).join(", ")} grafikte alım işareti var ama ${bigBear.map(L).join(", ")} grafik hâlâ satıcıların elinde: trende karşı kısa vadeli tepki olabilir, daha riskli.`}); }
  else if(bigBull.length && lowBear.length){ notes.push({c:"warn", t:`${bigBull.map(L).join(", ")} grafik alıcılardan yana, ${lowBear.map(L).join(", ")} grafikteki satış işareti büyük trend içinde düzeltme olabilir.`}); }
  const acc=has("acc",["240","D","W"]); if(acc.length>=2) notes.push({c:"up", t:`${acc.map(L).join(" ve ")} grafikte sessiz birikme: fiyat yatay kalırken OBV yükseliyor. Kırılım gelirse hacimle desteklenmiş olur.`});
  const pump=has("pump",["60","240","D"]); if(pump.length>=2) notes.push({c:"down", t:`${pump.map(L).join(" ve ")} grafikte fiyat yükselirken OBV düşüyor: yükseliş hacimle desteklenmiyor, şişme riski.`});
  const hb=has("hbull",["60","240","D"]); if(hb.length && bigBull.length) notes.push({c:"up", t:`${hb.map(L).join(", ")} grafikte gizli boğa uyumsuzluğu: yükseliş trendinde geri çekilme alıcılarla karşılanıyor (trend devamı işareti).`});
  const hs=has("hbear",["60","240","D"]); if(hs.length && bigBear.length) notes.push({c:"down", t:`${hs.map(L).join(", ")} grafikte gizli ayı uyumsuzluğu: düşüş trendindeki tepki satışla karşılanıyor (trend devamı işareti).`});
  const vb=has("vbuy",["15","60","240","D"]), vs=has("vsell",["15","60","240","D"]);
  if(vb.length>=2){ score+=5; notes.push({c:"up", t:`${vb.map(L).join(" ve ")} grafikte aynı anda yüklü alım hacmi: alıcılar birden çok zaman diliminde agresif.`}); }
  else if(vs.length>=2){ score-=5; notes.push({c:"down", t:`${vs.map(L).join(" ve ")} grafikte aynı anda yüklü satış hacmi: satıcılar birden çok zaman diliminde agresif.`}); }
  const bd=has("bull",["15","60","240","D","W"]), sd=has("bear",["15","60","240","D","W"]);
  if(bd.length>=2 && !notes.some(n=>n.c==="up")) notes.push({c:"up", t:`${bd.map(L).join(", ")} grafikte birlikte boğa uyumsuzluğu: satış baskısı birden çok zaman diliminde zayıflıyor.`});
  if(sd.length>=2 && !notes.some(n=>n.c==="down")) notes.push({c:"down", t:`${sd.map(L).join(", ")} grafikte birlikte ayı uyumsuzluğu: yükseliş birden çok zaman diliminde güç kaybediyor.`});
  score=Math.max(-100,Math.min(100,score));
  const label = score>=40?"Güçlü alıcı baskısı":score>=15?"Alıcılar önde":score<=-40?"Güçlü satıcı baskısı":score<=-15?"Satıcılar önde":"Kararsız";
  return {score:Math.round(score), label, notes, cls: score>=15?"up":score<=-15?"down":"flat"};
}
const NAMES={bull:"Boğa uyumsuzluğu",hbull:"Gizli boğa",acc:"Birikme",absorb:"Düşüşte alım",upvol:"Hacimli yükseliş",vbuy:"Hacim patlaması (alım)",
  bear:"Ayı uyumsuzluğu",hbear:"Gizli ayı",dist:"Dağıtım",pump:"Şişme",dnvol:"Hacimli düşüş",vsell:"Hacim patlaması (satış)",vmix:"Hacim patlaması"};
const SHORT={bull:"Boğa uyms.",hbull:"Gizli boğa",acc:"Birikme",absorb:"Düşüşte alım",upvol:"Hacimli",vbuy:"Alım",bear:"Ayı uyms.",hbear:"Gizli ayı",dist:"Dağıtım",pump:"Şişme",dnvol:"Hacimli",vsell:"Satış",vmix:"Hacim"};
const DIR={bull:1,hbull:1,acc:1,absorb:1,upvol:1,vbuy:1,bear:-1,hbear:-1,dist:-1,pump:-1,dnvol:-1,vsell:-1,vmix:0};

/* ===== Kıvanç Özbilgiç göstergeleri: AlphaTrend (v5) ve SuperTrend (v4), Pine koduyla birebir ===== */
function trSeries(B){ return B.map((b,i)=>i? Math.max(b.h-b.l, Math.abs(b.h-B[i-1].c), Math.abs(b.l-B[i-1].c)) : b.h-b.l); }
function smaN(a,n){ const o=new Array(a.length).fill(null); let s=0; for(let i=0;i<a.length;i++){ s+=a[i]; if(i>=n) s-=a[i-n]; if(i>=n-1) o[i]=s/n; } return o; }
function rmaN(a,n){ const o=new Array(a.length).fill(null); let p=null; for(let i=0;i<a.length;i++){ if(i<n-1) continue; if(p==null){ let s=0; for(let j=i-n+1;j<=i;j++) s+=a[j]; p=s/n; } else p=(p*(n-1)+a[i])/n; o[i]=p; } return o; }
// SuperTrend: Periods=10, src=hl2, Multiplier=3, changeATR=true (atr = RMA)
function superTrendK(B, per=10, mult=3, changeATR=true){
  const N=B.length, tr=trSeries(B), A=changeATR?rmaN(tr,per):smaN(tr,per);
  const up=new Array(N).fill(null), dn=new Array(N).fill(null), trend=new Array(N).fill(1);
  for(let i=0;i<N;i++){
    const src=(B[i].h+B[i].l)/2;
    if(A[i]==null){ trend[i]= i? trend[i-1] : 1; continue; }
    let u=src-mult*A[i], d=src+mult*A[i];
    const u1 = up[i-1]!=null ? up[i-1] : u, d1 = dn[i-1]!=null ? dn[i-1] : d;
    if(i>0 && B[i-1].c>u1) u=Math.max(u,u1);
    if(i>0 && B[i-1].c<d1) d=Math.min(d,d1);
    up[i]=u; dn[i]=d;
    const t0 = i? trend[i-1] : 1;
    trend[i] = t0===-1 && B[i].c>d1 ? 1 : t0===1 && B[i].c<u1 ? -1 : t0;
  }
  const buy=trend.map((t,i)=>i>0 && t===1 && trend[i-1]===-1), sell=trend.map((t,i)=>i>0 && t===-1 && trend[i-1]===1);
  return {up, dn, trend, buy, sell, line: trend.map((t,i)=>t===1?up[i]:dn[i])};
}
// Pine ta.mfi(hlc3, n)
function mfiN(B,n){
  const N=B.length, src=B.map(b=>(b.h+b.l+b.c)/3), pos=new Array(N), neg=new Array(N), o=new Array(N).fill(null);
  for(let i=0;i<N;i++){ const ch = i? src[i]-src[i-1] : null; pos[i]=B[i].v*((ch!=null && ch<=0) ? 0 : src[i]); neg[i]=B[i].v*((ch!=null && ch>=0) ? 0 : src[i]); }
  let sp=0, sn=0; for(let i=0;i<N;i++){ sp+=pos[i]; sn+=neg[i]; if(i>=n){ sp-=pos[i-n]; sn-=neg[i-n]; }
    if(i>=n-1){ o[i] = sn===0 ? (sp===0 ? null : 100) : 100-100/(1+sp/sn); } }
  return o;
}
// AlphaTrend: coeff=1, AP=14, MFI (hacim verisi var)
function alphaTrend(B, coeff=1, AP=14){
  const N=B.length, A=smaN(trSeries(B),AP), M=mfiN(B,AP), at=new Array(N).fill(null);
  for(let i=0;i<N;i++){
    const prev = i && at[i-1]!=null ? at[i-1] : 0;
    if(A[i]==null){ at[i]=null; continue; }
    const upT=B[i].l-A[i]*coeff, downT=B[i].h+A[i]*coeff;
    at[i] = (M[i]!=null && M[i]>=50) ? (upT<prev ? prev : upT) : (downT>prev ? prev : downT);
  }
  const g=i=>at[i]; const bRaw=new Array(N).fill(false), sRaw=new Array(N).fill(false);
  for(let i=3;i<N;i++){ if(g(i)==null||g(i-2)==null||g(i-1)==null||g(i-3)==null) continue;
    bRaw[i] = g(i)>g(i-2) && g(i-1)<=g(i-3); sRaw[i] = g(i)<g(i-2) && g(i-1)>=g(i-3); }
  // Pine: BUY = buySignalk and O1 > K2  (son SELL, önceki BUY'dan en az 2 mum sonra olmalı); SELL simetrik
  const buy=new Array(N).fill(false), sell=new Array(N).fill(false); let lb=null, ls=null;
  for(let i=0;i<N;i++){
    const lbPrev=lb, lsPrev=ls;            // i-1'e kadarki son ham sinyaller
    if(bRaw[i]) lb=i; if(sRaw[i]) ls=i;
    if(bRaw[i] && lbPrev!=null && ls!=null && (i-1-lbPrev) > (i-ls)) buy[i]=true;
    if(sRaw[i] && lsPrev!=null && lb!=null && (i-1-lsPrev) > (i-lb)) sell[i]=true;
  }
  return {at, buy, sell, bRaw, sRaw};
}
// sinyal listesinden işlem sonuçları (AL -> sonraki SAT)
function tradeStats(B, buy, sell, from){
  const tr=[]; let en=null, ei=null;
  for(let i=from;i<B.length;i++){
    if(en==null && buy[i]){ en=B[i].c; ei=i; }
    else if(en!=null && sell[i]){ tr.push({pnl:(B[i].c/en-1)*100, bars:i-ei}); en=null; }
  }
  const open = en!=null ? {pnl:(B[B.length-1].c/en-1)*100, bars:B.length-1-ei} : null;
  const n=tr.length, win=tr.filter(t=>t.pnl>0).length;
  return {n, win: n? win/n*100 : null, avg: n? tr.reduce((a,t)=>a+t.pnl,0)/n : null, open};
}
function lastIdx(arr){ for(let i=arr.length-1;i>=0;i--) if(arr[i]) return i; return null; }
function kivanc(B, H){
  const N=B.length; if(N<40) return null;
  const st=superTrendK(B), at=alphaTrend(B), last=N-1;
  const atB=lastIdx(at.buy), atS=lastIdx(at.sell);
  const atDir = atB==null && atS==null ? (at.at[last]>at.at[last-2]?1:-1) : (atB!=null && (atS==null || atB>atS) ? 1 : -1);
  const atAgo = atDir>0 ? (atB!=null? last-atB : null) : (atS!=null? last-atS : null);
  let stAgo=0; for(let i=last;i>0 && st.trend[i-1]===st.trend[last];i--) stAgo++;
  // ikisi birden: her ikisi yukarıya döndüğü andan itibaren
  const both = new Array(N).fill(0); let a=0, s0=0;
  for(let i=0;i<N;i++){ if(at.buy[i]) a=1; if(at.sell[i]) a=-1; s0=st.trend[i]; both[i]= a===1&&s0===1 ? 1 : a===-1&&s0===-1 ? -1 : 0; }
  const bBuy=both.map((v,i)=>i>0 && v===1 && both[i-1]!==1), bSell=both.map((v,i)=>i>0 && v!==1 && both[i-1]===1);
  const W=Math.min(50,N-1);
  return {
    at:{dir:atDir, ago:atAgo, line:at.at[last], fresh: at.buy[last]?1:at.sell[last]?-1:0, price:atDir>0&&atB!=null?B[atB].c:atDir<0&&atS!=null?B[atS].c:null},
    st:{dir:st.trend[last], ago:stAgo, line:st.line[last], fresh: st.buy[last]?1:st.sell[last]?-1:0},
    both: both[last], bothAgo: (()=>{ let n=0; for(let i=last;i>0 && both[i-1]===both[last];i--) n++; return n; })(),
    get bothFresh(){ return this.both!==0 && this.bothAgo<=1 ? this.both : 0; },
    stats:{ at:tradeStats(B,at.buy,at.sell,W), st:tradeStats(B,st.buy,st.sell,W), both:tradeStats(B,bBuy,bSell,W), bars:N-W },
    ev: H ? kEvents(B, bBuy, H) : [],
    close:B[last].c, t:B[last].ct
  };
}
/* geçmiş çift AL olayları: her olaydan H[j] mum sonra getiri (%) ve OBV teyidi */
function kEvents(B, bBuy, H){
  const N=B.length, O=obvSeries(B), out=[];
  for(let i=30;i<N;i++){ if(!bBuy[i]) continue;
    let vs=0; for(let j=i-19;j<=i;j++) vs+=B[j].v;
    const ob = vs>0 ? slope(O,i-19,i)*19/vs : 0;              // son 20 mumda OBV değişimi / toplam hacim
    const ret = H.map(h=> i+h<N ? (B[i+h].c/B[i].c-1)*100 : null);
    let dd=0; for(let j=i+1;j<=Math.min(N-1,i+H[H.length-1]);j++) dd=Math.min(dd,(B[j].l/B[i].c-1)*100);
    out.push({t:B[i].ct, p:B[i].c, ob, ret, dd});
  }
  return out;
}
/* oluşmakta olan (kapanmamış) mum: şimdiye kadarki hacim, tahmini tam hacim / normal hacim, alıcı payı */
function partial(rows, now){
  now=now||Date.now(); if(!rows || rows.length<10) return null;
  const r=rows[rows.length-1], t=+r[0], ct=+r[6]; if(ct<now) return null;
  const frac=Math.max(0.0001,Math.min(1,(now-t)/(ct-t+1))), v=+r[5], tb=+r[9];
  const prev=rows.slice(-21,-1).map(x=>+x[5]).filter(x=>x>0), med=median(prev); if(!med) return null;
  const c=+r[4], o=+r[1];
  return {frac, v, proj:v/frac, r:(v/frac)/med, sofar:v/med, b: v>0? tb/v : null, chg:(c/o-1)*100};
}


/* ================= PATLAMAYA HAZIR (sıkışma + hacim + alıcı + OBV, fiyat henüz yerinde) ================= */
function readyAt(B, i, ctx){
  // ctx: önceden hesaplanmış seriler (atr, bbw, obv)
  if(i<110) return null;
  const {atr, bbw, O} = ctx, c=B[i].c, a=atr[i]; if(!a || !bbw[i]) return null;
  let rk=0, nn=0; for(let k=i-100;k<i;k++) if(bbw[k]!=null){ nn++; if(bbw[k]<=bbw[i]) rk++; }
  const pctl = nn ? rk/nn*100 : 50;                                   // bant genişliği son 100 mumun yüzde kaçında
  let hi=-Infinity, lo=Infinity; for(let k=i-19;k<=i;k++){ hi=Math.max(hi,B[k].h); lo=Math.min(lo,B[k].l); }
  let hiP=-Infinity; for(let k=i-20;k<i;k++) hiP=Math.max(hiP,B[k].h);   // bu mum hariç 20 mum tepesi
  const vNow=median(B.slice(i-9,i+1).map(x=>x.v)), vBase=median(B.slice(i-50,i-10).map(x=>x.v));
  const vR = vBase>0 ? vNow/vBase : 1;
  let sv=0, sb=0; for(let k=i-9;k<=i;k++){ sv+=B[k].v; sb+=B[k].tb||0; }
  const buy = sv>0 && sb>0 ? sb/sv : null;
  let vs=0; for(let k=i-19;k<=i;k++) vs+=B[k].v;
  const mO = vs>0 ? slope(O,i-19,i)*19/vs : 0;
  let oMax=-Infinity, pMax=-Infinity; for(let k=i-50;k<i;k++){ oMax=Math.max(oMax,O[k]); pMax=Math.max(pMax,B[k].h); }
  const obvLead = O[i]>=oMax && c < pMax - a;                         // OBV 50 mumun zirvesinde, fiyat değil
  let l1=Infinity, l0=Infinity; for(let k=i-9;k<=i;k++) l1=Math.min(l1,B[k].l); for(let k=i-19;k<i-9;k++) l0=Math.min(l0,B[k].l);
  const hl = l1>l0;
  const pos = hi>lo ? (c-lo)/(hi-lo) : 0.5;
  const move10 = (c-B[i-10].c)/a;
  const started = Math.abs(move10)>1.8 || c>hiP+0.5*a;                 // hareket başlamış: artık "hazır" değil
  let sc=0; const why=[], neg=[];
  if(pctl<=10){ sc+=25; why.push("çok sıkışmış"); } else if(pctl<=25){ sc+=16; why.push("sıkışmış"); } else if(pctl<=40){ sc+=6; }
  if(vR>=2){ sc+=25; why.push(`hacim ${vR.toFixed(1)}x`); } else if(vR>=1.6){ sc+=18; why.push(`hacim ${vR.toFixed(1)}x`); } else if(vR>=1.3){ sc+=10; why.push(`hacim ${vR.toFixed(1)}x`); }
  if(buy!=null){ if(buy>=0.56){ sc+=15; why.push(`alıcı %${Math.round(buy*100)}`); } else if(buy>=0.53){ sc+=9; why.push(`alıcı %${Math.round(buy*100)}`); } else if(buy<=0.46){ sc-=10; neg.push(`satıcı ağır (alıcı %${Math.round(buy*100)})`); } }
  if(mO>=0.25){ sc+=12; why.push("OBV güçlü yükseliyor"); } else if(mO>=0.12){ sc+=7; why.push("OBV yükseliyor"); } else if(mO<=-0.15){ sc-=10; neg.push("OBV düşüyor"); }
  if(obvLead){ sc+=10; why.push("OBV zirvede, fiyat geride"); }
  if(hl){ sc+=6; why.push("dipler yükseliyor"); }
  if(pos>=0.6){ sc+=6; why.push("aralığın üst bölgesinde"); } else if(pos<=0.25){ sc-=4; neg.push("aralığın dibinde"); }
  sc=Math.max(0,Math.min(100,Math.round(sc)));
  const volUp = vR>=1.3, squeeze = pctl<=40;
  const ok = !started && volUp && (squeeze || mO>=0.12) && sc>=50;
  const dirUp = (buy==null||buy>=0.52) && mO>0, dirDn = (buy!=null && buy<=0.47) && mO<0;
  return {ok, started, sc, pctl, vR, buy, mO, obvLead, hl, pos, hi, lo, hiP, atr:a, c, move10,
          dir: dirUp?1:dirDn?-1:0, why, neg, t:B[i].ct};
}
function readyCtx(B){
  const N=B.length, tr=trSeries(B), atr=rmaN(tr,14), O=obvSeries(B), bbw=new Array(N).fill(null);
  for(let i=19;i<N;i++){ let m=0; for(let k=i-19;k<=i;k++) m+=B[k].c; m/=20; let v=0; for(let k=i-19;k<=i;k++) v+=(B[k].c-m)**2; bbw[i]= m>0 ? 4*Math.sqrt(v/20)/m*100 : null; }
  return {atr, bbw, O};
}
/* son mumdaki durum + geçmişte "hazır" olduğu anlardan sonra ne olduğu */
function ready(B, H){
  const N=B.length; if(N<120) return null;
  const ctx=readyCtx(B), last=N-1, now=readyAt(B,last,ctx);
  if(!now) return null;
  let since=null; for(let i=last;i>=Math.max(110,last-10);i--){ const r=i===last?now:readyAt(B,i,ctx); if(r && r.ok){ since={i, ago:last-i, hi:r.hiP, lo:r.lo, sc:r.sc}; } else if(i<last) break; }
  // geçmiş: hazır anları (her serinin ilk mumu) ve tüm mumlar için H mum içindeki en büyük hareket
  const ev=[], base=[]; let prevOk=false;
  if(H){ for(let i=110;i<N-H;i++){
    const r=readyAt(B,i,ctx); if(!r) { prevOk=false; continue; }
    let up=0, dn=0, first=0; const c=B[i].c;
    for(let k=i+1;k<=i+H;k++){ up=Math.max(up,(B[k].h/c-1)*100); dn=Math.min(dn,(B[k].l/c-1)*100);
      if(!first){ if(B[k].h>r.hiP && B[k].c>r.hiP) first=1; else if(B[k].l<r.lo && B[k].c<r.lo) first=-1; } }
    const end=(B[i+H].c/c-1)*100, rec={up, dn, end, first, dir:r.dir};
    base.push(rec); if(r.ok && !prevOk) ev.push(rec); prevOk=r.ok;
  } }
  return {...now, since, ev, base};
}

const OBV={TFS,P,WEIGHT,kivanc,partial,ready,readyAt,readyCtx,superTrendK,alphaTrend,mfiN,fromBinance,obvSeries,analyze,combine,NAMES,SHORT,DIR,_pivots:pivots,_slope:slope};
if(typeof module!=="undefined" && module.exports) module.exports=OBV; else root.OBV=OBV;
})(typeof globalThis!=="undefined"?globalThis:this);
