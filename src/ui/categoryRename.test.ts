import { describe, expect, it, vi } from "vitest";
import { ConflictError, decodeConfig, MemoryAdapter, ScryeStore } from "@/storage";
import { defaultCategories } from "./model";
import { planCategoryRename } from "./categoryRename";

const config = "scrye.yaml";
const item = "kurallar/kira.md";
const month = "islemler/2026/2026-01.csv";
const rule =
  "---\nad: Ev\ntur: gider\ntutar: 100\nkategori: Ev # ev\ntekrar: tek\nbaslangic: 2026-01-01\n---\nkategori: Ev\n";
const csv = "id,tarih,tur,tutar,kategori\nb,2026-01-02,gider,12,Ev\n";
const folder = { [config]: "kategoriler: [Ev, İş]\n", [item]: rule, [month]: csv };

function planned(files: Record<string, string>, old = "Ev", name = "Konut") {
  const plan = planCategoryRename(files, old, name);
  if (plan.kind !== "ready") throw new Error(plan.kind);
  return plan;
}

describe("kategori adını değiştirme", () => {
  it("adı kırpar, sırayı, açıklamaları ve bilinmeyen alanları korur", () => {
    const text = "# Ev\nkategoriler: [İş, Ev, Kira] # sıra\nnick: Ev\nek: {kategori: Ev}\n";
    const plan = planned({ [config]: text }, "Ev", "  Ev: #1  ");
    expect(plan.files[config]).toBe(text.replace(", Ev,", ', "Ev: #1",'));
  });

  it("sınır ile simge ve rengi adın Türkçe yazım farklarına rağmen taşır", () => {
    const text =
      'kategoriler: [İş]\nbutceler:\n  iş: "42.00" # sınır\nkategori_simgeleri:\n  İŞ: {simge: 🛒, renk: yesil, ek: İş}\n';
    const plan = planned({ [config]: text }, "İş", "Ofis");
    expect(plan.budgets).toBe(1);
    expect(plan.files[config]).toBe(text.replace(/İş\]|iş:|İŞ:/gu, (s) => '"Ofis"' + s.slice(-1)));
    expect(decodeConfig(plan.files[config]!).config.budgets).toEqual({ Ofis: 4200 });
  });

  it("şablonun yalnız kategori alanını değiştirir", () => {
    const text = "hizli_sablonlar:\n  - {ad: Ev, tutar: 12, kategori: Ev, odeme: kart}\n";
    const plan = planned({ [config]: folder[config] + text });
    expect(plan.templates).toBe(1);
    expect(plan.files[config]).toContain(text.replace("kategori: Ev", 'kategori: "Konut"'));
  });

  it("içe aktarma kuralının yalnız kategori alanını değiştirir", () => {
    const text = '\nice_aktarma_kurallari:\n  - {icerir: "Ev", kategori: "Ev"}\n';
    const plan = planned({ [config]: folder[config] + text });
    expect(plan.importRules).toBe(1);
    expect(plan.files[config]).toContain('{icerir: "Ev", kategori: "Konut"}');
    expect(decodeConfig(plan.files[config]!).config.importRules).toEqual([
      { match: "Ev", category: "Konut" },
    ]);
  });

  it("her kalemin yalnız ön bilgisini değiştirir, gövde ve satır sonları kalır", () => {
    const second = "kurallar/iki.MD";
    const crlf = "\uFEFF" + rule.replaceAll("\n", "\r\n");
    const plan = planned({ ...folder, [second]: crlf });
    expect(plan.items).toBe(2);
    expect(plan.files[second]).toBe(crlf.replace("kategori: Ev", 'kategori: "Konut"'));
    expect(plan.files[item]).toBe(rule.replace("kategori: Ev", 'kategori: "Konut"'));
  });

  it("tırnaklı, çok satırlı CSV'de yalnız kategori hücrelerine dokunur", () => {
    const text =
      '\uFEFFid,açıklama,kategori,tarih,tur,tutar,ek\r\nb,"Ev, ""ev""\r\nnot","Ev",2026-01-03,gider,12.00,"Ev"\r\n\r\na,,EV,2026-01-02,gider,10,x';
    const plan = planned({ ...folder, [month]: text }, "Ev", 'Ev, "ofis"');
    expect(plan.transactions).toBe(2);
    expect(plan.files[month]).toBe(text.replace(/,(?:"Ev"|EV),2026/g, ',"Ev, ""ofis""",2026'));
    expect(planCategoryRename({ ...folder, [month]: csv + '"Ev' }, "Ev", "Konut").kind).toBe(
      "invalid",
    );
  });

  it("tüm ayları tarar, değişmeyen dosyaları ve diğer dilin klasörünü yazmaz", () => {
    const feb = "islemler/2026/2026-02.csv";
    const plan = planned({
      ...folder,
      [feb]: csv.replace("01-02", "02-02"),
      "kurallar/baska.md": rule.replace("kategori: Ev", "kategori: İş"),
      "islemler/2025/2025-01.csv": csv.replace("2026", "2025").replace("Ev", "İş"),
      "rules/other.md": rule,
      "hesaplar.yaml": "ad: Ev",
    });
    expect(plan.transactions).toBe(2);
    expect(Object.keys(plan.files).sort()).toEqual([config, item, month, feb].sort());
  });

  it("listede olmayan, yalnız işlemlerde kullanılan ad için ayarları yeniden yazmaz", () => {
    const plan = planned({ [config]: "kategoriler: [İş]\n", [month]: csv });
    expect(plan.files).toEqual({ [month]: csv.replace("Ev", "Konut") });
  });

  it("hazır listeyi ilk değişiklikte klasör dilinde kaydeder", () => {
    const plan = planned({ [config]: "language: en\n" }, "Home", "Rent");
    expect(decodeConfig(plan.files[config]!).config.categories).toEqual(
      defaultCategories("en").map((c) => (c === "Home" ? "Rent" : c)),
    );
  });

  it("İngilizce klasörde iki dilin alanlarını da tanır", () => {
    const plan = planned(
      {
        [config]:
          "language: en\ncategories: [Home]\nbudgets: {Home: 10}\ncategory_icons: {Home: {color: red}}\nquick_templates: [{name: X, amount: 10, category: Home}]\n",
        "rules/home.md": rule.replace("kategori: Ev", "category: Home"),
        "transactions/2026/2026-01.csv":
          "id,date,kind,amount,category\nt,2026-01-01,expense,1,Home\n",
      },
      "Home",
      "Rent",
    );
    expect(plan).toMatchObject({ items: 1, transactions: 1, budgets: 1, templates: 1 });
    expect(Object.values(plan.files).join("")).not.toContain("Home");
  });

  it("ay dosyası olmayan CSV'lere dokunmaz", () => {
    const extra = "islemler/aktarim/banka.csv";
    const plan = planned({ ...folder, [extra]: csv });
    expect(plan.files[extra]).toBeUndefined();
    expect(plan.transactions).toBe(1);
  });

  it("ayrışık yazılmış Türkçe harfi aynı ad sayar (NFC)", () => {
    const text = "kategoriler: [Ev, \u0130\u015f]\n";
    expect(planCategoryRename({ [config]: text }, "Ev", "I\u0307s\u0327").kind).toBe("collision");
  });

  it("boş ve değişmemiş adları yok sayar", () => {
    for (const name of [" ", " Ev "])
      expect(planCategoryRename(folder, "Ev", name).kind).toBe("noop");
  });

  it("Türkçe harfleri ve liste dışındaki kayıtları da çakışma denetimine katar", () => {
    for (const name of [" iş ", "ISINMA", "okul", "Yol", "Yemek"]) {
      const files = {
        ...folder,
        [config]:
          folder[config] +
          "butceler: {Isınma: 10}\nkategori_simgeleri: {Okul: {renk: yesil}}\nhizli_sablonlar: [{ad: x, tutar: 1, kategori: Yemek}]\n",
        [month]: csv.replace("Ev", "Yol"),
      };
      expect(planCategoryRename(files, "Ev", name).kind).toBe("collision");
    }
    expect(planCategoryRename(folder, "Ev", "Iş").kind).toBe("ready");
    const duplicate = { [config]: folder[config] + "butceler: {Ev: 10, EV: 20}\n" };
    expect(planCategoryRename(duplicate, "Ev", "EV").kind).toBe("collision");
    expect(planned(folder, "Ev", "EV").files[month]).toBe(csv.replace("Ev", "EV"));
  });

  it("özel adları değiştirmez ve onlarla birleştirmez", () => {
    for (const name of ["Diğer", "Other", "Kategorisiz"]) {
      expect(planCategoryRename(folder, name, "Yeni").kind).toBe("reserved");
      expect(planCategoryRename(folder, "Ev", name).kind).toBe("reserved");
    }
  });

  it("onay beklerken başka bir dosyada yeni kategori belirirse hiç yazmaz", async () => {
    const adapter = new MemoryAdapter(folder);
    const store = new ScryeStore(adapter);
    await store.load();
    const base = await store.snapshot();
    const plan = planned(base);
    adapter.externalWrite("kurallar/yeni.md", rule.replace("kategori: Ev", "kategori: Konut"));
    await expect(store.writeFiles(plan.files, base, { checkFolder: true })).rejects.toThrow(
      ConflictError,
    );
    expect(adapter.writes).toBe(0);
  });

  it("son yazma başarısız olursa önceki dosyaları eski hâline döndürür", async () => {
    const adapter = new MemoryAdapter(folder);
    const store = new ScryeStore(adapter);
    await store.load();
    const plan = planned(folder);
    const write = adapter.write.bind(adapter);
    vi.spyOn(adapter, "write").mockImplementation(async (path, content) => {
      if (adapter.writes === 2 && content !== folder[path as keyof typeof folder])
        throw new Error("disk");
      await write(path, content);
    });
    await expect(store.writeFiles(plan.files, folder, { checkFolder: true })).rejects.toThrow(
      "disk",
    );
    expect(adapter.snapshot()).toEqual(folder);
    expect(store.current.items[0]?.category).toBe("Ev");
  });
});
