# Scrye data format (schema 1)

[Türkçe](veri-formati.md)

Scrye stores all its data in plain-text files in a folder you choose. You can read and edit
these files by hand. If you edit them in another program, such as Obsidian, Notepad, or VS Code,
while Scrye is open, Scrye detects the change and reloads the data.

```
Scrye/
  scrye.yaml                    ← schema version, language, nickname, currency, budgets
  hesaplar.yaml                 ← cash, bank and card accounts
  kurallar/kira.md              ← one note per recurring or one-off item
  islemler/2026/2026-12.csv     ← actual transactions, one file per month
  .scrye/yedek/                 ← backups taken before schema migration
```

## General rules

- **Encoding.** Files use UTF-8. Scrye writes LF line endings and also accepts CRLF when reading.
- **File names.** Use lowercase ASCII letters, digits, `-`, and `_` in the base name, as in
  `kira.md` and `telefon-taksit.md`. File names are case-sensitive on Linux.
- **Amounts.** Scrye writes amounts as text with a decimal point and at most two decimal places,
  as in `"15000.00"`, `"450"`, and `"842.35"`. It also accepts Turkish number formats in
  hand-edited files, including `"15.000,00"`, `"15000,00"`, and `"15.000"`. If a comma appears,
  it is the decimal separator and periods are thousands separators. Without a comma, a period
  followed by exactly three digits is a thousands separator (`1.500` means one thousand five
  hundred). In `1.50` and `1.5`, the period is a decimal separator. Mixed or invalid formats
  such as `1,500.00` and `1.5000` are errors. In CSV, enclose any amount containing a comma in
  double quotes. Quotes in YAML are recommended but optional. Scrye stores amounts as integers
  in kuruş (minor currency units) and never converts them to floating-point numbers.
- **Dates.** Use `YYYY-MM-DD`, as in `2026-01-05`.
- **Values.** Matching ignores case and differences between Turkish letters and their ASCII
  equivalents. For example, `Aylık`, `aylik`, and `AYLIK` are equivalent.
- **Unknown fields.** Scrye ignores unknown fields, displays a warning, and preserves them
  unchanged when saving. It also preserves comments (`# ...`) and field order.
- **Invalid files.** Scrye reports errors such as `kurallar/kira.md, line 4: invalid amount`.
  It skips the invalid file, leaves it untouched, and continues to use the other files. Correct and save
  the file to reload it automatically.

## Language

File and field names can be written in either language. The `dil` (`language`) field in
`scrye.yaml` sets the folder's language and defaults to `tr`. Scrye accepts keys in both
languages when reading and uses the folder's language when writing new fields. Existing fields
retain their original language. Specifying the same field in both languages is an error, as
with `ad` and `name`.

| Format element                        | tr                             | en                                    |
| ------------------------------------- | ------------------------------ | ------------------------------------- |
| Accounts file                         | `hesaplar.yaml`                | `accounts.yaml`                       |
| Item folder                           | `kurallar/`                    | `rules/`                              |
| Transaction folder                    | `islemler/`                    | `transactions/`                       |
| Category budgets (`scrye.yaml`)       | `butceler`                     | `budgets`                             |
| Item group (`kurallar/<id>.md`)       | `grup`                         | `group`                               |
| Category icons (`scrye.yaml`)         | `kategori_simgeleri`           | `category_icons`                      |
| Icon and color (items and categories) | `simge`, `renk`                | `icon`, `color`                       |
| Group values                          | `abonelik`, `fatura`, `taksit` | `subscription`, `bill`, `installment` |

## scrye.yaml

```yaml
surum: 1 # schema version (version)
dil: tr # tr | en (language)
nick: Ada
para_birimi: TRY # ISO 4217 (currency)
degisken_butce: "6000.00" # monthly unplanned spending (variable_budget), optional
kategoriler: [Maaş, Ev, Market, Sağlık] # categories, optional
butceler: # budgets, optional monthly spending limit per category
  Market: "4000.00"
  Dışarıda yemek: "1500.00" # literal category name, which may contain Turkish letters and spaces
kategori_simgeleri: # category_icons, optional icon and color per category
  Market: { simge: 🛒, renk: yesil }
  Ev: { simge: ev } # built-in icon name, with an automatic color when omitted
hizli_sablonlar: # quick_templates, optional expenses recorded in one click under Ledger > Quick entry
  - { ad: Kahve, tutar: "90.00", kategori: Yeme-içme, odeme: kart }
  - { ad: Simit, tutar: "15.00" } # omitted category and payment method remain blank
```

If `kategoriler` is absent, Scrye suggests a built-in list. The available options also include
categories used by an item or transaction even if they do not appear in the list. If a name
appears twice, including with different capitalization, Scrye skips the second entry and warns.
The first addition or removal on the Accounts screen writes the field to the file.

Each entry in `butceler` specifies a category name and its monthly limit. The amount follows
the same rules as `degisken_butce`. It must be text representing a value greater than zero.
The category may be absent from `kategoriler`. An invalid amount produces an error with the
line number. If a category appears twice, including with different capitalization, Scrye skips
the second entry and warns. Scrye omits the field if there are no limits. The field is optional
and does not change the schema version. Files without it can be read as usual.

Each entry in `kategori_simgeleri` contains a category name and a `{simge, renk}` mapping.
Both properties are optional. An **icon** is a single emoji (`🛒`) or one of the built-in names
`market`, `ev`, `kira`, `fatura`, `elektrik`, `su`, `dogalgaz`, `internet`, `telefon`, `ulasim`,
`araba`, `yakit`, `seyahat`, `maas`, `gelir`, `birikim`, `yatirim`, `banka`, `kart`, `nakit`,
`cuzdan`, `kredi`, `vergi`, `abonelik`, `yemek`, `kahve`, `saglik`, `eczane`, `spor`, `egitim`,
`kitap`, `eglence`, `muzik`, `oyun`, `giyim`, `hediye`, `bagis`, `evcil`, `cocuk`, `tamir`, `diger`
(English equivalents are `groceries`, `home`, `rent`, `bill`, `power`, `water`, `gas`, `internet`,
`phone`, `transport`, `car`, `fuel`, `travel`, `salary`, `income`, `savings`, `investment`, `bank`,
`card`, `cash`, `wallet`, `loan`, `tax`, `subscription`, `food`, `coffee`, `health`, `pharmacy`,
`sport`, `education`, `book`, `entertainment`, `music`, `game`, `clothing`, `gift`, `donation`,
`pet`, `child`, `repair`, `other`). A **color** is a name from the theme's chart palette.
Accepted names are `mavi`, `turuncu`, `turkuaz`, `sari`, `pembe`, `yesil`, `mor`, `kirmizi`,
`gri` (`blue`, `orange`, `teal`, `amber`, `pink`, `green`, `purple`, `red`, `gray`). Scrye
restricts colors to the palette to keep them legible across themes. If omitted, the icon is
inferred from the category name and the color comes from the category's position in the list.
Unrecognized values produce a warning because they affect only appearance. Scrye falls back to
the automatic icon and preserves the entry in the file. Scrye omits the field if there are no
selections. The field does not change the schema version.

Each entry in `hizli_sablonlar` contains a template (`name`, `amount`, `category`, `payment`).
`ad` becomes the transaction note, `tutar` is an amount greater than zero, and `kategori` and
`odeme` are optional. `odeme` accepts a payment method from the set `nakit` (cash), `kart`
(debit card), and `kredi` (credit card), or the English values `cash`, `debit`, and `credit`.
Using the template records the transaction against the first account of that type in the account
list. Scrye skips unreadable templates with a warning and continues to use the other templates.
It omits the field when the list is empty. The field does not change the schema version.

If the schema version exceeds the version Scrye supports, it opens the folder **read-only**.
If the folder uses an older schema version, Scrye requires migration before it can write to the
folder. Use the **Update folder** button on startup to migrate. Migration copies the original
version of every changed file to `.scrye/yedek/surum-<eski>/`.

## hesaplar.yaml

```yaml
hesaplar: # accounts
  - id: banka # lowercase letters, digits, - and _; items and transactions reference this ID
    ad: Maaş hesabı # name
    tur: banka # nakit | banka | kart  (type: cash | bank | card)
    acilis_bakiyesi: "4250.00" # opening_balance, optional, can be negative
    acilis_tarihi: 2026-12-01 # opening_date
  - id: kart
    ad: Kredi kartı
    tur: kart
    kesim_gunu: 10 # statement_day (1-31)
    son_odeme_gunu: 20 # due_day (1-31)
```

If both the statement day and the due day are set for a **card**, a purchase reduces the balance
on the due date of the statement that includes it. Purchases through the statement day,
inclusive, go on that month's statement. Purchases after that day go on the next month's
statement. A day that does not exist in a month, such as the 31st, falls on the last day of that
month. The due date is the first `son_odeme_gunu` after the statement date. A weekend due date
moves to Monday. Scrye assumes the statement is paid in full on its due date. Items linked to
a card, such as subscriptions, are treated as automatically charged and require no manual paid
marking. The card's `acilis_bakiyesi` represents debt and is written as a negative amount.
A card with either day missing behaves like an ordinary account.

## kurallar/<id>.md

The file name without its extension is the item ID. Fields appear between `---` delimiter
lines and a free-form note follows.

```markdown
---
ad: Kira # name (required)
tur: gider # gelir | gider (kind, required)
tutar: "15000.00" # amount, greater than zero (required)
hesap: banka # account, optional
kategori: Ev # category, optional
tekrar: aylik # tek | haftalik | aylik | yillik (repeat, required)
baslangic: 2026-01-05 # start (required), the date itself for a one-off item
gunler: [5, son] # days, 1-31 or son for monthly, pzt sal car per cum cmt paz for weekly
her: 1 # every, every N weeks/months/years (default 1)
bitis: 2027-12-31 # end, optional (inclusive)
adet: 12 # count, maximum occurrences, including skipped occurrences
hafta_sonu: sonra # yok | once | sonra (weekend), moves Saturday/Sunday payments to Friday or Monday
olmayan_gun: son_gun # son_gun | atla (missing_day), moves to the last day or skips a month without the 31st
grup: fatura # abonelik | fatura | taksit (group: subscription | bill | installment), optional
simge: 🏠 # icon, optional single emoji or built-in icon name (see scrye.yaml)
renk: mavi # color, optional name from the chart palette
istisnalar: # exceptions, change individual occurrences
  - tarih: 2026-03-05 # date, the occurrence's date on the item's own schedule
    atla: evet # skip
  - tarih: 2027-01-05
    tutar: "16500.00" # amount, applies only to this occurrence
    tasi: 2027-01-07 # move_to, moves only this occurrence to another date
---

Serbest not; uygulama dokunmaz.
```

Scrye leaves the free-form note untouched. If `gunler` is omitted, the day comes from
`baslangic`. Weekly days can also be specified numerically (1 = Monday).

`grup` determines which group the item appears in. If omitted, Scrye infers the group from
the item itself. An unrecognized value produces an error with the line number. The field is
optional and does not change the schema version.

`simge` and `renk` control the item's appearance and override the category settings
(`kategori_simgeleri`). Each property falls back independently. For example, if only a color
is set, the icon comes from the category. If neither is set, Scrye uses the item's group icon.
A one-off transaction (`islemler/`) stores no icon and inherits it from its item, or from its
category if there is no item. These fields accept the same values as `kategori_simgeleri`.
An unrecognized value produces a warning.

## islemler/YYYY/YYYY-AA.csv

These files contain actual transactions. The first row is the header. Columns can appear in
any order, and Scrye preserves unknown columns. `AA` is the two-digit month in the file name
pattern above.

```csv
id,tarih,tur,tutar,hesap,kategori,kalem,planlanan,aciklama,taksit
t-kira-1205,2026-12-05,gider,15000.00,banka,Ev,kira,2026-12-05,,
t-market-1206,2026-12-06,gider,842.35,kart,Market,,,"Haftalık market, ""indirimli""",
t-telefon-1212,2026-12-12,gider,24000.00,kart,Elektronik,,,Telefon,12
```

| Column      | en             | Required | Description                                                                         |
| ----------- | -------------- | -------- | ----------------------------------------------------------------------------------- |
| `id`        | `id`           | Yes      | Unique within the file. Use lowercase letters, digits, `-`, and `_`.                |
| `tarih`     | `date`         | Yes      | Must fall within the file's month.                                                  |
| `tur`       | `kind`         | Yes      | `gelir` / `gider`                                                                   |
| `tutar`     | `amount`       | Yes      | Greater than zero.                                                                  |
| `hesap`     | `account`      |          | Account ID.                                                                         |
| `kategori`  | `category`     |          |                                                                                     |
| `kalem`     | `item`         |          | Item ID if the transaction pays a planned item.                                     |
| `planlanan` | `planned`      |          | The occurrence's date on the item's own schedule. Specify it together with `kalem`. |
| `aciklama`  | `note`         |          | Enclose in double quotes if it contains a comma or quote.                           |
| `taksit`    | `installments` |          | Number of installments for a card purchase (2–48). `tutar` is the total amount.     |

`taksit` is optional. Scrye writes the column only if the file already has it or an installment
transaction is added. Scrye divides the total equally and adds any remaining kuruş to the last
installment. The first installment appears on the purchase's statement, and each subsequent
installment appears on the next month's statement.

`kalem` and `planlanan` together mark an occurrence as paid. The forecast then stops expecting
that occurrence. The link survives later changes to the rule.

## File access

The web interface cannot access the disk directly. Rust commands handle reads and writes
under the following rules.

- Reads and writes are limited to `.md`, `.yaml`, and `.csv` files inside the selected folder.
- Scrye rejects `..`, absolute paths, non-ASCII names, and symlinks or junctions that lead
  outside the selected folder.
- Scrye writes to a temporary file in the same folder, flushes it to disk, and then replaces
  the target. A power interruption cannot leave a partially written target file.
- Before writing, Scrye rereads the file. If the file changed externally in the meantime,
  Scrye skips the write and reloads the data.
