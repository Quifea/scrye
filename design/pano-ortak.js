// Faz 4 Pano önizlemeleri: ortak grafik ve kart kodu. Veri: mock-data.js (örnek veri klasöründen motorla üretildi)
// + aşağıdaki ORNEK (aynı örnek klasörün Aralık işlemleri ve kuralları, elle toplandı).
(function () {
  const M = window.MOCK;
  const nf2 = new Intl.NumberFormat("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const nf0 = new Intl.NumberFormat("tr-TR", { maximumFractionDigits: 0 });
  const tl = (k) => (k < 0 ? "−" : "") + nf2.format(Math.abs(k) / 100) + " ₺";
  const tl0 = (k) => (k < 0 ? "−" : "") + nf0.format(Math.abs(k) / 100) + " ₺";
  const AY = ["Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran", "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık"];
  const GUN = ["pazar", "pazartesi", "salı", "çarşamba", "perşembe", "cuma", "cumartesi"];
  const P = (s) => s.split("-").map(Number);
  const longDate = (s) => { const [, m, d] = P(s); return `${d} ${AY[m - 1]}`; };
  const dow = (s) => { const [y, m, d] = P(s); return GUN[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]; }; // yalnız önizleme

  // Örnek klasörün Aralık durumu (kuruş).
  const ORNEK = {
    buAy: { gelirPlan: 3000000, gelir: 3000000, giderPlan: 2955000, gider: 1500000, butce: 600000, degisken: 84235 },
    gelecek: { ay: "Ocak", gelir: 3000000, kesinGider: 3060000, tahmini: 600000, kapanis: -799235 },
    kategoriler: [
      { ad: "Ev", gercek: 1500000, plan: 0 },
      { ad: "Kart", gercek: 0, plan: 800000 },
      { ad: "Sağlık", gercek: 0, plan: 405000 },
      { ad: "Elektronik", gercek: 0, plan: 250000 },
      { ad: "Market", gercek: 84235, plan: 0 },
    ],
  };

  function niceStep(span) {
    const raw = span / 3, mag = Math.pow(10, Math.floor(Math.log10(raw)));
    for (const s of [1, 2, 2.5, 5, 10]) if (raw <= s * mag) return s * mag;
    return 10 * mag;
  }
  const shortK = (v) => (v === 0 ? "0" : (v < 0 ? "−" : "") + nf0.format(Math.abs(v) / 100000) + " bin");

  // Bakiye grafiği: 90 noktanın hepsi her zaman çizilir; aralık değişince x ölçeği değişir,
  // böylece yol komutları aynı kalır ve çizgi yumuşakça kayar (CSS `d` geçişi).
  function balanceChart(host, opts) {
    const H = opts.height, padL = opts.axis ? 46 : 4, padR = 10, t = 12, b = 24;
    const days = M.days, N = days.length;
    host.classList.add("bchart");
    host.innerHTML = `<svg role="img"><defs>
        <clipPath id="${opts.id}-plot"><rect class="cp" /></clipPath>
        <clipPath id="${opts.id}-ab"><rect class="anim ca" /></clipPath>
        <clipPath id="${opts.id}-be"><rect class="anim cb" /></clipPath>
      </defs>
      <g class="grid"></g>
      <g clip-path="url(#${opts.id}-plot)">
        <path class="anim aa" fill="rgba(235,225,208,.07)" clip-path="url(#${opts.id}-ab)"/>
        <path class="anim ab" fill="rgba(176,52,63,.30)" clip-path="url(#${opts.id}-be)"/>
        <path class="anim la" fill="none" stroke="#ebe1d0" stroke-width="2" stroke-linejoin="round" clip-path="url(#${opts.id}-ab)"/>
        <path class="anim lb" fill="none" stroke="#e3727b" stroke-width="2" stroke-linejoin="round" clip-path="url(#${opts.id}-be)"/>
      </g>
      <line class="anim zero" stroke="#a39480" stroke-opacity=".55" stroke-dasharray="2 4"/>
      <g class="marks"></g>
      <g class="hover" visibility="hidden"><line class="hx" stroke="#a39480" stroke-opacity=".6"/><circle class="hd" r="5" stroke="#1b1713" stroke-width="2"/></g>
      <rect class="hit" fill="transparent"/>
    </svg><div class="tip" hidden></div>`;
    const svg = host.querySelector("svg"), tip = host.querySelector(".tip");
    const q = (s) => svg.querySelector(s);
    let range = opts.range || 90, geo;

    function draw(anim) {
      const W = host.clientWidth;
      svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
      svg.style.height = H + "px";
      svg.setAttribute("aria-label", `Önümüzdeki ${range} günün bakiye çizgisi`);
      const vis = days.slice(0, range).map((d) => d.closing);
      let hi = Math.max(...vis, 0), lo = Math.min(...vis, 0);
      const pad = (hi - lo) * 0.08 || 1; hi += pad; lo -= pad;
      const x = (i) => padL + (i / (range - 1)) * (W - padL - padR);
      const y = (v) => t + ((hi - v) / (hi - lo)) * (H - t - b);
      const y0 = y(0);
      geo = { x, y, W, padL, padR };

      let d = `M${x(0)},${y(days[0].closing)}`;
      for (let i = 1; i < N; i++) d += ` H${x(i)} V${y(days[i].closing)}`;
      const area = `${d} V${y0} H${x(0)} Z`;
      const set = (sel, path) => (q(sel).style.d = `path("${path}")`);
      set(".la", d); set(".lb", d); set(".aa", area); set(".ab", area);
      const cp = q(".cp"); cp.setAttribute("x", padL); cp.setAttribute("y", 0); cp.setAttribute("width", W - padL - padR + 1); cp.setAttribute("height", H);
      const ca = q(".ca"); ca.setAttribute("width", W); ca.style.y = "0px"; ca.style.height = y0 + "px";
      const cb = q(".cb"); cb.setAttribute("width", W); cb.style.y = y0 + "px"; cb.style.height = H - y0 + "px";
      const z = q(".zero"); z.setAttribute("x1", padL); z.setAttribute("x2", W - padR); z.style.y1 = z.style.y2 = ""; z.setAttribute("y1", y0); z.setAttribute("y2", y0);

      // Izgara + eksen etiketleri (yeniden çizilir, solarak gelir)
      let g = "";
      if (opts.axis) {
        const step = niceStep(hi - lo);
        for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) {
          if (Math.abs(v) < 1) continue;
          g += `<line x1="${padL}" x2="${W - padR}" y1="${y(v)}" y2="${y(v)}" stroke="#3d342a" stroke-opacity=".7"/><text class="tick-t" x="${padL - 8}" y="${y(v) + 4}" text-anchor="end">${shortK(v)}</text>`;
        }
        g += `<text class="tick-t" x="${padL - 8}" y="${y0 + 4}" text-anchor="end">0</text>`;
      }
      days.slice(0, range).forEach((dd, i) => {
        const [, m, day] = P(dd.date);
        if (i === 0) g += `<text class="tick-t" x="${x(0)}" y="${H - 5}" fill="#c9a24a" style="fill:#c9a24a">Bugün</text>`;
        else if (day === 1) g += `<line x1="${x(i)}" x2="${x(i)}" y1="${t}" y2="${H - b}" stroke="#3d342a" stroke-dasharray="1 3"/><text class="tick-t" x="${x(i) + 5}" y="${H - 5}">${AY[m - 1]}</text>`;
      });
      q(".grid").innerHTML = `<g class="${anim ? "fade" : ""}">${g}</g>`;

      // İşaretler: ilk eksi gün (mühür) ve en dip
      let mk = "";
      const fi = days.findIndex((dd) => dd.closing < 0);
      if (fi >= 0 && fi < range) {
        mk += `<circle cx="${x(fi)}" cy="${y0}" r="6" fill="#b0343f" stroke="#1b1713" stroke-width="2"/>
          <text class="halo" x="${x(fi) + 10}" y="${y0 - 9}" fill="#e3727b" font-size="13">${longDate(days[fi].date)} · eksiye düşer</text>`;
      }
      let li = 0; for (let i = 1; i < range; i++) if (days[i].closing < days[li].closing) li = i;
      if (days[li].closing < 0 && li !== fi) {
        const right = x(li) > W * 0.7;
        mk += `<circle cx="${x(li)}" cy="${y(days[li].closing)}" r="4.5" fill="#e3727b" stroke="#1b1713" stroke-width="2"/>
          <text x="${x(li) + (right ? -9 : 9)}" y="${y(days[li].closing) + 4}" text-anchor="${right ? "end" : "start"}" class="halo" fill="#ebe1d0" font-size="13">en dip ${tl0(days[li].closing)}</text>`;
      }
      q(".marks").innerHTML = `<g class="${anim ? "fade" : ""}" style="animation-delay:.35s">${mk}</g>`;

      const hit = q(".hit"); hit.setAttribute("x", padL); hit.setAttribute("y", 0); hit.setAttribute("width", W - padL - padR); hit.setAttribute("height", H);
      if (opts.onDraw) opts.onDraw(range, x);
    }

    function hover(ev) {
      const r = svg.getBoundingClientRect();
      const mx = ev.clientX - r.left;
      const i = Math.max(0, Math.min(range - 1, Math.round(((mx - geo.padL) / (geo.W - geo.padL - geo.padR)) * (range - 1))));
      const dd = days[i], px = geo.x(i), py = geo.y(dd.closing);
      const h = q(".hover"); h.setAttribute("visibility", "visible");
      const hx = q(".hx"); hx.setAttribute("x1", px); hx.setAttribute("x2", px); hx.setAttribute("y1", 8); hx.setAttribute("y2", H - 24);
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
    if (opts.onClick) hit.addEventListener("click", (ev) => {
      const r = svg.getBoundingClientRect();
      const i = Math.round(((ev.clientX - r.left - geo.padL) / (geo.W - geo.padL - geo.padR)) * (range - 1));
      opts.onClick(days[Math.max(0, Math.min(range - 1, i))].date);
    });
    draw(true);
    addEventListener("resize", () => draw(false));
    return { setRange(n) { range = n; draw(true); }, get range() { return range; } };
  }

  // Uyarı cümlesi: seçili aralığa göre veriden kurulur.
  function warning(range) {
    const vis = M.days.slice(0, range);
    let li = 0; vis.forEach((d, i) => { if (d.closing < vis[li].closing) li = i; });
    if (vis[li].closing >= 0) return `Önümüzdeki ${range} günde bakiye eksiye düşmüyor. En düşük nokta ${longDate(vis[li].date)} günü, ${tl(vis[li].closing)}.`;
    // İşaret değişimleri: eksiye düşüş / artıya dönüş sırasıyla
    const parts = []; let neg = false;
    vis.forEach((d) => {
      if (!neg && d.closing < 0) { parts.push(`<em>${longDate(d.date)} günü ${parts.length ? "yeniden " : ""}eksiye düşüyorsun.</em>`); neg = true; }
      else if (neg && d.closing >= 0) { parts.push(`${longDate(d.date)} günü artıya dönüyor.`); neg = false; }
    });
    if (neg) parts.push(`${range} gün içinde artıya dönmüyor.`);
    return `${parts.slice(0, 4).join(" ")} En dip ${longDate(vis[li].date)} günü, <em>${tl(vis[li].closing)}</em>.`;
  }

  function rangeSeg(el, chart, onChange) {
    el.innerHTML = [30, 60, 90].map((n) => `<button aria-pressed="${n === chart.range}">${n} gün</button>`).join("");
    el.querySelectorAll("button").forEach((b, i) => b.addEventListener("click", () => {
      const n = [30, 60, 90][i];
      el.querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", x === b));
      chart.setRange(n); onChange && onChange(n);
    }));
  }

  const pct = (v, max) => Math.max(0.5, (v / max) * 100).toFixed(2) + "%";

  // Bu ay: planlanan (çerçeve) ile gerçekleşen (dolu), aynı ölçekte.
  function buAyCard(el) {
    const b = ORNEK.buAy, max = Math.max(b.gelirPlan, b.giderPlan);
    const row = (ad, gercek, plan, ekMax) => `<div class="bar-row"><div class="lbl"><span>${ad}</span><span><b>${tl0(gercek)}</b> / ${tl0(plan)}</span></div>
      <div class="track"><div class="seg-fill plan" style="width:${pct(plan, ekMax || max)}"></div><div class="seg-fill solid" style="width:${pct(gercek, ekMax || max)}"></div></div></div>`;
    const kalan = b.butce - b.degisken;
    el.innerHTML = `<h3>Bu ay</h3><p class="sub">Aralık: planlanan ile gerçekleşen</p>
      <div class="bars">${row("Gelir", b.gelir, b.gelirPlan)}${row("Planlı gider", b.gider, b.giderPlan)}${row("Değişken harcama", b.degisken, b.butce)}</div>
      <div class="legend"><span><i class="solid"></i>gerçekleşen</span><span><i class="plan"></i>planlanan</span></div>
      <div class="foot"><div><span>Plana göre net</span><br><b class="neg">${tl(b.gelirPlan - b.giderPlan - b.butce)}</b></div>
      <div><span>Değişken bütçeden kalan</span><br><b>${tl(kalan)}</b></div></div>`;
  }

  // Gelecek ay: kesin katman (kurallar, dolu) + tahmini katman (bütçe, taralı).
  function gelecekCard(el) {
    const g = ORNEK.gelecek, max = g.kesinGider + g.tahmini;
    el.innerHTML = `<h3>${g.ay} tahmini</h3><p class="sub">Kesin: tanımlı kalemler · Tahmini: değişken harcama</p>
      <div class="bars">
        <div class="bar-row"><div class="lbl"><span>Gelir</span><span><b>${tl0(g.gelir)}</b></span></div>
          <div class="track"><div class="seg-fill solid" style="width:${pct(g.gelir, max)}"></div></div></div>
        <div class="bar-row"><div class="lbl"><span>Gider</span><span><b>${tl0(g.kesinGider)}</b> + ${tl0(g.tahmini)}</span></div>
          <div class="track"><div class="seg-fill solid" style="width:${pct(g.kesinGider, max)}"></div><div class="seg-fill hatch" style="width:${pct(g.tahmini, max)};animation-delay:.25s"></div></div></div>
      </div>
      <div class="legend"><span><i class="solid"></i>kesin</span><span><i class="hatch"></i>tahmini</span></div>
      <div class="foot"><div><span>Kesin net</span><br><b class="neg">${tl(g.gelir - g.kesinGider)}</b></div>
        <div><span>Tahminle net</span><br><b class="neg">${tl(g.gelir - g.kesinGider - g.tahmini)}</b></div>
        <div><span>Ay sonu</span><br><b class="neg">${tl(g.kapanis)}</b></div></div>
      <p class="note">Tahmin şimdilik değişken bütçeden (6.000 ₺). Üç aylık harcama geçmişi birikince son ayların ortalaması kullanılır.</p>`;
  }

  // Kategori dağılımı: tek renk (büyüklük), dolu = ödendi, taralı = bu ay ödenecek.
  function kategoriCard(el) {
    const ks = [...ORNEK.kategoriler].sort((a, b) => b.gercek + b.plan - (a.gercek + a.plan));
    const max = ks[0].gercek + ks[0].plan, top = ks.reduce((s, k) => s + k.gercek + k.plan, 0);
    el.innerHTML = `<h3>Kategoriler</h3><p class="sub">Aralık giderleri, toplam ${tl0(top)}</p><div class="bars">` +
      ks.map((k) => `<div class="bar-row" title="${k.ad}: ödenen ${tl(k.gercek)}, kalan ${tl(k.plan)}"><div class="lbl"><span>${k.ad}</span><span><b>${tl0(k.gercek + k.plan)}</b> · %${Math.round(((k.gercek + k.plan) / top) * 100)}</span></div>
        <div class="track">${k.gercek ? `<div class="seg-fill solid" style="width:${pct(k.gercek, max)}"></div>` : ""}${k.plan ? `<div class="seg-fill hatch" style="width:${pct(k.plan, max)}"></div>` : ""}</div></div>`).join("") +
      `</div><div class="legend"><span><i class="solid"></i>ödendi</span><span><i class="hatch"></i>bu ay ödenecek</span></div>`;
  }

  // Ödendi kutucuğu: işaret → üstü çizilir, söner, satır kapanır.
  function ledgerTicks(root) {
    root.querySelectorAll(".tick").forEach((t) => t.addEventListener("click", () => {
      const li = t.closest("li"); li.classList.add("done");
      setTimeout(() => li.classList.add("gone"), 900);
    }));
  }

  window.PANO = { M, tl, tl0, longDate, dow, balanceChart, warning, rangeSeg, buAyCard, gelecekCard, kategoriCard, ledgerTicks };
})();
