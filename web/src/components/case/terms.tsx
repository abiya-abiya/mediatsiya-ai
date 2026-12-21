"use client";

import { CheckCircle2, Clock, FileCheck2, Hourglass } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { PaymentCard } from "@/components/case/payment";
import { ProcedureDoc } from "@/components/case/procedure";
import { Button } from "@/components/ui/button";
import { api, errorText } from "@/lib/api";
import { som } from "@/lib/format";
import { base, type RoomTarget } from "@/lib/rooms";
import type { Payment, Procedure, Quote, RoomParty } from "@/lib/types";

export const MODE_LABEL: Record<Quote["meeting_mode"], string> = { online: "Onlayn", ofis: "Mediator ofisida", aralash: "Onlayn yoki ofisda" };
export const SIGNING_LABEL: Record<Quote["signing"], string> = {
  birga: "Ofisda birga, qogʻozda",
  alohida: "Har kim PDF nusxani alohida imzolaydi",
};

/** The mediator's terms at a glance: price, each share, meeting form, how the agreement is signed. */
export function QuoteFacts({ q, party }: { q: Quote; party?: RoomParty }) {
  const rows: [string, string][] = [
    ["Mediator haqi", q.fee_uzs ? som(q.fee_uzs) : "Tekin (28-modda)"],
    ...(q.fee_uzs
      ? ([
          [party === "respondent" ? "Murojaatchi ulushi" : party ? "Sizning ulushingiz" : "Murojaatchi ulushi", som(q.claimant_share_uzs)],
          [party === "respondent" ? "Sizning ulushingiz" : "Ikkinchi tomon ulushi", som(q.respondent_share_uzs)],
        ] as [string, string][])
      : []),
    ["Uchrashuvlar", MODE_LABEL[q.meeting_mode]],
    ["Kelishuvni imzolash", SIGNING_LABEL[q.signing]],
  ];
  return (
    <dl className="grid gap-2 text-sm sm:grid-cols-2">
      {rows.map(([k, v]) => (
        <div key={k} className="rounded-xl bg-muted px-3.5 py-2.5">
          <dt className="text-xs text-ink-soft">{k}</dt>
          <dd className="font-semibold text-ink tabular">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

/**
 * Art. 19, 20, 28: a party reads the procedure agreement with the mediator's terms, accepts it, then pays its share.
 * The mediation (and its 30 days) starts when both did; a free mediation starts on the second acceptance.
 */
export function TermsStep({
  quote,
  procedure,
  payment,
  party,
  target,
  mediatorName,
  onChange,
}: {
  quote: Quote;
  procedure: Procedure | null;
  payment: Payment | null;
  party: RoomParty;
  target: RoomTarget;
  mediatorName: string;
  onChange: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const other: RoomParty = party === "claimant" ? "respondent" : "claimant";
  const accepted = !!quote[`${party}_accepted_at`];
  const otherAccepted = !!quote[`${other}_accepted_at`];
  const paid = !!payment?.[`${party}_paid_at`];

  async function accept() {
    setBusy(true);
    try {
      await api(`${base(target)}procedure/`, { body: {} });
      toast.success(quote.fee_uzs ? "Shartlar qabul qilindi. Endi ulushingizni toʻlang" : "Shartlar qabul qilindi");
      onChange();
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="space-y-4">
      <div className="sheet p-5">
        <h2 className="flex items-center gap-2 text-lg font-semibold text-ink">
          <FileCheck2 className="size-5 text-accord" /> Mediator shartlari
        </h2>
        <p className="mt-1 text-sm text-ink-soft">
          {mediatorName} ishni oldi va shu ish uchun shartlarini aytdi. Ikkala taraf tartib-taomil kelishuvini qabul qilib
          {quote.fee_uzs ? ", oʻz ulushini toʻlagach" : "gach"} mediatsiya boshlanadi va 30 kunlik muddat hisoblanadi (19, 23-moddalar).
        </p>
        <div className="mt-4">
          <QuoteFacts q={quote} party={party} />
        </div>
        <ul className="mt-4 grid gap-1.5 text-sm">
          <Step done={accepted} label="Siz shartlarni qabul qildingiz" />
          {quote.fee_uzs > 0 && <Step done={paid} label="Siz ulushingizni toʻladingiz" />}
          <Step done={otherAccepted} label={`${party === "claimant" ? "Ikkinchi tomon" : "Murojaatchi"} shartlarni qabul qildi`} />
        </ul>
      </div>

      {procedure && <ProcedureDoc p={procedure} open={!accepted} />}

      {!accepted ? (
        <div className="space-y-2">
          <Button size="lg" variant="accord" disabled={busy} onClick={accept} className="w-full sm:w-auto">
            <CheckCircle2 className="size-5" /> Tartib-taomil kelishuvini qabul qilaman
          </Button>
          <p className="text-xs leading-relaxed text-ink-soft">
            Haq jarayon uchun toʻlanadi: kelishuvga erishilmasa yoki mediatordan voz kechsangiz ham qaytmaydi. Pul faqat mediator ishdan bosh tortsa toʻliq
            qaytadi (28-modda). Ikkinchi ulush 7 kun ichida toʻlanmasa, kelishuv tuzilmagan hisoblanadi va toʻlangan ulush qaytariladi.
          </p>
        </div>
      ) : payment && !paid ? (
        <PaymentCard payment={payment} party={party} target={target} onPaid={onChange} />
      ) : (
        <p className="flex items-center gap-2 rounded-xl bg-warn-tint px-4 py-3 text-sm font-medium text-[#7a4f12]">
          <Hourglass className="size-4 shrink-0" /> Ikkinchi taraf kutilmoqda. U ham qabul qilib{quote.fee_uzs ? ", toʻlagach" : "gach"} mediatsiya boshlanadi.
        </p>
      )}
    </section>
  );
}

function Step({ done, label }: { done: boolean; label: string }) {
  return (
    <li className={`flex items-center gap-2 ${done ? "text-ink" : "text-ink-soft"}`}>
      {done ? <CheckCircle2 className="size-4 text-accord" /> : <Clock className="size-4" />} {label}
    </li>
  );
}
