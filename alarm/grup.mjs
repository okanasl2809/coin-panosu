// Gruplarda / kanallarda paylaşılan coinleri takibe alma.
// Kaynaklar:
//  1) Okan'ın bota (@okan_coin_alarm_bot) ilettiği (forward) ya da yazdığı mesajlar
//  2) Botun üye olduğu gruplardaki mesajlar (BotFather'da gizlilik modu kapalıysa tüm mesajlar)
//  3) config'teki herkese açık kanallar (t.me/s/<kanal> sayfası, giriş gerekmez)
// Mesajdaki coinler 48 saat izlenir; o sürede hacim "toplanıyor" ya da "hareket yeni başladı" olursa özel mesaj gider.
const DUR = new Set("USDT USDC BUSD FDUSD TUSD DAI EUR TRY USD AL SAT TP SL LONG SHORT BUY SELL THE AND FOR NEW PUMP DUMP ATH ROI APR APY NFT DEFI CEO ICO IDO IEO AI OK NOT BIG ALL HOT TOP VIP SPOT FUTURES ENTRY STOP TARGET HEDEF GİRİŞ KAR ZARAR BTCD NOW GO UP DOWN OUT GET WIN YES NO HI GM GN DYOR NFA TA FA PNL ONE".split(" "));
const L = { 15: "15 dk", 60: "1 saat", 240: "4 saat", 1440: "Günlük" };

export function createGrup({ cfg, tok, chat, fetchImpl, tg: tgAna, tv, fmt, pct, fmtUsd, state, hacim, getSyms }) {
  // Paylaşılan coin bildirimleri ayrı bir Telegram kanalına/grubuna gider (bot oraya yönetici olarak eklenince kendiliğinden bağlanır).
  const kuyruk = []; let gonderiyor = false;
  async function pompa() {
    if (gonderiyor) return; gonderiyor = true;
    while (kuyruk.length) { const it = kuyruk.shift(), [cid, m] = Array.isArray(it) ? it : [state.grupChat, it];
      try { const r = await fetchImpl(`https://api.telegram.org/bot${tok}/sendMessage`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: cid, text: m, disable_web_page_preview: true }) });
        if (r.status === 429) { kuyruk.unshift(it); await new Promise(z => setTimeout(z, 5000)); continue; }
        if (!r.ok) { console.log("bildirim kanalı hatası", r.status); if (r.status === 403 || r.status === 400) { if (String(cid) === String(state.grupChat)) state.grupChat = null; if (String(cid) === String(state.kesinChat)) state.kesinChat = null; tgAna(m); } } } catch (e) { tgAna(m); }
      await new Promise(z => setTimeout(z, 1100)); }
    gonderiyor = false;
  }
  const tg = text => { if (tok && state.grupChat) { kuyruk.push([state.grupChat, text]); pompa(); } else tgAna(text); };
  const kesin = text => { if (tok && state.kesinChat) { kuyruk.push([state.kesinChat, text]); pompa(); } else tgAna(text); };
  const C = Object.assign({ acik: true, sure_saat: 48, kanallar: [], esik_15: 3, esik_60: 2.5, esik_240: 1.8, esik_gunluk: 1.5,
    min_usd_15: 50000, min_usd_60: 100000, min_usd_240: 300000, min_usd_gunluk: 1000000, bekleme_saat: 6, onay_mesaji: true }, cfg || {});
  state.grup = state.grup || {};           // sym -> { t, src, not, p0, n }
  state.grupSent = state.grupSent || {};
  state.tgOffset = state.tgOffset || 0;
  state.kanalSon = state.kanalSon || {};
  let nextPoll = 0, nextKanal = 0, ack = [], ilk = [];   // ilk: yeni eklenen coinler için hemen "şu anki durum" mesajı

  function coinler(text) {
    if (!text) return [];
    const known = new Set(getSyms()), out = new Set();
    const add = (b, acik) => { b = b.toUpperCase().replace(/[^A-Z0-9]/g, ""); if (!b || b.length < 2 || b.length > 12 || (!acik && DUR.has(b)) || ["USDT", "USDC", "FDUSD", "BUSD"].includes(b)) return; const s = b.endsWith("USDT") ? b : b + "USDT"; if (known.has(s)) out.add(s); };
    for (const m of text.matchAll(/[$#]([A-Za-z0-9]{2,12})\b/g)) add(m[1], true);                 // $XYZ, #XYZ (açıkça coin diye yazılmış)
    for (const m of text.matchAll(/\b([A-Z0-9]{2,12})\s*\/?\s*USDT\b/g)) add(m[1]);                 // XYZUSDT, XYZ/USDT
    for (const m of text.matchAll(/(?:^|[\s,;:(\[])([A-Z][A-Z0-9]{1,11})(?=$|[\s,.;:!?)\]])/gm)) add(m[1]);   // tek başına BÜYÜK harfli kelime
    return [...out];
  }
  function ekle(syms, src, text, fromOkan) {
    const now = Date.now(), yeni = [];
    for (const s of syms) {
      const g = state.grup[s];
      if (g && now - g.t < C.sure_saat * 36e5) { g.n = (g.n || 1) + 1; if (!g.src.includes(src)) g.src = (g.src + ", " + src).slice(0, 120); continue; }
      state.grup[s] = { t: now, src, not: (text || "").replace(/\s+/g, " ").slice(0, 140), p0: null, n: 1 }; yeni.push(s);
    }
    if (yeni.length && C.onay_mesaji && fromOkan) { ack.push({ yeni, src }); ilk.push(...yeni.map(s => ({ s, t: now }))); }   // kanallardan gelenler için onay mesajı yok, sadece hacim bildirimi
    return yeni;
  }
  async function send(text, chatId) {
    if (!tok) return; try { await fetchImpl(`https://api.telegram.org/bot${tok}/sendMessage`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: chatId, text, disable_web_page_preview: true }) }); } catch (e) {}
  }
  function komut(text) {
    const t = text.trim();
    if (/^\/?(liste|list)$/i.test(t)) {
      const now = Date.now(), L = Object.entries(state.grup).filter(([, g]) => now - g.t < C.sure_saat * 36e5).sort((a, b) => b[1].t - a[1].t);
      tg(L.length ? `📋 Takipteki paylaşılan coinler (${L.length}):\n` + L.map(([s, g]) => `• ${s.replace(/USDT$/, "")} · ${Math.round((now - g.t) / 36e5)} sa önce · ${g.src}`).join("\n") : "📋 Şu an takipte paylaşılan coin yok. Bir grup mesajını bana ilet ya da coin adını yaz ($XYZ gibi).");
      return true;
    }
    const m = t.match(/^\/?sil\s+\$?([A-Za-z0-9]{2,12})/i);
    if (m) { const s = m[1].toUpperCase().replace(/USDT$/, "") + "USDT"; const v = !!state.grup[s]; delete state.grup[s]; tg(v ? `🗑 ${s.replace(/USDT$/, "")} takipten çıkarıldı.` : `${s.replace(/USDT$/, "")} zaten takipte değildi.`); return true; }
    if (/^\/?(yardim|yardım|help|start)$/i.test(t)) {
      tg("Bana bir grup ya da kanal mesajını ilet (forward) veya coin adı yaz ($XYZ, XYZUSDT gibi). O coin 48 saat izlenir; hacim girişi (toplama) ya da yeni başlayan hareket olursa sana özel mesaj atarım.\nKomutlar: liste · sil XYZ");
      return true;
    }
    return false;
  }

  async function poll() {
    if (!tok) return;
    let j; try { const r = await fetchImpl(`https://api.telegram.org/bot${tok}/getUpdates?offset=${state.tgOffset}&timeout=0&allowed_updates=${encodeURIComponent('["message","channel_post","edited_message","my_chat_member"]')}`); j = await r.json(); } catch (e) { return; }
    if (!j || !j.ok || !Array.isArray(j.result)) { if (j && j.error_code === 409) console.log("Telegram: bot başka bir yerde de dinleniyor (getUpdates çakışması)"); return; }
    const hedef = String(C.bildirim_adi || "").trim().toLowerCase(), hedefA = String(C.kesin_adi || "").trim().toLowerCase();
    for (const u of j.result) {
      state.tgOffset = u.update_id + 1;
      // bildirim kanalı: adı config'teki bildirim_adi ile aynı olan kanal/gruba bot eklenince ya da orada mesaj yazılınca bağlan
      const cm = u.my_chat_member, cp = u.channel_post || u.message, c0 = (cm && cm.chat) || (cp && cp.chat);
      if (c0 && hedefA && String(c0.title || "").trim().toLowerCase() === hedefA) {
        if (String(c0.id) !== String(state.kesinChat || "")) {
          const st = cm && cm.new_chat_member && cm.new_chat_member.status;
          if (!cm || st === "administrator" || st === "member") {
            state.kesinChat = c0.id;
            kuyruk.push([c0.id, "✅ A Sinyalleri kanalı bağlandı. Buraya yalnızca 🎯 KESİN BAK mesajları gelecek: SKR TAM ONAY AL ya da TENKAN GÜÇLÜ AL (1 saat ve üstü) + aynı anda hacim girişi, BTC düşüş rejiminde değilken. Bu kanalın bildirim sesini açık tut."]); pompa();
            tgAna(`✅ "${c0.title}" kanalı bağlandı. KESİN BAK mesajları artık oraya gidecek.`);
          }
        }
        continue;   // bu kanala yazılanlar coin takibine girmez
      }
      if (c0 && hedef && String(c0.title || "").trim().toLowerCase() === hedef && String(c0.id) !== String(state.grupChat || "")) {
        const st = cm && cm.new_chat_member && cm.new_chat_member.status;
        if (!cm || st === "administrator" || st === "member") {
          state.grupChat = c0.id;
          kuyruk.push(`✅ Bildirim kanalı bağlandı. Takip ettiğin kanallarda paylaşılan coinlerin hacim bildirimleri artık buraya gelecek.\nŞu an takipte ${Object.keys(state.grup).length} coin var.`); pompa();
          tgAna(`✅ "${c0.title}" bildirim kanalı bağlandı. Paylaşılan coin bildirimleri artık oraya gidecek; diğer alarmlar burada kalacak.`);
          continue;
        }
      }
      const m = u.message || u.channel_post || u.edited_message; if (!m) continue;
      const text = m.text || m.caption || "", ch = m.chat || {}, radar = state.grupChat && String(ch.id) === String(state.grupChat);
      const fromOkan = String(ch.id) === String(chat) || radar;      // Coin Radar kanalına yazdıkların da senin mesajın sayılır
      if (fromOkan && !m.forward_origin && !m.forward_from_chat && !m.forward_from && komut(text)) continue;
      const o = m.forward_origin || {};
      // Coin Radar'a yazarken kaynağı belirtebilirsin: "globe $XYZ" ya da "XYZ cove" gibi
      const kisa = Object.entries(C.kaynak_kisaltma || {}).find(([k]) => new RegExp("(^|\\s)" + k + "(\\s|$|:)", "i").test(text));
      const src = kisa ? kisa[1] : radar && !m.forward_origin ? "Coin Radar'a senin yazdığın" : fromOkan
        ? (o.chat && o.chat.title) || (m.forward_from_chat && m.forward_from_chat.title) || (o.sender_user && o.sender_user.first_name) || o.sender_user_name || (m.forward_from && m.forward_from.first_name) || "senin mesajın"
        : ch.title || ch.username || "grup";
      const cs = coinler(text);
      if (cs.length) ekle(cs, src, text, fromOkan);
      else if (fromOkan && text) tg("Bu mesajda Binance'te işlem gören bir coin bulamadım. Coin adını $XYZ ya da XYZUSDT şeklinde yazarsan takibe alırım.");
    }
  }

  async function kanallar() {
    for (const k of C.kanallar || []) {
      const name = String(k).replace(/^@|^https?:\/\/t\.me\/(s\/)?/g, "").replace(/\/.*$/, "");
      try {
        const html = await (await fetchImpl(`https://t.me/s/${name}`, { headers: { "user-agent": "Mozilla/5.0" } })).text();
        const son = state.kanalSon[name] || 0; let mx = son;
        for (const blk of html.split('class="tgme_widget_message_wrap').slice(1)) {
          const idm = blk.match(/data-post="[^"\/]+\/(\d+)"/); if (!idm) continue;
          const id = +idm[1]; if (id <= son) continue; mx = Math.max(mx, id);
          const tm = blk.match(/<time[^>]*datetime="([^"]+)"/), t = tm ? Date.parse(tm[1]) : Date.now();
          if (!son && Date.now() - t > (C.ilk_okuma_saat || 24) * 36e5) continue;   // ilk okumada yalnız son 24 saat
          const tx = blk.match(/<div class="tgme_widget_message_text[^>]*>([\s\S]*?)<\/div>/); if (!tx) continue;
          const text = tx[1].replace(/<br\s*\/?>/g, "\n").replace(/<[^>]+>/g, " ").replace(/&#036;|&dollar;/g, "$").replace(/&#35;/g, "#").replace(/&amp;/g, "&").replace(/&[a-z#0-9]+;/g, " ");
          const cs = coinler(text); if (cs.length) { const yeni = ekle(cs, "@" + name, text, false); if (yeni.length) for (const s of yeni) state.grup[s].t = Math.min(state.grup[s].t, t); }
        }
        state.kanalSon[name] = mx || son;
      } catch (e) { console.log("kanal okunamadı", name, e.message); }
    }
  }

  function kontrol() {
    const now = Date.now();
    const ESIK = { 15: [C.esik_15, C.min_usd_15], 60: [C.esik_60, C.min_usd_60], 240: [C.esik_240, C.min_usd_240], 1440: [C.esik_gunluk, C.min_usd_gunluk] };
    for (const [s, g] of Object.entries(state.grup)) {
      if (now - g.t > C.sure_saat * 36e5) { delete state.grup[s]; continue; }
      const d = hacim && hacim.durum(s); if (!d) continue;
      if (g.p0 == null) { const x = d.R[15] || d.R[60]; if (x) g.p0 = x.x.cl || null; }
      const uyan = [15, 60, 240, 1440].filter(w => { const q = d.R[w]; if (!q || !q.y) return false; const [e, u] = ESIK[w];
        return q.x.r >= e && q.x.v >= u && (q.y.g === "acc" || (q.y.g === "up" && q.y.l === "hareket başladı" && q.x.p > 0 && q.x.p <= ({ 15: 3, 60: 6, 240: 12, 1440: 20 })[w])); });
      if (!uyan.length) continue;
      const w = uyan.reduce((a, b) => (d.R[b].x.r > d.R[a].x.r ? b : a)), q = d.R[w];
      const prev = state.grupSent[s];
      if (prev && now - prev.t < C.bekleme_saat * 36e5 && q.x.r < prev.r * 2 && q.y.l === prev.l) continue;
      state.grupSent[s] = { t: now, r: q.x.r, l: q.y.l };
      const base = s.replace(/USDT$/, ""), saat = (now - g.t) / 36e5;
      const once = saat < 1 ? `${Math.max(1, Math.round(saat * 60))} dk önce` : `${Math.round(saat)} saat önce`;
      const degis = g.p0 && q.x.cl ? ` · paylaşımdan beri fiyat ${pct((q.x.cl / g.p0 - 1) * 100)}` : "";
      const strip = [15, 60, 240, 1440].map(k => d.R[k] ? `${L[k]} ${d.R[k].x.r.toFixed(1).replace(".", ",")}x${d.R[k].y ? " " + d.R[k].y.l : ""}` : `${L[k]} –`).join(" | ");
      const sk = (state.skr && state.skr[s] || []).map(x => `${x.tur === "SKR" ? "SKR TAM ONAY AL" : "TENKAN GÜÇLÜ AL"} (${({ "15": "15 dk", "60": "1 saat", "240": "4 saat", "480": "8 saat", "720": "12 saat", D: "günlük", W: "haftalık" })[x.tf]})`);
      const yeni = q.y.g === "up";
      const text = `📣 PAYLAŞILAN COİNDE ${yeni ? "HAREKET BAŞLADI" : "HACİM GİRİŞİ"} · ${base}/USDT\nKaynak: ${g.src} · ${once}${g.n > 1 ? ` · ${g.n} kez paylaşıldı` : ""}${degis}\n${L[w]}: normalin ${q.x.r.toFixed(1).replace(".", ",")} katı (${fmtUsd(q.x.v)}) · ${q.y.l}${q.x.b != null ? " · alım %" + Math.round(q.x.b * 100) : ""} · fiyat ${pct(q.x.p)}\n${strip}${d.gc ? "\nGeçiş: " + d.gc : ""}${sk.length ? "\n✅ Teknik sinyal de var: " + sk.join(", ") : ""}\nPaylaşım: "${g.not}"\n${tv(s)}`;
      tg(text);
      state.grupAl = [{ t: now, s, src: g.src, w, r: +q.x.r.toFixed(2), l: q.y.l }, ...(state.grupAl || [])].slice(0, 100);
    }
  }

  async function tick() {
    const now = Date.now();
    if (now >= nextPoll) { nextPoll = now + 5000; await poll(); }
    if (now >= nextKanal && (C.kanallar || []).length) { nextKanal = now + 2 * 6e4; await kanallar(); }
    if (ack.length) {
      const all = ack; ack = [];
      tg(all.map(a => `📥 Takibe alındı: ${a.yeni.map(s => s.replace(/USDT$/, "")).join(", ")} (kaynak: ${a.src}). Hacmine her dakika bakacağım (${C.sure_saat} saat boyunca); toplama ya da yeni başlayan hareket olursa hemen haber veririm. Şu anki durumu birazdan yazıyorum.`).join("\n"));
    }
    // yeni eklenen coinin şu anki hacim durumu (eşik beklemeden, bir kez)
    for (const x of ilk.slice()) {
      const d = hacim && hacim.durum(x.s);
      if (!d && now - x.t < 4 * 6e4) continue;
      ilk.splice(ilk.indexOf(x), 1);
      const b = x.s.replace(/USDT$/, "");
      if (!d) { tg(`📊 ${b}: hacim verisi henüz hazır değil (Binance spotta işlem görmüyor olabilir). Takip sürüyor.`); continue; }
      const strip = [15, 60, 240, 1440].map(k => d.R[k] ? `${L[k]} ${d.R[k].x.r.toFixed(1).replace(".", ",")}x${d.R[k].y ? " " + d.R[k].y.l : " sakin"}` : `${L[k]} –`).join("\n");
      const q = d.R[15] || d.R[60];
      tg(`📊 ${b} şu an:\n${strip}${q && q.x.b != null ? `\nSon 15 dk alım payı %${Math.round(q.x.b * 100)}` : ""}${d.gc ? "\nGeçiş: " + d.gc : ""}\nHacim girişi başlarsa ayrıca haber vereceğim.`);
    }
    kontrol();
    for (const k in state.grupSent) if (now - state.grupSent[k].t > 7 * 864e5) delete state.grupSent[k];
  }
  const aktif = () => Object.keys(state.grup).filter(s => Date.now() - state.grup[s].t < C.sure_saat * 36e5);
  return { tick, aktif, izle: tg, kesin };
}
