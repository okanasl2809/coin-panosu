// Bulutta hacim artışı takibi (panodaki "Hacim Patlaması" ile aynı mantık, spot verisiyle).
// Her dakika kapanışından ~20 sn sonra izlenen coinlerin 1 dk mumlarını alır; 1 saat, 4 saat ve günlük hacmi
// normaliyle (saat etkisi düzeltilmiş) karşılaştırır, toplama mı dağıtım mı yorumlar, zaman dilimleri arası geçişi yazar.
const L = { 15: "15 dk", 60: "1 saat", 240: "4 saat", 1440: "Günlük" };
const HOT = { 15: 3, 60: 2.5, 240: 1.8, 1440: 1.5 };
const W = [15, 60, 240, 1440];

export function createHacim({ cfg, api, tv, fmt, pct, fmtUsd, notify, state }) {
  const C = Object.assign({ coin_sayisi: 150, esik_15: 6, min_usd_15: 150000, bekleme_dk_15: 45, esik_60: 5, esik_240: 3, esik_gunluk: 2.5, min_usd_60: 300000, min_usd_240: 1000000, min_usd_gunluk: 5000000,
    bekleme_dk_60: 90, bekleme_dk_240: 240, bekleme_dk_gunluk: 720, sadece_yukari: false, en_fazla_saatte: 12 }, cfg || {});
  const ESIK = { 15: [C.esik_15, C.min_usd_15, C.bekleme_dk_15], 60: [C.esik_60, C.min_usd_60, C.bekleme_dk_60], 240: [C.esik_240, C.min_usd_240, C.bekleme_dk_240], 1440: [C.esik_gunluk, C.min_usd_gunluk, C.bekleme_dk_gunluk] };
  const co = new Map();            // sym -> { k:[1dk], k5:[5dk 24 sa], med5, n5, sig5, avgH, hf, t5, tH }
  let lastMin = 0, sentHour = { h: 0, n: 0 };
  const son = new Map();           // sym -> son hesaplanan durum (SKR eşleştirmesi için)
  state.hacimSeen = state.hacimSeen || {};

  const trim = a => { const s = a.slice().sort((x, y) => x - y); const k = s.slice(0, Math.max(1, Math.floor(s.length * 0.95))); return { avg: k.reduce((x, y) => x + y, 0) / k.length, cap: k[k.length - 1] }; };
  async function base5(sym, c) {
    const r = await api(`/klines?symbol=${sym}&interval=5m&limit=289`); const cur = Math.floor(Date.now() / 3e5) * 3e5;
    c.k5 = r.filter(x => +x[0] < cur).map(x => [+x[0], +x[1], +x[4], +x[7], +x[2], +x[3], +x[8], +x[10]]);
    if (c.k5.length < 100) return;
    c.med5 = trim(c.k5.map(x => x[3])).avg; c.n5 = c.k5.reduce((s, x) => s + x[6], 0) / c.k5.length;
    const rr = c.k5.filter(x => x[1] > 0).map(x => Math.abs(x[2] / x[1] - 1) * 100).sort((a, b) => a - b); c.sig5 = Math.max(0.05, rr[Math.floor(rr.length / 2)] * 1.25);
    c.t5 = Date.now();
  }
  async function baseH(sym, c) {
    const r = await api(`/klines?symbol=${sym}&interval=1h&limit=169`); const cur = Math.floor(Date.now() / 36e5) * 36e5;
    const rows = r.filter(x => +x[0] < cur); if (rows.length < 100) return;
    const t = trim(rows.map(x => +x[7])); c.avgH = t.avg;
    const sum = Array(24).fill(0), cnt = Array(24).fill(0);
    for (const x of rows) { const h = (new Date(+x[0]).getUTCHours() + 3) % 24; sum[h] += Math.min(+x[7], t.cap); cnt[h]++; }
    c.hf = sum.map((x, h) => cnt[h] >= 4 ? Math.min(2.5, Math.max(0.5, 0.3 + 0.7 * (x / cnt[h]) / t.avg)) : 1);
    c.tH = Date.now();
  }
  const hourF = (c, t0, t1) => { if (!c.hf) return 1; let s = 0, n = 0; for (let t = t0; t < t1; t += 3e5) { s += c.hf[(new Date(t).getUTCHours() + 3) % 24]; n++; } return n ? s / n : 1; };

  function info(c, w) {
    const cur = Math.floor(Date.now() / 6e4) * 6e4, done = c.k.filter(r => r[0] < cur);
    let v = 0, tb = 0, n = 0, hi = -Infinity, lo = Infinity, o, cl, mins, baseRaw;
    if (!done.length || cur - done[done.length - 1][0] > 3 * 6e4) return null;
    if (w <= 60) {
      if (!c.med5 || done.length < w) return null;
      const win = done.slice(-w); for (const r of win) { v += r[3]; tb += r[7]; n += r[6]; hi = Math.max(hi, r[4]); lo = Math.min(lo, r[5]); }
      o = win[0][1]; cl = win[win.length - 1][2]; mins = w; baseRaw = c.med5 * w / 5;
    } else {
      if (!c.avgH || !c.k5 || done.length < 60) return null;
      const rec = done.slice(-60), t1 = rec[0][0], start = cur - w * 6e4; mins = 60; let first = null;
      for (const r of rec) { v += r[3]; tb += r[7]; n += r[6]; hi = Math.max(hi, r[4]); lo = Math.min(lo, r[5]); }
      for (const r of c.k5) if (r[0] >= start && r[0] + 3e5 <= t1) { v += r[3]; tb += r[7]; n += r[6]; mins += 5; hi = Math.max(hi, r[4]); lo = Math.min(lo, r[5]); if (!first) first = r; }
      if (mins < w * 0.9) return null;
      o = first ? first[1] : rec[0][1]; cl = rec[rec.length - 1][2]; baseRaw = c.avgH * mins / 60;
    }
    const hf = w <= 240 ? hourF(c, cur - mins * 6e4, cur) : 1, base = baseRaw * hf;   // günlükte saat etkisi yok
    return { w, cl, r: v / base, rRaw: v / baseRaw, hf, v, p: o > 0 ? (cl / o - 1) * 100 : 0, b: v > 0 && tb > 0 ? tb / v : null, n,
      nr: c.n5 ? n / (c.n5 * mins / 5 * hf) : null, sz: c.n5 && n > 0 && c.med5 ? (v / n) / (c.med5 / c.n5) : null,
      cp: hi > lo ? (cl - lo) / (hi - lo) : 0.5, rng: lo > 0 ? (hi / lo - 1) * 100 : 0, typ: (c.sig5 || 0.3) * Math.sqrt(Math.max(1, mins / 5)) };
  }
  const low = (x, w) => x.v < ({ 15: 50000, 60: 150000, 240: 500000, 1440: 2000000 })[w] || (x.n > 0 && x.n < (w <= 15 ? 40 : w <= 60 ? 100 : w <= 240 ? 300 : 1000));
  function yorum(x, w) {
    if (x.r < 2) return null;
    const b = x.b, bp = b != null ? Math.round(b * 100) : null, p = x.p, typ = Math.max(0.3, x.typ || 1);
    const flat = Math.abs(p) < Math.max(1.5 * typ, w <= 15 ? 0.6 : w <= 60 ? 1.2 : w <= 240 ? 2.5 : 4);
    if (!flat && p > 0) {
      if (b != null && b < 0.48) return { l: "yükseliş satışa çarpıyor", g: "dist", t: "Fiyat çıktı ama hacmin çoğu satış: yukarıda satıcı var." };
      if (x.sz != null && x.sz <= 0.6 && x.nr != null && x.nr >= 3) return { l: "kalabalık giriş", g: "up", t: "Çok sayıda küçük işlemle sert yükseliş (FOMO): hızlı geri dönebilir." };
      return { l: "hareket başladı", g: "up", t: "Hacimli yükseliş başlamış; geç kalınmış olabilir, geri çekilme beklemek daha sağlıklı." };
    }
    if (!flat && p < 0) {
      if (b != null && b >= 0.55) return { l: "düşüşte toplama", g: "acc", t: "Fiyat düştü ama hacmin çoğu alım: düşüşü karşılayan alıcılar var." };
      return { l: "hacimli düşüş", g: "down", t: "Hacimli düşüş: panik ya da büyük satıcı var." };
    }
    if (b != null && b >= 0.55) {
      if (x.cp < 0.3) return { l: "alım emiliyor", g: "dist", t: `Alım ağır (%${bp}) ama fiyat itilemiyor, dipte kapanıyor: yukarıda satıcı var, dağıtım olabilir.` };
      const sc = 1 + (x.cp >= 0.5) + (x.sz != null && x.sz >= 1.8);
      return { l: sc >= 3 ? "toplanıyor (güçlü)" : "toplanıyor", g: "acc", t: `Hacim büyük, fiyat yerinde, alım ağır basıyor (%${bp})${x.sz >= 1.8 ? ", işlemler büyük (büyük oyuncular)" : ""}. Sessiz toplama işareti.` };
    }
    if (b != null && b <= 0.45) return x.cp >= 0.5 ? { l: "satış emiliyor", g: "acc", t: `Satış ağır (alım %${bp}) ama fiyat düşmüyor: aşağıda biri topluyor.` }
      : { l: "sessiz dağıtım", g: "dist", t: `Satış ağır (alım %${bp}), fiyat altta: büyük oyuncular yavaş yavaş satıyor olabilir.` };
    if (x.rng >= 2.5 * typ) return { l: "iki taraflı savaş", g: "mix", t: "Fiyat geniş aralıkta gidip gelmiş ama yerinde: kazananı kırılım belirler." };
    return { l: "yön belirsiz", g: "mix", t: "Hacim büyük ama alım ve satış dengede. Kırılımı izle." };
  }
  function gecis(R) {
    const g = w => R[w] && R[w].y && R[w].y.g, h = w => R[w] && R[w].hot, r = w => R[w] ? R[w].x.r : 0;
    const LIK = { 60: "1 saatlik", 240: "4 saatlik", 1440: "Günlük" }, DE = { 15: "son 15 dakikada", 60: "son 1 saatte", 240: "son 4 saatte" }, DIR = { 60: "1 saattir", 240: "4 saattir", 1440: "gün boyu" };
    for (const [lw, sw] of [[60, 15], [240, 60], [1440, 240]]) {
      const A = g(lw), S = g(sw); if (!A || !S || !h(lw)) continue;
      if (A === "acc" && S === "up") return `${LIK[lw]} toplamadan sonra ${DE[sw]} harekete geçti: kırılım başlıyor olabilir.`;
      if (A === "up" && (S === "dist" || S === "down")) return `${LIK[lw]} yükselişin ardından ${DE[sw]} satış geliyor: kâr satışı olabilir.`;
      if (A === "up" && (S === "acc" || S === "mix") && h(sw)) return `${LIK[lw]} yükseliş ${DE[sw]} duruldu, fiyat dengeleniyor.`;
      if (A === "acc" && S === "acc" && h(sw)) return `Toplama ${DIR[lw]} sürüyor, ${DE[sw]} ${sw === 15 ? "da" : "de"} devam ediyor.`;
      if (A === "dist" && S === "down") return `${LIK[lw]} dağıtımdan sonra ${DE[sw]} düşüşe geçti.`;
      if (A === "down" && S === "acc" && h(sw)) return `${LIK[lw]} düşüşün ardından ${DE[sw]} alım geliyor: dip arayışı.`;
    }
    if (h(15) && !h(60)) return "Yeni başladı: yalnız son 15 dakikada. Sürerse 1 saate yayılır; tek seferlik de olabilir.";
    if (h(60) && !h(240)) return "Yeni başladı: son 1 saatte. Sürerse 4 saate yayılır; tek seferlik de olabilir.";
    if (h(60) && h(240) && !h(1440)) return "Birkaç saattir sürüyor, güne yayılıyor: ilgi artıyor.";
    if (h(240) && h(1440)) return "Gün boyu süren yüksek hacim: kalıcı ilgi var.";
    if (!h(60) && h(240) && r(60) < r(240) / 2) return "Patlama birkaç saat önce oldu, şimdi soğuyor.";
    if (!h(60) && !h(240) && h(1440)) return "Gün içinde yoğun hacim vardı, şu an sakin.";
    return "";
  }

  async function refreshBases(syms) {
    const need5 = syms.filter(s => { const c = co.get(s); return !c || !c.t5 || Date.now() - c.t5 > 30 * 6e4; }).slice(0, 40);
    const needH = syms.filter(s => { const c = co.get(s); return !c || !c.tH || Date.now() - c.tH > 6 * 36e5; }).slice(0, 25);
    const get = s => { let c = co.get(s); if (!c) { c = { k: [] }; co.set(s, c); } return c; };
    for (const s of need5) { try { await base5(s, get(s)); } catch (e) {} }
    for (const s of needH) { try { await baseH(s, get(s)); } catch (e) {} }
  }

  async function tick(allSyms, ek = []) {
    const n = Date.now(), m = Math.floor(n / 6e4) * 6e4;
    if (n - m < 20000 || m === lastMin) return; lastMin = m;
    const syms = [...new Set([...ek, ...allSyms.slice(0, C.coin_sayisi)])];   // ek: gruplarda paylaşılan coinler (ilk 150'de olmasa da)
    await refreshBases(syms);
    const hits = [];
    let qi = 0; const list = syms.filter(s => co.get(s) && co.get(s).med5);
    await Promise.all(Array.from({ length: 6 }, async () => { while (qi < list.length) { const s = list[qi++]; await one(s); } }));
    async function one(s) {
      const c = co.get(s);
      try {
        const lim = c.k.length >= 61 && c.k[c.k.length - 1][0] >= m - 3 * 6e4 ? 3 : 61;
        const r = await api(`/klines?symbol=${s}&interval=1m&limit=${lim}`);
        const add = r.map(x => [+x[0], +x[1], +x[4], +x[7], +x[2], +x[3], +x[8], +x[10]]);
        const mp = new Map(c.k.map(x => [x[0], x])); for (const x of add) mp.set(x[0], x);
        c.k = [...mp.values()].sort((a, b) => a[0] - b[0]).filter(x => x[0] > m - 70 * 6e4);
      } catch (e) { return; }
      const R = {};
      for (const w of W) { const x = info(c, w); if (!x) continue; const lw = low(x, w); R[w] = { x, y: lw ? null : yorum(x, w), hot: !lw && x.r >= HOT[w] }; }
      son.set(s, { R, gc: gecis(R), t: n });
      // yalnızca hareketi BAŞLAYACAK (toplama) ya da YENİ BAŞLAMIŞ olanlar; geç kalınmışlar, dağıtım ve düşüşler bildirilmez
      const GEC = { 15: C.gec_15 ?? 3, 60: C.gec_60 ?? 6, 240: C.gec_240 ?? 12, 1440: C.gec_gunluk ?? 20 };   // fiyat bundan fazla çıkmışsa "geç"
      const ok = [];
      for (const w of W) {
        const me = R[w], [e, u, bk] = ESIK[w];
        if (!me || !me.y || me.x.r < e || me.x.v < u) continue;
        const bas = me.y.g === "acc";
        const yeni = me.y.g === "up" && me.y.l === "hareket başladı" && me.x.p > 0 && me.x.p <= GEC[w];
        if (!bas && !yeni) continue;
        const key = s + "|" + w, prev = state.hacimSeen[key];
        if (prev && n - prev.t < bk * 6e4 && me.x.r < prev.r * 2 && me.y.l === prev.l) continue;   // aynı durum tekrar etmesin
        ok.push({ w, me, tur: yeni ? "yeni" : "bas" });
        state.hacimSeen[key] = { t: n, r: me.x.r, l: me.y.l };
      }
      if (ok.length) hits.push({ s, R, ok });
    }
    for (const k in state.hacimSeen) if (n - state.hacimSeen[k].t > 2 * 864e5) delete state.hacimSeen[k];
    if (!hits.length) return;
    const hr = Math.floor(n / 36e5); if (sentHour.h !== hr) sentHour = { h: hr, n: 0 };
    const best = h => h.ok.reduce((a, b) => (b.me.x.r > a.me.x.r ? b : a));
    hits.sort((a, b) => (b.ok.some(o => o.tur === "yeni") - a.ok.some(o => o.tur === "yeni")) || (best(b).me.x.r - best(a).me.x.r));
    for (const h of hits) {
      if (sentHour.n >= C.en_fazla_saatte) break; sentHour.n++;
      const { s, R } = h, top = h.ok.find(o => o.tur === "yeni") || best(h), w = top.w, me = top.me, base = s.replace(/USDT$/, "");
      const yeni = top.tur === "yeni", baslik = yeni ? "🚀 HAREKET YENİ BAŞLADI" : "🟢 HAREKET BAŞLAYABİLİR";
      const tfs = h.ok.map(o => L[o.w]).join(" + ");
      const ev = [me.x.b != null ? `alım %${Math.round(me.x.b * 100)}` : "", me.x.sz >= 2 ? `büyük işlemler ${me.x.sz.toFixed(1).replace(".", ",")}x` : "", me.x.hf >= 1.3 ? "yoğun saat" : ""].filter(Boolean).join(" · ");
      const strip = W.map(k => R[k] ? `${L[k]} ${R[k].x.r.toFixed(1).replace(".", ",")}x${R[k].y ? " " + R[k].y.l : ""}` : `${L[k]} –`).join(" | ");
      const gc = gecis(R);
      const text = `${baslik} · ${base}/USDT · ${tfs}\n${L[w]}: normalin ${me.x.r.toFixed(1).replace(".", ",")} katı (${fmtUsd(me.x.v)}) · fiyat ${pct(me.x.p)}\nYorum: ${me.y.l}${ev ? " · " + ev : ""}\n${yeni ? `Hacimli yükseliş yeni başladı, fiyat henüz ${pct(me.x.p)}. Sağlıklı devam için geri çekilmelerde hacmin azalması ve fiyatın yeni seviyenin üstünde kalması beklenir.` : me.y.t}\n${strip}${gc ? "\nGeçiş: " + gc : ""}\n${tv(s)}`;
      notify(text, { t: n, s, w, tur: top.tur, tfs: h.ok.map(o => o.w), r: +me.x.r.toFixed(2), l: me.y.l, p: +me.x.p.toFixed(2), v: Math.round(me.x.v), gc });
    }
  }
  return { tick, info: () => ({ coins: co.size }), durum: s => { const d = son.get(s); return d && Date.now() - d.t < 5 * 6e4 ? d : null; } };
}
