"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { AdminShell, Empty, Loading, PageHead, Pager, SearchBox, Select, useDebounced, usePaged } from "@/components/admin/kit";
import { StatusBadge } from "@/components/brand/bits";
import { dateUz, som } from "@/lib/format";
import { DISPUTE_LABEL, DISPUTE_TYPES, REGION_LABEL, REGIONS, STATUS_LABEL } from "@/lib/labels";
import type { AdminCase, CaseStatus } from "@/lib/types";

export default function CasesPage() {
  return (
    <AdminShell>
      <Cases />
    </AdminShell>
  );
}

const STATUSES = Object.keys(STATUS_LABEL) as CaseStatus[];

function Cases() {
  const params = useSearchParams();
  const router = useRouter();
  const [q, setQ] = useState("");
  const query = useDebounced(q);
  // filters live in the URL, so the overview can link to "faol ishlar" and Back returns to the same list
  const status = params.get("status") ?? "";
  const type = params.get("type") ?? "";
  const region = params.get("region") ?? "";
  const page = Number(params.get("page") ?? 1);
  const { data } = usePaged<AdminCase>("/admin/cases/", { status, type, region, q: query, page });

  function set(key: string, value: string) {
    const next = new URLSearchParams(params.toString());
    if (value) next.set(key, value);
    else next.delete(key);
    if (key !== "page") next.delete("page");
    router.replace(`/boshqaruv/ishlar${next.size ? `?${next}` : ""}`, { scroll: false });
  }

  return (
    <div>
      <PageHead title="Ishlar">Barcha murojaatlar. Ishni ochsangiz, holati, pul harakati va tarixi koʻrinadi; taraflarning pozitsiyasi va yozishmalari koʻrinmaydi.</PageHead>

      <div className="flex flex-wrap items-center gap-2">
        <Select label="Holat" value={status} onChange={(v) => set("status", v)} options={STATUSES.map((s) => ({ v: s, label: STATUS_LABEL[s] }))} />
        <Select label="Nizo turi" value={type} onChange={(v) => set("type", v)} options={DISPUTE_TYPES.map((t) => ({ v: t, label: DISPUTE_LABEL[t] }))} />
        <Select label="Hudud" value={region} onChange={(v) => set("region", v)} options={REGIONS.map((r) => ({ v: r, label: REGION_LABEL[r] }))} />
        <div className="w-full sm:ml-auto sm:w-auto">
          <SearchBox
            value={q}
            onChange={(v) => {
              setQ(v);
              if (page > 1) set("page", "");
            }}
            placeholder="Raqam, taraf yoki mediator"
          />
        </div>
      </div>

      <div className="mt-4">
        {!data ? (
          <Loading />
        ) : data.results.length === 0 ? (
          <Empty>Bu filtr boʻyicha ish topilmadi.</Empty>
        ) : (
          <div className="sheet overflow-x-auto p-0">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead className="border-b border-rule text-xs text-ink-soft">
                <tr>
                  <th className="px-4 py-3 font-medium">Ish</th>
                  <th className="px-4 py-3 font-medium">Holat</th>
                  <th className="px-4 py-3 font-medium">Taraflar</th>
                  <th className="px-4 py-3 font-medium">Mediator</th>
                  <th className="px-4 py-3 text-right font-medium">Summa</th>
                  <th className="px-4 py-3 text-right font-medium">Yangilangan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-rule">
                {data.results.map((c) => (
                  <tr key={c.id} className="group cursor-pointer transition-colors hover:bg-ink-wash/60" onClick={() => router.push(`/boshqaruv/ishlar/${c.id}`)}>
                    <td className="px-4 py-3">
                      <Link href={`/boshqaruv/ishlar/${c.id}`} className="font-mono text-xs text-ink-soft group-hover:text-accord" onClick={(e) => e.stopPropagation()}>
                        {c.code}
                      </Link>
                      <span className="block font-semibold text-ink">{DISPUTE_LABEL[c.dispute_type]}</span>
                      <span className="block text-xs text-ink-soft">{REGION_LABEL[c.region]}</span>
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={c.status} className="px-2 py-0.5 whitespace-nowrap" />
                    </td>
                    <td className="max-w-56 px-4 py-3">
                      <span className="block truncate text-ink">{c.claimant}</span>
                      <span className="block truncate text-ink-soft">↔ {c.respondent || "—"}</span>
                    </td>
                    <td className="px-4 py-3 text-ink">{c.mediator || <span className="text-ink-soft">—</span>}</td>
                    <td className="px-4 py-3 text-right whitespace-nowrap text-ink tabular">{c.amount_uzs ? som(c.amount_uzs) : "—"}</td>
                    <td className="px-4 py-3 text-right text-xs whitespace-nowrap text-ink-soft tabular">{dateUz(c.updated_at, false)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {data && <Pager page={data.page} pages={data.pages} count={data.count} onPage={(p) => set("page", String(p))} />}
      </div>
    </div>
  );
}
