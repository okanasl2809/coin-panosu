// "SKR 4 Şart v5" Pine göstergesinin AL tarafı (Okan'ın TradingView sistemi), bulutta:
//  - SKR TAM ONAY AL: 4/4 şart (Ichimoku, 50/200 ortalama, OBV > EMA21, son 5 mumda sıkışma) kapanmış mumda ilk kez
//  - TENKAN GÜÇLÜ AL: Tenkan, Kijun'u bulutun ÜSTÜNDE yukarı keser (kapanmış mum)
// Bu sinyaller, hacim takibindeki "hareket başlayabilir / yeni başladı" durumuyla aynı anda olursa özel "KESİN BAK" mesajı gider.
const TFS = { "15": { iv: "15m", ms: 9e5, ad: "15 dk", gecerli: 4 }, "60": { iv: "1h", ms: 36e5, ad: "1 saat", gecerli: 4 }, "240": { iv: "4h", ms: 144e5, ad: "4 saat", gecerli: 3 },
  "480": { iv: "8h", ms: 288e5, ad: "8 saat", gecerli: 3 }, "720": { iv: "12h", ms: 432e5, ad: "12 saat", gecerli: 2 },
  "D": { iv: "1d", ms: 864e5, ad: "günlük", gecerli: 2 }, "W": { iv: "1w", ms: 6048e5, ad: "haftalık", gecerli: 1 } };

/* ---------- Pine fonksiyonlarının birebir karşılıkları ---------- */
const mid = (H, L, i, n) => { if (i < n - 1) return NaN; let h = -Infinity, l = Infinity; for (let k = i - n + 1; k <= i; k++) { if (H[k] > h) h = H[k]; if (L[k] < l) l = L[k]; } return (h + l) / 2; };
const sma = (a, n) => { const o = new Array(a.length).fill(NaN); let s = 0; for (let i = 0; i < a.length; i++) { s += a[i]; if (i >= n) s -= a[i - n]; if (i >= n - 1) o[i] = s / n; } return o; };
const stdevP = (a, n) => { const o = new Array(a.length).fill(NaN); for (let i = n - 1; i < a.length; i++) { let m = 0; for (let k = i - n + 1; k <= i; k++) m += a[k]; m /= n; let v = 0; for (let k = i - n + 1; k <= i; k++) v += (a[k] - m) ** 2; o[i] = Math.sqrt(v / n); } return o; };
const ema = (a, n) => { const o = new Array(a.length), al = 2 / (n + 1); for (let i = 0; i < a.length; i++) o[i] = i ? al * a[i] + (1 - al) * o[i - 1] : a[i]; return o; };   // Pine ta.ema: ilk değerden başlar
const rma = (a, n) => { const o = new Array(a.length).fill(NaN); let s = 0; for (let i = 0; i < a.length; i++) { if (i < n - 1) { s += a[i]; continue; } if (i === n - 1) { s += a[i]; o[i] = s / n; continue; } o[i] = (o[i - 1] * (n - 1) + a[i]) / n; } return o; };

export function skrHesap(B, o = {}) {
  const P = Object.assign({ maKisa: 50, maUzun: 200, obvLen: 21, sqLen: 20, bb: 2, kc: 1.5, sqGeri: 5, stopKat: 2 }, o);
  const N = B.length, C = B.map(b => b.c), H = B.map(b => b.h), L = B.map(b => b.l), V = B.map(b => b.v);
  const TR = B.map((b, i) => i ? Math.max(b.h - b.l, Math.abs(b.h - B[i - 1].c), Math.abs(b.l - B[i - 1].c)) : b.h - b.l);
  const m1 = sma(C, P.maKisa), m2 = sma(C, P.maUzun), dev = stdevP(C, P.sqLen).map(x => x * P.bb), rng = sma(TR, P.sqLen).map(x => x * P.kc), atr = rma(TR, 14);
  const O = new Array(N).fill(0); for (let i = 1; i < N; i++) O[i] = O[i - 1] + (C[i] > C[i - 1] ? V[i] : C[i] < C[i - 1] ? -V[i] : 0);
  const oa = ema(O, P.obvLen);
  const tk = C.map((_, i) => mid(H, L, i, 9)), kj = C.map((_, i) => mid(H, L, i, 26)), sb = C.map((_, i) => mid(H, L, i, 52)), sa = tk.map((x, i) => (x + kj[i]) / 2);
  const at = i => {
    if (i < 52 + 25 || i < P.maUzun) return null;
    const ust = Math.max(sa[i - 25], sb[i - 25]);
    let sq = false; for (let k = i - P.sqGeri + 1; k <= i; k++) if (dev[k] < rng[k]) sq = true;
    const ich = C[i] > ust && tk[i] > kj[i], ma = C[i] > m1[i] && C[i] > m2[i], obv = O[i] > oa[i];
    return { ich, ma, obv, sq, n: ich + ma + obv + sq, tkAl: tk[i] > kj[i] && tk[i - 1] <= kj[i - 1] && C[i] > ust, c: C[i], atr: atr[i], kj: kj[i], t: B[i].t };
  };
  // son kapanmış mum = N-1 (çağıran, kapanmamış mumu çıkarır)
  const out = [];
  for (let i = N - 1; i >= Math.max(1, N - 8); i--) {
    const a = at(i), b = at(i - 1); if (!a || !b) continue;
    const ago = N - 1 - i;
    if (a.n === 4 && b.n < 4) out.push({ tur: "SKR", ago, ...a, stop: a.c - P.stopKat * a.atr });
    if (a.tkAl) out.push({ tur: "TK", ago, ...a, stop: a.c - P.stopKat * a.atr });
  }
  return { sinyaller: out, son: at(N - 1) };
}

export function createSkr({ cfg, api, tv, fmt, pct, fmtUsd, notify, izle, state, hacim }) {
  const C = Object.assign({ kesin_tf: ["60", "240", "480", "720", "D", "W"], btc_dususte_kesin: false, skr_tf: ["15", "60", "240", "D", "W"], tenkan_tf: ["15", "60", "240", "480", "720", "D", "W"], esik_15: 4, min_usd_15: 150000, esik_60: 3, esik_240: 2, esik_gunluk: 1.8,
    min_usd_60: 300000, min_usd_240: 1000000, min_usd_gunluk: 5000000, coin_sayisi: 150 }, cfg || {});
  state.skr = state.skr || {};            // sym -> [{tf, tur, t, c, stop, det}]
  state.skrSent = state.skrSent || {};
  let done = {};                          // tf -> son işlenen kapanış zamanı
  const tfsAll = [...new Set([...C.skr_tf, ...C.tenkan_tf])];

  async function scanTf(syms, tf) {
    const T = TFS[tf]; let qi = 0, n = 0;
    await Promise.all(Array.from({ length: 4 }, async () => { while (qi < syms.length) { const s = syms[qi++];
      try {
        const r = await api(`/klines?symbol=${s}&interval=${T.iv}&limit=300`); const cur = Math.floor(Date.now() / T.ms) * T.ms;
        const B = r.map(x => ({ t: +x[0], o: +x[1], h: +x[2], l: +x[3], c: +x[4], v: +x[5] })).filter(b => tf === "W" ? b.t + T.ms <= Date.now() + 1000 : b.t < cur);
        if (B.length < 280) continue;
        const { sinyaller } = skrHesap(B);
        for (const g of sinyaller) {
          if (g.tur === "SKR" && !C.skr_tf.includes(tf)) continue;
          if (g.tur === "TK" && !C.tenkan_tf.includes(tf)) continue;
          if (g.ago >= T.gecerli) continue;
          const list = state.skr[s] = state.skr[s] || [];
          if (list.some(x => x.tf === tf && x.tur === g.tur && x.t === g.t)) continue;
          list.push({ tf, tur: g.tur, t: g.t, c: g.c, stop: g.stop, det: { ich: g.ich, ma: g.ma, obv: g.obv, sq: g.sq }, bitis: g.t + (T.gecerli + 1) * T.ms }); n++;
        }
      } catch (e) {}
    } }));
    return n;
  }

  // her saat kapanışından ~40 sn sonra, o an kapanan zaman dilimlerini tara
  async function tick(allSyms) {
    const now = Date.now(), syms = allSyms.slice(0, C.coin_sayisi);
    for (const tf of tfsAll) {
      const T = TFS[tf];
      const close = tf === "W" ? (() => { const d = new Date(now); const day = (d.getUTCDay() + 6) % 7; return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - day); })() : Math.floor(now / T.ms) * T.ms;
      if (now - close < 40000 || done[tf] === close) continue;
      done[tf] = close;
      const n = await scanTf(syms, tf);
      if (n) console.log(`SKR ${T.ad}: ${n} yeni sinyal`);
    }
    for (const s in state.skr) { state.skr[s] = state.skr[s].filter(x => x.bitis > now); if (!state.skr[s].length) delete state.skr[s]; }
    for (const k in state.skrSent) if (now - state.skrSent[k] > 30 * 864e5) delete state.skrSent[k];
    check();
  }

  // sinyal + hacim aynı anda mı?
  function check() {
    const ESIK = { 15: [C.esik_15, C.min_usd_15], 60: [C.esik_60, C.min_usd_60], 240: [C.esik_240, C.min_usd_240], 1440: [C.esik_gunluk, C.min_usd_gunluk] };
    for (const s in state.skr) {
      const d = hacim && hacim.durum(s); if (!d) continue;
      const uyan = [15, 60, 240, 1440].filter(w => { const q = d.R[w]; if (!q || !q.y) return false; const [e, u] = ESIK[w];
        return q.x.r >= e && q.x.v >= u && (q.y.g === "acc" || (q.y.g === "up" && q.y.l === "hareket başladı" && q.x.p > 0 && q.x.p <= ({ 15: 3, 60: 6, 240: 12, 1440: 20 })[w])); });
      if (!uyan.length) continue;
      for (const g of state.skr[s]) {
        const key = `${s}|${g.tf}|${g.tur}|${g.t}`; if (state.skrSent[key]) continue;
        state.skrSent[key] = Date.now();
        const base = s.replace(/USDT$/, ""), T = TFS[g.tf], w = uyan.reduce((a, b) => (d.R[b].x.r > d.R[a].x.r ? b : a)), q = d.R[w];
        const ad = g.tur === "SKR" ? "SKR TAM ONAY AL (4/4)" : "TENKAN GÜÇLÜ AL";
        const ck = x => (x ? "✓" : "✗");
        const sart = g.tur === "SKR" ? `\nŞartlar: Ichimoku ✓ | Ortalama ✓ | OBV ✓ | Sıkışma ✓` : `\nŞartlar: Ichimoku ${ck(g.det.ich)} | Ortalama ${ck(g.det.ma)} | OBV ${ck(g.det.obv)} | Sıkışma ${ck(g.det.sq)}`;
        const mumOnce = Math.max(0, Math.round((Date.now() - g.t) / T.ms) - 1);
        const L = { 15: "15 dk", 60: "1 saat", 240: "4 saat", 1440: "Günlük" };
        const strip = [15, 60, 240, 1440].map(k => d.R[k] ? `${L[k]} ${d.R[k].x.r.toFixed(1).replace(".", ",")}x${d.R[k].y ? " " + d.R[k].y.l : ""}` : `${L[k]} –`).join(" | ");
        const hv = `${L[w]}: normalin ${q.x.r.toFixed(1).replace(".", ",")} katı (${fmtUsd(q.x.v)}) · ${q.y.l}${q.x.b != null ? " · alım %" + Math.round(q.x.b * 100) : ""} · fiyat ${pct(q.x.p)}`;
        const text = `🎯 KESİN BAK · ${base}/USDT\n${ad} · ${T.ad} grafikte${mumOnce ? ` · ${mumOnce} mum önce` : " · son mum"}${sart}\nSinyal fiyatı ${fmt(g.c)} · stop-loss ${fmt(g.stop)} (2 ATR)\nHacim: ${hv}\n${strip}${d.gc ? "\nGeçiş: " + d.gc : ""}\nNeden özel: TradingView sistemindeki AL sinyali ile hacim girişi (${q.y.g === "acc" ? "toplama" : "yeni başlayan hareket"}) aynı anda.\n${tv(s)}`;
        // A seviyesi: yalnız 1 saat ve üstü sinyaller, BTC düşüş rejiminde değilken. Diğerleri Coin Radar'a izleme notu olur.
        const btcAsagi = state.btcUp === false;
        const aSeviye = C.kesin_tf.includes(g.tf) && (!btcAsagi || C.btc_dususte_kesin);
        const rec = { t: Date.now(), s, tf: g.tf, tur: g.tur, st: g.t, c: g.c, stop: g.stop, w, r: +q.x.r.toFixed(2), l: q.y.l, a: aSeviye };
        if (aSeviye) notify(text, rec);
        else if (izle) izle(text.replace("🎯 KESİN BAK", "👀 İZLEME (A seviyesi değil: " + (C.kesin_tf.includes(g.tf) ? "BTC düşüş rejiminde" : T.ad + " grafik kısa vadeli") + ")").replace(/\nNeden özel:[^\n]*/, ""), rec);
      }
    }
  }
  return { tick, check, aktif: () => Object.values(state.skr).reduce((a, b) => a + b.length, 0) };
}
