import { useTranslation } from "react-i18next";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { BusyDots } from "@/components/ui/busy";

type Props = {
  open: boolean;
  title: string;
  body: string;
  busy?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
};

export default function WarnDialog({ open, title, body, busy = false, onCancel, onConfirm }: Props) {
  const { t } = useTranslation();
  return (
    <AlertDialog open={open} onOpenChange={(next) => { if (!next && !busy) onCancel(); }}>
      <AlertDialogContent className="w-[calc(100%-1.5rem)] max-w-md border-border bg-card shadow-[6px_6px_0_0_hsl(var(--star))] sm:rounded-none">
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{body}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel className="h-12" disabled={busy} onClick={onCancel}>
            {t("warn.cancel")}
          </AlertDialogCancel>
          <Button type="button" className="relative h-12 overflow-hidden" disabled={busy} onClick={onConfirm}>
            {busy ? <BusyDots label={t("grid.saving")} /> : t("warn.confirm")}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
