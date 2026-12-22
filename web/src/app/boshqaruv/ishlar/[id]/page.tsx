"use client";

import { FileCheck2, Lock, Paperclip } from "lucide-react";
import { use } from "react";
import useSWR from "swr";
import { AdminShell, BackButton, Fact, Loading, PAYOUT_REASON, Pill } from "@/components/admin/kit";
import { StatusBadge } from "@/components/brand/bits";
import { MODE_LABEL, SIGNING_LABEL } from "@/components/case/terms";
import { api } from "@/lib/api";
import { dateUz, som } from "@/lib/format";
import { DISPUTE_LABEL, REGION_LABEL } from "@/lib/labels";
import type { AdminCaseDetail } from "@/lib/types";

export default function AdminCasePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return (
    <AdminShell>
      <CaseView id={id} />
    </AdminShell>
  );
}

function CaseView({ id }: { id: string }) {
  const { data: c, error } = useSWR<AdminCaseDetail>(`/admin/cases/${id}/`, (p: string) => api<AdminCaseDetail>(p));
  if (error) return <p className="sheet p-6 text-ink-soft">Ish topilmadi.</p>;
  if (!c) return <Loading />;
  const pay = c.payment;
  return (
    <div>
      <BackButton fallback="/boshqaruv/ishlar" />
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <span className="font-mono text-sm text-ink-soft">{c.code}</span>
        <StatusBadge status={c.status} />
      </div>
      <h1 className="mt-1 text-[2rem] leading-tight font-semibold text-ink">
        {DISPUTE_LABEL[c.dispute_type]}
        {c.amount_uzs ? <span className="text-ink-soft"> · {som(c.amount_uzs)}</span> : null}
      </h1>
      <p className="mt-1 text-ink-soft">
        {REGION_LABEL[c.region]} · {dateUz(c.created_at, false)} da yaratilgan
      </p>

      <div className="mt-6 grid items-start gap-6 lg:grid-cols-[1fr_340px]">
        <div className="space-y-6">
          <section className="sheet p-5">
            <h2 className="font-semibold text-ink">Nizo</h2>
            <p className="mt-2 leading-relaxed whitespace-pre-line text-ink">{c.description}</p>
            <dl className="mt-4 grid gap-x-6 gap-y-3 border-t border-rule pt-4 text-sm sm:grid-cols-2">
              <Fact label="Murojaatchi">{c.claimant}</Fact>
              <Fact label="Murojaatchi telefoni">{c.claimant_phone}</Fact>
              <Fact label="Ikkinchi tomon">{c.respondent}</Fact>
              <Fact label="Ikkinchi tomon telefoni">{c.respondent_phone}</Fact>
              <Fact label="Mediator">{c.mediator || (c.proposed_mediator ? `${c.proposed_mediator} (taklif qilingan)` : "")}</Fact>
              <Fact label="Mediatsiya muddati">{c.procedure_deadline && dateUz(c.procedure_deadline, false)}</Fact>
            </dl>
            {c.represented && <p className="mt-3 text-xs text-ink-soft">Murojaat vakil orqali berilgan (10, 11-moddalar).</p>}
            {c.termination_reason && (
              <p className="mt-3 rounded-xl bg-muted px-4 py-3 text-sm text-ink">
                <b>Tugatish sababi:</b> {c.termination_reason}
              </p>
            )}
          </section>

          <section className="sheet p-5">
            <h2 className="font-semibold text-ink">Tarix</h2>
            <ol className="mt-3 space-y-0">
              {c.events.map((e, i) => (
                <li key={i} className="relative flex gap-3 pb-4 pl-1 last:pb-0">
                  <span className="relative z-10 mt-1.5 size-2.5 shrink-0 rounded-full bg-accord ring-4 ring-white" />
                  {i < c.events.length - 1 && <span className="absolute top-3 left-[9px] h-full w-px bg-rule" aria-hidden />}
                  <span className="min-w-0">
                    <span className="block text-sm text-ink">{e.label}</span>
                    <span className="block text-xs text-ink-soft tabular">{dateUz(e.at)}</span>
                  </span>
                </li>
              ))}
            </ol>
          </section>

          <p className="flex items-start gap-2 text-xs text-ink-soft">
            <Lock className="mt-0.5 size-3.5 shrink-0" />
            Taraflarning pozitsiyasi, mediator bilan yozishmalari, AI xulosa va kelishuv matni administratorga koʻrsatilmaydi (Qonun, 6, 27-moddalar).
          </p>
        </div>

        <aside className="space-y-4 lg:sticky lg:top-24">
          <section className="sheet p-5">
            <h2 className="font-semibold text-ink">Pul</h2>
            {!c.quote ? (
              <p className="mt-2 text-sm text-ink-soft">Mediator hali narx aytmagan.</p>
            ) : (
              <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
                <Fact label="Mediator haqi">{c.quote.fee_uzs ? som(c.quote.fee_uzs) : "Tekin"}</Fact>
                <Fact label="Uchrashuvlar">{MODE_LABEL[c.quote.meeting_mode]}</Fact>
                <Fact label="Murojaatchi ulushi">
                  {som(c.quote.claimant_share_uzs)}
                  <PaidMark at={pay?.claimant_paid_at} />
                </Fact>
                <Fact label="Ikkinchi tomon ulushi">
                  {som(c.quote.respondent_share_uzs)}
                  <PaidMark at={pay?.respondent_paid_at} />
                </Fact>
                <div className="col-span-2">
                  <Fact label="Imzolash">{SIGNING_LABEL[c.quote.signing]}</Fact>
                </div>
              </dl>
            )}
            {c.held_uzs > 0 && (
              <p className="mt-4 rounded-xl bg-warn-tint px-3 py-2 text-sm text-[#7a4f12]">
                Escrow hisobida: <b className="tabular">{som(c.held_uzs)}</b>
              </p>
            )}
            {c.payouts.map((p) => (
              <div key={p.id} className="mt-4 rounded-xl bg-muted px-3 py-2.5 text-sm">
                <p className="flex items-center justify-between gap-2">
                  <span className="text-ink">Mediatorga: {som(p.amount_uzs)}</span>
                  {p.paid_at ? <Pill tone="accord">Oʻtkazilgan</Pill> : <Pill tone="warn">Kutilmoqda</Pill>}
                </p>
                <p className="mt-1 text-xs text-ink-soft">
                  {PAYOUT_REASON[p.reason] ?? p.reason} · komissiya {som(p.commission_uzs)}
                  {p.reference && ` · ${p.reference}`}
                </p>
              </div>
            ))}
          </section>

          <section className="sheet space-y-2 p-5 text-sm">
            <h2 className="font-semibold text-ink">Hujjatlar</h2>
            <p className="flex items-center gap-2 text-ink">
              <FileCheck2 className="size-4 text-accord" />
              {c.has_agreement ? (c.agreed_at ? `Kelishuv muhrlangan · ${dateUz(c.agreed_at, false)}` : "Kelishuv loyihasi bor") : "Kelishuv hali yoʻq"}
            </p>
            <p className="flex items-center gap-2 text-ink">
              <Paperclip className="size-4 text-ink-soft" /> {c.documents} ta yuklangan fayl
            </p>
          </section>
        </aside>
      </div>
    </div>
  );
}

function PaidMark({ at }: { at?: string | null }) {
  return <span className={at ? "ml-1.5 text-xs text-accord" : "ml-1.5 text-xs text-ink-soft"}>{at ? "· toʻlangan" : "· toʻlanmagan"}</span>;
}
