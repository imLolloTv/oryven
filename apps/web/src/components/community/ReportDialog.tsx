import type { ModerationCategory, ModerationTargetType } from "@oryven/shared";
import { Button, Dialog, Select, Textarea, useToast } from "@oryven/ui";
import { type FormEvent, useState } from "react";
import { useI18n } from "../../i18n/I18nContext.tsx";
import { apiClient } from "../../lib/api.ts";

export interface ReportDialogProps {
  open: boolean;
  onClose: () => void;
  targetType: ModerationTargetType;
  targetId: string;
  targetLabel?: string;
}

const REPORT_CATEGORIES = [
  { value: "spam" as ModerationCategory, i18nKey: "report.catSpam" as const },
  { value: "harassment" as ModerationCategory, i18nKey: "report.catHarassment" as const },
  { value: "spoilers" as ModerationCategory, i18nKey: "report.catSpoilers" as const },
  { value: "inappropriate" as ModerationCategory, i18nKey: "report.catInappropriate" as const },
  { value: "other" as ModerationCategory, i18nKey: "report.catOther" as const },
];

export function ReportDialog({
  open,
  onClose,
  targetType,
  targetId,
  targetLabel,
}: ReportDialogProps) {
  const { notify } = useToast();
  const { t, formatApiError } = useI18n();
  const [category, setCategory] = useState<ModerationCategory>("spam");
  const [reason, setReason] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (reason.trim().length < 5) {
      notify(t("report.minLengthError"), "error");
      return;
    }
    setSubmitting(true);
    try {
      await apiClient.createModerationReport({
        targetType,
        targetId,
        category,
        reason: reason.trim(),
      });
      notify(t("report.submittedToast"), "success");
      setReason("");
      setCategory("spam");
      onClose();
    } catch (err) {
      notify(formatApiError(err, t("report.submitFailed")), "error");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={t("report.title", { target: targetLabel ?? targetType })}
      description={t("report.description")}
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        <div className="space-y-1.5">
          <label htmlFor="report-category" className="block text-xs font-medium text-ink-subtle">
            {t("report.categoryLabel")}
          </label>
          <Select
            id="report-category"
            value={category}
            onChange={(e) => setCategory(e.target.value as ModerationCategory)}
          >
            {REPORT_CATEGORIES.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {t(opt.i18nKey)}
              </option>
            ))}
          </Select>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="report-reason" className="block text-xs font-medium text-ink-subtle">
            {t("report.detailsLabel")}
          </label>
          <Textarea
            id="report-reason"
            rows={3}
            required
            minLength={5}
            maxLength={2000}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder={t("report.detailsPlaceholder")}
          />
        </div>

        <div className="flex items-center justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>
            {t("common.cancel")}
          </Button>
          <Button type="submit" disabled={submitting || reason.trim().length < 5}>
            {submitting ? t("privacy.submitting") : t("report.submitBtn")}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
