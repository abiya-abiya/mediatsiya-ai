"use client";

import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import useSWR from "swr";
import { AdminShell, Chips, Empty, Loading, PageHead, Pager, PAYOUT_REASON, Pill, usePaged } from "@/components/admin/kit";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { api, errorText } from "@/lib/api";
import { dateUz, som } from "@/lib/format";
import type { AdminOverview, AdminPayout } from "@/lib/types";

export default function PayoutsPage() {
  return (
    <AdminShell>
      <Payouts />
    </AdminShell>
  );
}

type Show = "due" | "paid" | "all";

function Payouts() {
  const [show, setShow] = useState<Show>("due");
  const [page, setPage] = useState(1);
  const { data, mutate } = usePaged<AdminPayout>("/admin/payouts/", { status: show === "all" ? "" : show, page });
  const { data: overview, mutate: refreshOverview } = useSWR<AdminOverview>("/admin/overview/", (p: string) => api<AdminOverview>(p));
  const [paying, setPaying] = useState<AdminPayout | null>(null);

  return (
    <div>
      <PageHead title="Mediatorlarga toʻlovlar">
        Mediatsiya tugagach taraflar toʻlagan pul 10 % komissiya ushlanib mediatorga oʻtadi (28-modda). Bank orqali oʻtkazib, toʻlov topshirigʻi raqamini shu yerda
        yozing.
      </PageHead>

      {overview && (
        <div className="mb-5 grid gap-3 lg:grid-cols-3">
          <Sum label="Toʻlanishi kerak" value={som(overview.money.payouts_due_uzs)} hint={`${overview.money.payouts_due} ta oʻtkazma`} warn={overview.money.payouts_due > 0} />
          <Sum label="Escrow hisobida" value={som(overview.money.held_uzs)} hint="davom etayotgan mediatsiyalar" />
          <Sum label="Platforma komissiyasi" value={som(overview.money.commission_uzs)} hint="jami ushlab qolingan" />
        </div>
      )}

      <Chips
        label="Holat"
        value={show}
        onChange={(v) => {
          setShow(v);
          setPage(1);
        }}
        options={[
          { v: "due", label: "Toʻlanishi kerak", n: overview?.money.payouts_due },
          { v: "paid", label: "Oʻtkazilgan" },
          { v: "all", label: "Hammasi" },
        ]}
      />

      <div className="mt-4">
        {!data ? (
          <Loading />
        ) : data.results.length === 0 ? (
          <Empty>{show === "due" ? "Hammasi toʻlangan: kutilayotgan oʻtkazma yoʻq." : "Hech narsa yoʻq."}</Empty>
        ) : (
          <div className="sheet overflow-x-auto p-0">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead className="border-b border-rule text-xs text-ink-soft">
                <tr>
                  <th className="px-4 py-3 font-medium">Mediator</th>
                  <th className="px-4 py-3 font-medium">Ish</th>
                  <th className="px-4 py-3 text-right font-medium">Mediatorga</th>
                  <th className="px-4 py-3 text-right font-medium">Komissiya</th>
                  <th className="px-4 py-3 font-medium">Holat</th>
                  <th className="px-4 py-3" />
                </tr>
              </thead>
              <tbody className="divide-y divide-rule">
                {data.results.map((p) => (
                  <tr key={p.id}>
                    <td className="px-4 py-3">
                      <span className="block font-semibold text-ink">{p.mediator}</span>
                      <span className="block text-xs text-ink-soft">{p.mediator_phone}</span>
                    </td>
                    <td className="px-4 py-3">
                      <Link href={`/boshqaruv/ishlar/${p.case_id}`} className="font-mono text-xs text-accord hover:underline">
                        {p.code}
                      </Link>
                      <span className="block text-xs text-ink-soft">
                        {PAYOUT_REASON[p.reason] ?? p.reason} · {dateUz(p.at, false)}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right font-semibold whitespace-nowrap text-ink tabular">{som(p.amount_uzs)}</td>
                    <td className="px-4 py-3 text-right whitespace-nowrap text-ink-soft tabular">{som(p.commission_uzs)}</td>
                    <td className="px-4 py-3">
                      {p.paid_at ? (
                        <>
                          <Pill tone="accord">Oʻtkazilgan</Pill>
                          <span className="mt-1 block text-xs text-ink-soft">
                            {p.reference} · {dateUz(p.paid_at, false)}
                          </span>
                        </>
                      ) : (
                        <Pill tone="warn">Kutilmoqda</Pill>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {!p.paid_at && (
                        <Button size="sm" variant="accord" onClick={() => setPaying(p)}>
                          Toʻlandi
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {data && <Pager page={data.page} pages={data.pages} count={data.count} onPage={setPage} />}
      </div>

      <MarkPaid
        payout={paying}
        onClose={() => setPaying(null)}
        onDone={() => {
          setPaying(null);
          void mutate();
          void refreshOverview();
        }}
      />
    </div>
  );
}

function MarkPaid({ payout, onClose, onDone }: { payout: AdminPayout | null; onClose: () => void; onDone: () => void }) {
  const [ref, setRef] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <Dialog open={!!payout} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        {payout && (
          <form
            className="grid gap-4"
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              try {
                await api(`/admin/payouts/${payout.id}/`, { body: { reference: ref } });
                toast.success(`${payout.mediator}ga oʻtkazma belgilandi`);
                setRef("");
                onDone();
              } catch (err) {
                toast.error(errorText(err));
              } finally {
                setBusy(false);
              }
            }}
          >
            <DialogHeader>
              <DialogTitle className="text-ink">Oʻtkazmani belgilash</DialogTitle>
              <DialogDescription>
                {payout.mediator} · {payout.code} · <b className="text-ink">{som(payout.amount_uzs)}</b>. Avval bank orqali oʻtkazing, keyin toʻlov topshirigʻi raqamini
                yozing.
              </DialogDescription>
            </DialogHeader>
            <label className="grid gap-1.5 text-sm font-medium text-ink">
              Toʻlov topshirigʻi raqami
              <Input value={ref} onChange={(e) => setRef(e.target.value)} placeholder="Masalan: PT-000123" maxLength={60} autoFocus />
            </label>
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={onClose}>
                Bekor qilish
              </Button>
              <Button type="submit" variant="accord" disabled={busy || !ref.trim()}>
                Toʻlandi deb belgilash
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

function Sum({ label, value, hint, warn }: { label: string; value: string; hint: string; warn?: boolean }) {
  return (
    <div className={warn ? "rounded-2xl bg-warn-tint p-4" : "sheet p-4"}>
      <p className={warn ? "text-sm text-[#7a4f12]" : "text-sm text-ink-soft"}>{label}</p>
      <p className="mt-0.5 font-display text-2xl font-semibold whitespace-nowrap text-ink tabular">{value}</p>
      <p className="text-xs text-ink-soft">{hint}</p>
    </div>
  );
}
