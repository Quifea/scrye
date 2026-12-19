import { useState, type FormEvent } from "react";
import { ArrowDown, ArrowRight, ArrowUp, Pencil, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useT } from "@/i18n/react";
import { normalizeForMatch, type ImportRule } from "@/io/importRules";
import type { ScryeData } from "@/storage";
import { categoriesOf } from "./model";
import { Field } from "./TxDialogs";

interface Props {
  data: ScryeData;
  save: (rules: ImportRule[]) => Promise<boolean>;
}

export function ImportRulesEditor({ data, save }: Props) {
  const t = useT();
  const tf = t.transfer;
  const rules = data.config.importRules ?? [];
  const categories = categoriesOf(data);
  const [editing, setEditing] = useState<{ index: number | null; rule: ImportRule } | null>(null);
  const [busy, setBusy] = useState(false);

  const persist = async (next: ImportRule[]) => {
    setBusy(true);
    try {
      if (await save(next)) setEditing(null);
    } finally {
      setBusy(false);
    }
  };

  const move = (i: number, dir: -1 | 1) => {
    const next = [...rules];
    [next[i], next[i + dir]] = [next[i + dir]!, next[i]!];
    void persist(next);
  };

  const valid = editing && normalizeForMatch(editing.rule.match) && editing.rule.category.trim();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!editing || !valid || busy) return;
    const { index, rule } = editing;
    const next = [...rules];
    next[index ?? rules.length] = { match: rule.match.trim(), category: rule.category };
    void persist(next);
  };

  return (
    <>
      {rules.length > 0 && (
        <ol className="mb-3 divide-y text-sm" aria-label={tf.rulesTitle}>
          {rules.map((rule, i) => (
            <li key={i} className="flex items-center gap-2 py-2">
              <span className="text-soluk w-5 shrink-0 tabular-nums">{i + 1}.</span>
              <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1 wrap-anywhere">
                <span className="font-semibold">{rule.match}</span>
                <ArrowRight className="text-soluk size-3.5 shrink-0" aria-hidden />
                <span>{rule.category}</span>
              </div>
              {!data.readOnly && (
                <div className="flex items-center gap-1">
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    disabled={busy || i === 0}
                    aria-label={t.ranges.moveUp(rule.match)}
                    onClick={() => move(i, -1)}
                  >
                    <ArrowUp />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    disabled={busy || i === rules.length - 1}
                    aria-label={t.ranges.moveDown(rule.match)}
                    onClick={() => move(i, 1)}
                  >
                    <ArrowDown />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    disabled={busy}
                    aria-label={t.ranges.edit(rule.match)}
                    onClick={() => setEditing({ index: i, rule })}
                  >
                    <Pencil />
                  </Button>
                </div>
              )}
            </li>
          ))}
        </ol>
      )}
      {!data.readOnly &&
        (categories.length ? (
          <Button
            variant="outline"
            disabled={busy}
            onClick={() => setEditing({ index: null, rule: { match: "", category: "" } })}
          >
            <Plus /> {tf.addRule}
          </Button>
        ) : (
          <p className="text-soluk text-sm">{tf.noCategories}</p>
        ))}
      <Dialog open={editing !== null} onOpenChange={(open) => !open && !busy && setEditing(null)}>
        {editing && (
          <DialogContent className="sm:max-w-sm">
            <form className="grid gap-4" onSubmit={submit}>
              <DialogHeader>
                <DialogTitle>{editing.index === null ? tf.addRule : tf.editRule}</DialogTitle>
                <DialogDescription>{tf.ruleHint}</DialogDescription>
              </DialogHeader>
              <Field label={tf.ruleMatch} id="import-rule-match">
                <Input
                  id="import-rule-match"
                  required
                  value={editing.rule.match}
                  onChange={(e) =>
                    setEditing({ ...editing, rule: { ...editing.rule, match: e.target.value } })
                  }
                />
              </Field>
              <Field label={t.common.category} id="import-rule-category">
                <Select
                  value={editing.rule.category || null}
                  onValueChange={(value) =>
                    setEditing({ ...editing, rule: { ...editing.rule, category: value ?? "" } })
                  }
                >
                  <SelectTrigger className="w-full" id="import-rule-category">
                    <SelectValue placeholder={t.common.choose} />
                  </SelectTrigger>
                  <SelectContent>
                    {categories.map((category) => (
                      <SelectItem key={category} value={category}>
                        {category}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
              <DialogFooter>
                {editing.index !== null && (
                  <Button
                    type="button"
                    variant="destructive"
                    className="mr-auto"
                    disabled={busy}
                    onClick={() => void persist(rules.filter((_, i) => i !== editing.index))}
                  >
                    {t.common.delete}
                  </Button>
                )}
                <Button
                  type="button"
                  variant="outline"
                  disabled={busy}
                  onClick={() => setEditing(null)}
                >
                  {t.common.cancel}
                </Button>
                <Button type="submit" disabled={busy || !valid}>
                  {editing.index === null ? t.common.add : t.common.save}
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        )}
      </Dialog>
    </>
  );
}
