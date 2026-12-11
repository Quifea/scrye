// Faz 4 Pano önizlemeleri (2. tur, sadeleştirilmiş): ortak grafik ve kart kodu.
// Veri: mock-data.js (örnek veri klasöründen motorla üretildi) + aşağıdaki ORNEK
// (aynı örnek klasörün Aralık işlemleri ve kuralları, elle toplandı).
(function () {
  const M = window.MOCK;
  const nf2 = new Intl.NumberFormat("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const nf0 = new Intl.NumberFormat("tr-TR", { maximumFractionDigits: 0 });
  const tl = (k) => (k < 0 ? "−" : "") + nf2.format(Math.abs(k) / 100) + " ₺";
  const tl0 = (k) => (k < 0 ? "−" : "") + nf0.format(Math.abs(k) / 100) + " ₺";
  const AY = ["Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran", "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık"];
  // "-de/-da/-te/-ta" eki, ay adına göre
  const AY_DE = ["Ocak'ta", "Şubat'ta", "Mart'ta", "Nisan'da", "Mayıs'ta", "Haziran'da", "Temmuz'da", "Ağustos'ta", "Eylül'de", "Ekim'de", "Kasım'da", "Aralık'ta"];
  const GUN = ["pazar", "pazartesi", "salı", "çarşamba", "perşembe", "cuma", "cumartesi"];
  const P = (s) => s.split("-").map(Number);
  const longDate = (s) => { const [, m, d] = P(s); return `${d} ${AY[m - 1]}`; };
  const dateDe = (s) => { const [, m, d] = P(s); return `${d} ${AY_DE[m - 1]}`; };
  const dow = (s) => { const [y, m, d] = P(s); return GUN[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]; }; // yalnız önizleme

  const ORNEK = {
    buAy: { gelirPlan: 3000000, gelir: 3000000, giderPlan: 2955000, gider: 1500000, butce: 600000, degisken: 84235, kapanis: -139235 },
    gelecek: { ay: "Ocak", gelir: 3000000, kesinGider: 3060000, tahmini: 600000, kapanis: -799235 },
    kategoriler: [
      { ad: "Ev", tutar: 1500000 },
      { ad: "Kart", tutar: 800000 },
      { ad: "Sağlık", tutar: 405000 },
      { ad: "Elektronik", tutar: 250000 },
      { ad: "Market", tutar: 84235 },
    ],
  };

  function niceStep(span) {
    const raw = span / 3, mag = Math.pow(10, Math.floor(Math.log10(raw)));
    for (const s of [1, 2, 2.5, 5, 10]) if (raw <= s * mag) return s * mag;
    return 10 * mag;
  }

  // Bakiye grafiği. Tek çizgi, günlük kapanışlar düz çizgiyle bağlanır. 90 noktanın hepsi
  // her zaman çizilir; aralık değişince yalnız x ölçeği değişir, çizgi yumuşakça kayar.
  function balanceChart(host, opts) {
    const H = opts.height, padL = opts.axis ? 74 : 6, padR = 12, t = 26, b = 28;
    const days = M.days, N = days.length;
    const id = opts.id;
    host.classList.add("bchart");
    host.innerHTML = `<svg role="img"><defs>
        <clipPath id="${id}-plot"><rect class="cp"/></clipPath>
        <clipPath id="${id}-ab"><rect class="anim ca"/></clipPath>
        <clipPath id="${id}-be"><rect class="anim cb"/></clipPath>
        <linearGradient id="${id}-g" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#ebe1d0" stop-opacity=".13"/><stop offset="1" stop-color="#ebe1d0" stop-opacity="0"/></linearGradient>
      </defs>
      <g class="bands"></g>
      <g class="grid"></g>
      <g clip-path="url(#${id}-plot)">
        <path class="anim aa" fill="url(#${id}-g)" clip-path="url(#${id}-ab)"/>
        <path class="anim ab" fill="rgba(176,52,63,.26)" clip-path="url(#${id}-be)"/>
        <path class="anim la" fill="none" stroke="#ebe1d0" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" clip-path="url(#${id}-ab)"/>
        <path class="anim lb" fill="none" stroke="#e3727b" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round" clip-path="url(#${id}-be)"/>
      </g>
      <line class="anim zero" stroke="#a39480" stroke-opacity=".6" stroke-dasharray="3 4"/>
      <g class="marks"></g>
      <g class="hover" visibility="hidden"><line class="hx" stroke="#a39480" stroke-opacity=".5"/><circle class="hd" r="5" stroke="#1b1713" stroke-width="2"/></g>
      <rect class="hit" fill="transparent"/>
    </svg><div class="tip" hidden></div>`;
    const svg = host.querySelector("svg"), tip = host.querySelector(".tip");
    const q = (s) => svg.querySelector(s);
    let range = opts.range || 90, geo, focusMonth = opts.focusMonth || null;

    function draw(anim) {
      const W = host.clientWidth;
      svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
      svg.style.height = H + "px";
      svg.setAttribute("aria-label", `Önümüzdeki ${range} günün bakiye çizgisi`);
      const vis = days.slice(0, range).map((d) => d.closing);
      let hi = Math.max(...vis, 0), lo = Math.min(...vis, 0);
      const step = niceStep(hi - lo);
      hi = Math.ceil(hi / step) * step; lo = Math.floor(lo / step) * step;
      if (lo === 0) lo = -step * 0.25;
      const x = (i) => padL + (i / (range - 1)) * (W - padL - padR);
      const y = (v) => t + ((hi - v) / (hi - lo)) * (H - t - b);
      const y0 = y(0);
      geo = { x, y, W, padL, padR };

      let d = `M${x(0)},${y(days[0].closing)}`;
      for (let i = 1; i < N; i++) d += ` L${x(i)},${y(days[i].closing)}`;
      const area = `${d} L${x(N - 1)},${y0} L${x(0)},${y0} Z`;
      const set = (sel, path) => (q(sel).style.d = `path("${path}")`);
      set(".la", d); set(".lb", d); set(".aa", area); set(".ab", area);
      const cp = q(".cp"); cp.setAttribute("x", padL); cp.setAttribute("y", 0); cp.setAttribute("width", W - padL - padR + 2); cp.setAttribute("height", H);
      const ca = q(".ca"); ca.setAttribute("width", W); ca.style.y = "0px"; ca.style.height = y0 + "px";
      const cb = q(".cb"); cb.setAttribute("width", W); cb.style.y = y0 + "px"; cb.style.height = H - y0 + "px";
      const z = q(".zero"); z.setAttribute("x1", padL); z.setAttribute("x2", W - padR); z.setAttribute("y1", y0); z.setAttribute("y2", y0);

      // Ay şeritleri: odaktaki ay (Almanak'ta açık olan) hafif vurgulanır
      let bands = "";
      if (focusMonth) {
        const idx = days.map((dd, i) => [dd.date.slice(0, 7), i]).filter(([m, i]) => m === focusMonth && i < range).map(([, i]) => i);
        if (idx.length) {
          const x1 = x(idx[0]), x2 = x(Math.min(idx.at(-1) + 1, range - 1));
          bands = `<rect x="${x1}" y="${t - 18}" width="${Math.max(2, x2 - x1)}" height="${H - t - b + 18}" fill="rgba(201,162,74,.08)" rx="4"/>`;
        }
      }
      q(".bands").innerHTML = bands;

      // Izgara: en çok 3 çizgi, etiketler TL ile
      let g = "";
      if (opts.axis) {
        for (let v = lo; v <= hi; v += step) {
          if (v === 0 || v < lo) continue;
          g += `<line x1="${padL}" x2="${W - padR}" y1="${y(v)}" y2="${y(v)}" stroke="#3d342a" stroke-opacity=".6"/><text class="tick-t" x="${padL - 10}" y="${y(v) + 4}" text-anchor="end">${tl0(v)}</text>`;
        }
        g += `<text class="tick-t" x="${padL - 10}" y="${y0 + 4}" text-anchor="end">0 ₺</text>`;
      }
      days.slice(0, range).forEach((dd, i) => {
        const [, m, day] = P(dd.date);
        if (i === 0) g += `<text class="tick-t now" x="${x(0)}" y="${H - 6}">Bugün</text>`;
        else if (day === 1) g += `<line x1="${x(i)}" x2="${x(i)}" y1="${t - 10}" y2="${H - b}" stroke="#3d342a"/><text class="tick-t" x="${x(i) + 6}" y="${H - 6}">1 ${AY[m - 1]}</text>`;
      });
      q(".grid").innerHTML = `<g class="${anim ? "fade" : ""}">${g}</g>`;

      // Tek işaret: ilk eksi gün (mühür + kısa etiket)
      let mk = `<circle cx="${x(0)}" cy="${y(days[0].closing)}" r="4" fill="#c9a24a" stroke="#1b1713" stroke-width="2"/>`;
      const fi = days.findIndex((dd) => dd.closing < 0);
      if (fi >= 0 && fi < range) {
        const right = x(fi) > W * 0.75;
        mk += `<circle cx="${x(fi)}" cy="${y0}" r="6.5" fill="#b0343f" stroke="#1b1713" stroke-width="2"/>
          <text class="halo mlabel" x="${x(fi) + (right ? -12 : 12)}" y="${y0 - 12}" text-anchor="${right ? "end" : "start"}">${longDate(days[fi].date)}: eksiye düşer</text>`;
      }
      q(".marks").innerHTML = `<g class="${anim ? "fade" : ""}" style="animation-delay:.3s">${mk}</g>`;

      const hit = q(".hit"); hit.setAttribute("x", padL); hit.setAttribute("y", 0); hit.setAttribute("width", W - padL - padR); hit.setAttribute("height", H);
    }

    const idxAt = (ev) => {
      const r = svg.getBoundingClientRect();
      const i = Math.round(((ev.clientX - r.left - geo.padL) / (geo.W - geo.padL - geo.padR)) * (range - 1));
      return Math.max(0, Math.min(range - 1, i));
    };
    function hover(ev) {
      const i = idxAt(ev), dd = days[i], px = geo.x(i), py = geo.y(dd.closing);
      q(".hover").setAttribute("visibility", "visible");
      const hx = q(".hx"); hx.setAttribute("x1", px); hx.setAttribute("x2", px); hx.setAttribute("y1", 12); hx.setAttribute("y2", H - 28);
      const hd = q(".hd"); hd.setAttribute("cx", px); hd.setAttribute("cy", py); hd.setAttribute("fill", dd.closing < 0 ? "#e3727b" : "#ebe1d0");
      const evs = dd.events.reduce((acc, [n, a]) => { const k = acc.find((e) => e[0] === n); k ? (k[1] += a, k[2]++) : acc.push([n, a, 1]); return acc; }, []);
      tip.innerHTML = `<span class="d">${longDate(dd.date)}, ${dow(dd.date)}</span><b class="${dd.closing < 0 ? "neg" : ""}">${tl(dd.closing)}</b>` +
        evs.map(([n, a, c]) => `<div class="e"><span>${n}${c > 1 ? " ×" + c : ""}</span><span>${a > 0 ? "+" : "−"}${nf2.format(Math.abs(a) / 100)}</span></div>`).join("");
      tip.hidden = false;
      const tw = tip.offsetWidth;
      tip.style.left = (px + 14 + tw > geo.W ? px - 14 - tw : px + 14) + "px";
      tip.style.top = Math.max(0, Math.min(py - 20, H - tip.offsetHeight)) + "px";
    }
    const hit = q(".hit");
    hit.addEventListener("mousemove", hover);
    hit.addEventListener("mouseleave", () => { q(".hover").setAttribute("visibility", "hidden"); tip.hidden = true; });
    if (opts.onClick) hit.addEventListener("click", (ev) => opts.onClick(days[idxAt(ev)].date));
    draw(true);
    addEventListener("resize", () => draw(false));
    return {
      setRange(n) { range = n; draw(true); },
      setFocus(m) { focusMonth = m; draw(false); },
      get range() { return range; },
    };
  }

  // Uyarı: tek kısa cümle + soluk ikinci satır.
  function warning(range) {
    const vis = M.days.slice(0, range);
    let li = 0; vis.forEach((d, i) => { if (d.closing < vis[li].closing) li = i; });
    if (vis[li].closing >= 0) return `Önümüzdeki ${range} günde eksiye düşmüyorsun.`;
    const fi = vis.findIndex((d) => d.closing < 0);
    const back = vis.findIndex((d, i) => i > fi && d.closing >= 0);
    let times = 0, neg = false;
    vis.forEach((d) => { if (!neg && d.closing < 0) { times++; neg = true; } else if (neg && d.closing >= 0) neg = false; });
    const main = `<em>${dateDe(vis[fi].date)} eksiye düşüyorsun</em>` + (back > 0 ? `, ${dateDe(vis[back].date)} düzeliyor.` : `, ${range} gün içinde düzelmiyor.`);
    const sub = times > 1 ? `${range} günde ${times} kez eksiye düşüyorsun. En kötü gün ${longDate(vis[li].date)}: ${tl0(vis[li].closing)}.` : `En kötü gün ${longDate(vis[li].date)}: ${tl0(vis[li].closing)}.`;
    return `${main}<small>${sub}</small>`;
  }

  function rangeSeg(el, chart, onChange) {
    el.innerHTML = [30, 60, 90].map((n) => `<button aria-pressed="${n === chart.range}">${n} gün</button>`).join("");
    el.querySelectorAll("button").forEach((b, i) => b.addEventListener("click", () => {
      const n = [30, 60, 90][i];
      el.querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", x === b));
      chart.setRange(n); onChange && onChange(n);
    }));
  }

  const pct = (v, max) => Math.min(100, Math.max(1, (v / max) * 100)).toFixed(1) + "%";
  const line = (ad, deger, aciklama, cls = "") => `<div class="kv"><span>${ad}</span><b class="${cls}">${deger}</b>${aciklama ? `<small>${aciklama}</small>` : ""}</div>`;
  const meter = (v, max) => `<div class="meter"><i style="width:${pct(v, max)}"></i></div>`;

  // Bu ay: düz sayı listesi; yalnız "ne kadarı ödendi" ve "bütçeden ne kadar harcandı" için ince çubuk.
  function buAyCard(el) {
    const b = ORNEK.buAy;
    el.innerHTML = `<h3>Aralık</h3>
      ${line("Gelir", tl0(b.gelir), "hepsi geldi")}
      ${line("Giderler", tl0(b.giderPlan), `${tl0(b.gider)} ödendi, ${tl0(b.giderPlan - b.gider)} kaldı`)}${meter(b.gider, b.giderPlan)}
      ${line("Harcama", `${tl0(b.degisken)} <span class="of">/ ${tl0(b.butce)}</span>`, "değişken bütçenin harcanan kısmı")}${meter(b.degisken, b.butce)}
      <div class="total">${line("Ay sonu", tl0(b.kapanis), "", b.kapanis < 0 ? "neg" : "")}</div>`;
  }

  // Gelecek ay: kesin ve tahmini ayrı satır, sözle.
  function gelecekCard(el) {
    const g = ORNEK.gelecek;
    el.innerHTML = `<h3>${g.ay} tahmini</h3>
      ${line("Gelir", tl0(g.gelir), "maaş")}
      ${line("Kesin giderler", tl0(g.kesinGider), "kalemlerden, kira zamlı")}
      ${line("Tahmini harcama", "~" + tl0(g.tahmini), "değişken bütçeden")}
      <div class="total">${line("Ocak sonu", tl0(g.kapanis), "", g.kapanis < 0 ? "neg" : "")}</div>`;
  }

  // Kategoriler: tek renk çubuk, büyükten küçüğe.
  function kategoriCard(el) {
    const ks = [...ORNEK.kategoriler].sort((a, b) => b.tutar - a.tutar);
    const top = ks.reduce((s, k) => s + k.tutar, 0);
    el.innerHTML = `<h3>Nereye gidiyor</h3><p class="sub">Aralık giderleri, toplam ${tl0(top)}</p>` +
      ks.map((k) => `<div class="cat"><span>${k.ad}</span><div class="meter"><i style="width:${pct(k.tutar, ks[0].tutar)}"></i></div><b>${tl0(k.tutar)}</b></div>`).join("");
  }

  // Ödendi kutucuğu: işaret → üstü çizilir, söner, satır kapanır.
  function ledgerTicks(root) {
    root.querySelectorAll(".tick").forEach((t) => t.addEventListener("click", () => {
      const li = t.closest("li"); li.classList.add("done");
      setTimeout(() => li.classList.add("gone"), 900);
    }));
  }

  window.PANO = { M, AY, tl, tl0, longDate, dateDe, dow, balanceChart, warning, rangeSeg, buAyCard, gelecekCard, kategoriCard, ledgerTicks };
})();
