import { ArrowRight, CircleCheck, Hourglass } from "lucide-react";
import { cn } from "cn";
import type { Case } from "@/lib/types";

// shortcut: reads `signatories`, which keeps an approval after the mediator edits the text; use the room's `approvals[party].current` once the list endpoint carries it.
/** What the case waits for now: the viewer's own move ("act"), the other side's ("wait"), or nothing ("done"). */
export type Step = { kind: "act" | "wait" | "done"; label: string };

export function claimantStep(c: Case): Step {
  const q = c.quote;
  switch (c.status) {
    case "new":
      return { kind: "act", label: "Ikkinchi tomonga taklif yuboring" };
    case "invited":
      return { kind: "wait", label: "Ikkinchi tomon javobi kutilmoqda" };
    case "declined":
      return { kind: "done", label: "Ikkinchi tomon mediatsiyani rad etdi" };
    case "accepted":
      if (!c.mediator && !c.proposed_mediator) return { kind: "act", label: "Mediator tanlang" };
      if (!c.mediator) return { kind: "wait", label: "Ikkinchi tomon mediatorni tasdiqlashi kutilmoqda" };
      if (!q) return { kind: "wait", label: "Mediator narx va shartlarni aytishi kutilmoqda" };
      if (!q.claimant_accepted_at) return { kind: "act", label: "Mediator shartlarini koʻrib, qabul qiling" };
      if (q.fee_uzs && !c.payment?.claimant_paid_at) return { kind: "act", label: "Ulushingizni toʻlang" };
      return { kind: "wait", label: "Ikkinchi tomon qabuli va toʻlovi kutilmoqda" };
    case "scheduled":
      if (c.extension_requested_by === "respondent") return { kind: "act", label: "Muddatni uzaytirish soʻroviga javob bering" };
      if (c.agreement && !c.signatories.claimant) return { kind: "act", label: "Kelishuv loyihasini koʻrib, tasdiqlang" };
      if (c.agreement && !c.signatories.respondent) return { kind: "wait", label: "Ikkinchi tomon kelishuvni tasdiqlashi kutilmoqda" };
      if (c.agreement) return { kind: "wait", label: "Mediator imzolangan nusxani yuklashi kutilmoqda" };
      return { kind: "wait", label: "Mediatsiya davom etmoqda" };
    case "agreed":
      return c.review ? { kind: "done", label: "Kelishuv tuzildi" } : { kind: "act", label: "Kelishuv tuzildi: mediatorni baholang" };
    case "closed":
      return { kind: "done", label: "Ish yopildi" };
    case "terminated":
      return { kind: "done", label: "Mediatsiya tugatildi" };
  }
}

export function mediatorStep(c: Case): Step {
  const q = c.quote;
  switch (c.status) {
    case "accepted":
      if (!q) return { kind: "act", label: "Narx va shartlarni ayting yoki ishni rad eting" };
      return { kind: "wait", label: "Taraflar shartlarni qabul qilib, toʻlashi kutilmoqda" };
    case "scheduled":
      if (!c.agreement) return { kind: "wait", label: "Mediatsiya davom etmoqda" };
      if (!c.signatories.claimant || !c.signatories.respondent) return { kind: "wait", label: "Taraflar kelishuvni tasdiqlashi kutilmoqda" };
      return { kind: "act", label: "Imzolangan nusxani yuklab, kelishuvni muhrlang" };
    case "agreed":
    case "closed":
      return { kind: "done", label: "Kelishuv tuzildi" };
    default:
      return { kind: "done", label: "Mediatsiya tugatildi" };
  }
}

export function StepLine({ step, className }: { step: Step; className?: string }) {
  const Icon = step.kind === "act" ? ArrowRight : step.kind === "wait" ? Hourglass : CircleCheck;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-sm font-semibold",
        step.kind === "act" ? "bg-accord-tint text-accord-strong" : step.kind === "wait" ? "bg-muted text-ink-soft" : "text-ink-soft",
        className,
      )}
    >
      <Icon className="size-4 shrink-0" />
      {step.label}
    </span>
  );
}
