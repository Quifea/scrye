import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { forecast } from "../core";
import { ScryeStore } from "../storage/store";
import { SAMPLE_DIR, readFolder } from "../storage/testing";
import { DEMO_NICK, demoAdapter, demoFiles, embeddedSample } from "./data";
import { sampleAnchorMonth, shiftSample } from "./shift";

const sample = () => readFolder(SAMPLE_DIR);

describe("demo verisi", () => {
  it("gömülü örnek klasör diskteki örnekle aynı", () => {
    expect(embeddedSample()).toEqual(sample());
  });

  it("çapa ay en son işlem dosyasının ayı", () => {
    expect(sampleAnchorMonth(sample())).toBe("2026-12");
    expect(sampleAnchorMonth({ "scrye.yaml": "" })).toBeNull();
  });

  it("aynı ayda tarihler değişmez, gelecek işlemler atılır", () => {
    const out = shiftSample(sample(), "2026-12-05");
    const csv = out["islemler/2026/2026-12.csv"]!;
    expect(csv).toContain("t-kira-1205");
    expect(csv).not.toContain("t-market-1206");
    expect(out["kurallar/kira.md"]).toBe(sample()["kurallar/kira.md"]);
  });

  it("ileri bir aya kaydırır: dosya yolu, kurallar, istisna ve hesap tarihleri birlikte", () => {
    const out = shiftSample(sample(), "2027-05-20", { nick: "Demo" });
    expect(out["islemler/2026/2026-12.csv"]).toBeUndefined();
    const csv = out["islemler/2027/2027-05.csv"]!;
    expect(csv.split("\n")[0]).toMatch(/^id,tarih,/);
    expect(csv).toContain("t-maas-1201,2027-05-01,gelir");
    expect(csv).toContain("2027-05-06");
    expect(out["kurallar/kira.md"]).toContain("baslangic: 2026-06-05");
    expect(out["kurallar/kira.md"]).toContain("tarih: 2027-06-05");
    expect(out["kurallar/telefon-taksit.md"]).toContain("baslangic: 2027-03-20");
    expect(out["hesaplar.yaml"]).toContain("acilis_tarihi: 2027-05-01");
    expect(out["scrye.yaml"]).toMatch(/^nick: Demo$/m);
    expect(Object.keys(out)).toHaveLength(Object.keys(sample()).length);
  });

  it("ay sonu taşması ayın son gününe kayar", () => {
    const out = shiftSample(
      { "islemler/2026/2026-12.csv": "id,tarih\n", "kurallar/x.md": "baslangic: 2026-12-31\n" },
      "2027-02-10",
    );
    expect(out["kurallar/x.md"]).toBe("baslangic: 2027-02-28\n");
  });

  it("demo klasörü hatasız yüklenir, nick Demo, tahmin bugünden ileri dolu", async () => {
    const today = "2027-08-05";
    const store = new ScryeStore(demoAdapter(today));
    const data = await store.load();
    expect(data.issues).toEqual([]);
    expect(data.initialized).toBe(true);
    expect(data.config.nick).toBe(DEMO_NICK);
    expect(data.transactions.every((t) => t.date <= today)).toBe(true);
    expect(data.transactions.map((t) => t.id)).toEqual(["t-maas-1201", "t-kira-1205"]);
    const result = forecast({
      today,
      openingBalance: 500_000,
      items: data.items,
      horizonDays: 60,
      settled: [],
    });
    expect(result.days[0]!.date).toBe(today);
    expect(result.days.flatMap((d) => d.events).length).toBeGreaterThan(10);
  });

  it("değişiklik yalnız o adaptörde kalır; yeni açılış baştan başlar", async () => {
    const first = new ScryeStore(demoAdapter("2026-12-13"));
    await first.load();
    const tx = first.current.transactions[0]!;
    await first.deleteTransaction(tx.id);
    expect(first.current.transactions.map((t) => t.id)).not.toContain(tx.id);
    const again = await new ScryeStore(demoAdapter("2026-12-13")).load();
    expect(again.transactions.map((t) => t.id)).toContain(tx.id);
    expect(demoFiles("2026-12-13")).toEqual(demoFiles("2026-12-13"));
  });
});

describe("masaüstü paketi", () => {
  it("demo kodu içermez (dist/ varsa: tree-shake denetimi)", () => {
    const dir = join(SAMPLE_DIR, "..", "..", "dist", "assets");
    if (!existsSync(dir)) return;
    for (const name of readdirSync(dir).filter((n) => n.endsWith(".js"))) {
      const js = readFileSync(join(dir, name), "utf8");
      // Demo metinleri ortak TR/EN sözlüğünde durur (her pakette); bu yüzden yalnız demoya
      // özgü koda bakılır: şerit bileşeni.
      expect(js).not.toContain("demo-banner");
    }
  });
});
