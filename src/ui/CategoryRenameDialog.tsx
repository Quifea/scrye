import { useState, type FormEvent } from "react";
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
import { useT } from "@/i18n/react";
import { ConflictError, RollbackError } from "@/storage";
import { planCategoryRename, type CategoryRename } from "./categoryRename";
import { Field } from "./TxDialogs";
import type { ScryeState } from "./useScrye";

interface Props extends Pick<ScryeState, "store" | "run"> {
  category: string;
  onClose: () => void;
}

export function CategoryRenameDialog({ category, store, run, onClose }: Props) {
  const t = useT();
  const v = t.views;
  const [name, setName] = useState(category);
  const [preview, setPreview] = useState<CategoryRename & { base: Record<string, string> }>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy || !name.trim() || name.trim() === category) return;
    setBusy(true);
    if (preview) {
      const ok = await run(
        async () => {
          try {
            await store.writeFiles(preview.files, preview.base, { checkFolder: true });
          } catch (err) {
            if (err instanceof RollbackError)
              throw new Error(v.renameRollback(err.message), { cause: err });
            if (err instanceof ConflictError) throw new Error(v.renameConflict, { cause: err });
            throw err;
          }
        },
        v.categoryRenamed(category, preview.name),
      );
      if (ok) onClose();
      else setPreview(undefined);
    } else {
      await run(async () => {
        const { files, skipped } = await store.backupSnapshot();
        if (skipped.length) return setError(v.renameInvalid);
        const plan = planCategoryRename(files, category, name);
        switch (plan.kind) {
          case "ready":
            setPreview({ ...plan, base: files });
            break;
          case "collision":
            setError(v.categoryExists(name.trim()));
            break;
          case "reserved":
            setError(v.categoryReserved);
            break;
          case "invalid":
            setError(v.renameInvalid);
            break;
          case "noop":
            setError(v.renameConflict);
        }
      });
    }
    setBusy(false);
  };

  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent showCloseButton={!busy}>
        <form className="grid gap-5" onSubmit={submit} aria-busy={busy}>
          <DialogHeader>
            <DialogTitle className="wrap-anywhere">
              {preview ? v.confirmRename(category, preview.name) : v.renameCategory(category)}
            </DialogTitle>
            {preview && (
              <DialogDescription aria-live="polite">
                {v.renameCounts(
                  preview.items,
                  preview.transactions,
                  preview.budgets,
                  preview.templates,
                  preview.importRules,
                )}
              </DialogDescription>
            )}
          </DialogHeader>
          {!preview && (
            <Field label={v.categoryName} id="rename-category">
              <Input
                id="rename-category"
                autoFocus
                value={name}
                disabled={busy}
                aria-invalid={!!error}
                onFocus={(e) => e.target.select()}
                onChange={(e) => {
                  setName(e.target.value);
                  setError("");
                }}
              />
              {error && (
                <p role="alert" className="text-muhur-acik wrap-anywhere">
                  {error}
                </p>
              )}
            </Field>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
              {t.common.cancel}
            </Button>
            <Button type="submit" disabled={busy || !name.trim() || name.trim() === category}>
              {preview ? v.rename : v.reviewRename}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
