"use client";

import { ArrowRight, BadgeCheck, Banknote, Landmark, Scale, UserPlus, Users } from "lucide-react";
import Link from "next/link";
import useSWR from "swr";
import { cn } from "cn";
import { AdminShell, Loading, PageHead } from "@/components/admin/kit";
import { api } from "@/lib/api";
import { dateUz, som } from "@/lib/format";
import { REGION_LABEL, STATUS_LABEL } from "@/lib/labels";
import type { AdminOverview, CaseStatus } from "@/lib/types";

export default function AdminHome() {
  return (
    <AdminShell>
      <Overview />
    </AdminShell>
  );
}

// the order a case moves through, so the bar reads left to right like the process
const FLOW: CaseStatus[] = ["new", "invited", "accepted", "scheduled", "agreed", "closed", "declined", "terminated"];
const BAR: Record<CaseStatus, string> = {
  new: "bg-ink/35",
  invited: "bg-warn",
  accepted: "bg-court",
  scheduled: "bg-seal",
  agreed: "bg-accord",
  closed: "bg-accord-strong",
  declined: "bg-stop",
  terminated: "bg-ink-soft/60",
};

function Overview() {
  const { data } = useSWR<AdminOverview>("/admin/overview/", (p: string) => api<AdminOverview>(p), { refreshInterval: 20000 });
  return (
    <div>
      <PageHead
        back={false}
        title="Umumiy koʻrinish"
      >
        Platformadagi ishlar, mediator arizalari va pul oqimi bir joyda. Taraflarning maxfiy yozishmalari va pozitsiyalari bu yerda koʻrinmaydi (27-modda).
      </PageHead>

      {!data ? (
        <Loading />
      ) : (
        <div className="space-y-6">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Kpi icon={Scale} label="Faol mediatsiyalar" value={String(data.cases.by_status.scheduled ?? 0)} hint={`Jami ${data.cases.total} ta ish`} href="/boshqaruv/ishlar?status=scheduled" />
            <Kpi
              icon={UserPlus}
              label="Mediator arizalari"
              value={String(data.mediators.pending)}
              hint={`Katalogda ${data.mediators.approved} ta mediator`}
              href="/boshqaruv/arizalar"
              alert={data.mediators.pending > 0}
            />
            <Kpi
              icon={Banknote}
              label="Mediatorlarga toʻlanishi kerak"
              value={som(data.money.payouts_due_uzs)}
              hint={`${data.money.payouts_due} ta oʻtkazma`}
              href="/boshqaruv/tolovlar"
              alert={data.money.payouts_due > 0}
            />
            <Kpi icon={Landmark} label="Platforma daromadi" value={som(data.money.commission_uzs)} hint={`Escrow hisobida: ${som(data.money.held_uzs)}`} />
          </div>

          <div className="grid items-start gap-6 lg:grid-cols-[1fr_340px]">
            <section className="sheet p-5">
              <h2 className="font-semibold text-ink">Ishlar holati boʻyicha</h2>
              <div className="mt-4 flex h-3 overflow-hidden rounded-full bg-muted" aria-hidden>
                {FLOW.map((s) => {
                  const n = data.cases.by_status[s] ?? 0;
                  return n ? <span key={s} className={BAR[s]} style={{ width: `${(n / data.cases.total) * 100}%` }} /> : null;
                })}
              </div>
              <ul className="mt-4 grid gap-1 sm:grid-cols-2">
                {FLOW.map((s) => (
                  <li key={s}>
                    <Link href={`/boshqaruv/ishlar?status=${s}`} className="flex items-center gap-2.5 rounded-lg px-2 py-1.5 text-sm hover:bg-ink-wash">
                      <span className={cn("size-2.5 shrink-0 rounded-full", BAR[s])} />
                      <span className="flex-1 text-ink">{STATUS_LABEL[s]}</span>
                      <span className="font-semibold text-ink tabular">{data.cases.by_status[s] ?? 0}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>

            <section className="sheet p-5">
              <h2 className="flex items-center gap-2 font-semibold text-ink">
                <BadgeCheck className="size-5 text-accord" /> Tekshiruv kutmoqda
              </h2>
              {data.applications.length === 0 ? (
                <p className="mt-3 text-sm text-ink-soft">Yangi mediator arizasi yoʻq.</p>
              ) : (
                <ul className="mt-3 divide-y divide-rule">
                  {data.applications.map((a) => (
                    <li key={a.id}>
                      <Link href={`/boshqaruv/arizalar?open=${a.id}`} className="flex items-center gap-3 py-2.5 text-sm hover:text-accord">
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-semibold text-ink">{a.name}</span>
                          <span className="text-xs text-ink-soft">
                            {a.registry_no} · {REGION_LABEL[a.region]}
                          </span>
                        </span>
                        <ArrowRight className="size-4 shrink-0 text-ink-soft" />
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
              <Link href="/boshqaruv/foydalanuvchilar" className="mt-3 flex items-center gap-2 border-t border-rule pt-3 text-sm text-ink-soft hover:text-ink">
                <Users className="size-4" /> {data.users} ta foydalanuvchi
              </Link>
            </section>
          </div>

          <section className="sheet p-5">
            <h2 className="font-semibold text-ink">Soʻnggi voqealar</h2>
            <ol className="mt-3 divide-y divide-rule">
              {data.recent.map((e, i) => (
                <li key={`${e.case_id}-${i}`}>
                  <Link href={`/boshqaruv/ishlar/${e.case_id}`} className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 py-2.5 text-sm hover:text-accord">
                    <span className="w-32 shrink-0 text-xs text-ink-soft tabular">{dateUz(e.at)}</span>
                    <span className="font-mono text-xs text-ink-soft">{e.code}</span>
                    <span className="min-w-0 flex-1 text-ink">{e.label}</span>
                  </Link>
                </li>
              ))}
            </ol>
          </section>
        </div>
      )}
    </div>
  );
}

function Kpi({ icon: Icon, label, value, hint, href, alert }: { icon: typeof Scale; label: string; value: string; hint: string; href?: string; alert?: boolean }) {
  const body = (
    <>
      <span className="flex items-center justify-between">
        <span className={cn("grid size-9 place-items-center rounded-xl", alert ? "bg-warn-tint text-[#7a4f12]" : "bg-accord-tint text-accord-strong")}>
          <Icon className="size-[18px]" />
        </span>
        {href && <ArrowRight className="size-4 text-ink-soft transition-transform group-hover:translate-x-0.5" />}
      </span>
      <span className="mt-3 block text-sm text-ink-soft">{label}</span>
      <span className="mt-0.5 block font-display text-2xl font-semibold whitespace-nowrap text-ink tabular">{value}</span>
      <span className="mt-1 block text-xs text-ink-soft">{hint}</span>
    </>
  );
  return href ? (
    <Link href={href} className="sheet group block p-5 transition-shadow hover:shadow-md">
      {body}
    </Link>
  ) : (
    <div className="sheet p-5">{body}</div>
  );
}
