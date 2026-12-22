"use client";

import { ChevronRight } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import useSWR from "swr";
import { AdminShell, Chips, Empty, Fact, Loading, PageHead, Pager, Pill, SearchBox, useDebounced, usePaged } from "@/components/admin/kit";
import { Avatar } from "@/components/brand/bits";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { api, errorText } from "@/lib/api";
import { dateUz, dmy, som } from "@/lib/format";
import { AREA_LABEL, LANG_LABEL, REGION_LABEL } from "@/lib/labels";
import type { AdminMediator, AdminOverview, MediatorStatus } from "@/lib/types";

export default function ApplicationsPage() {
  return (
    <AdminShell>
      <Applications />
    </AdminShell>
  );
}

const STATUS: Record<MediatorStatus, { label: string; tone: "warn" | "accord" | "stop" | "muted" }> = {
  pending: { label: "Tekshiruvda", tone: "warn" },
  approved: { label: "Tasdiqlangan", tone: "accord" },
  rejected: { label: "Rad etilgan", tone: "stop" },
  removed: { label: "Reyestrdan chiqarilgan", tone: "muted" },
};

function Applications() {
  const params = useSearchParams();
  const router = useRouter();
  const [status, setStatus] = useState<MediatorStatus>("pending");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const query = useDebounced(q);
  const { data, mutate } = usePaged<AdminMediator>("/admin/mediators/", { status, q: query, page });
  const { data: overview, mutate: refreshOverview } = useSWR<AdminOverview>("/admin/overview/", (p: string) => api<AdminOverview>(p));
  const [picked, setPicked] = useState<AdminMediator | null>(null);
  const openId = params.get("open");
  const shown = picked ?? data?.results.find((m) => m.id === openId) ?? null;

  function close() {
    setPicked(null);
    if (openId) router.replace("/boshqaruv/arizalar");
  }

  return (
    <div>
      <PageHead title="Mediatorlar">
        Reyestrga kirish arizalari va katalogdagi mediatorlar. Arizachi tasdiqlangach katalogda koʻrinadi va unga ish taklif qilish mumkin boʻladi (12-modda talablari).
      </PageHead>

      <div className="flex flex-wrap items-center gap-3">
        <Chips
          label="Holat"
          value={status}
          onChange={(v) => {
            setStatus(v);
            setPage(1);
          }}
          options={[
            { v: "pending", label: "Tekshiruvda", n: overview?.mediators.pending },
            { v: "approved", label: "Tasdiqlangan", n: overview?.mediators.approved },
            { v: "rejected", label: "Rad etilgan" },
            { v: "removed", label: "Chiqarilgan" },
          ]}
        />
        <div className="ml-auto w-full sm:w-auto">
          <SearchBox
            value={q}
            onChange={(v) => {
              setQ(v);
              setPage(1);
            }}
            placeholder="Ism, reyestr raqami yoki telefon"
          />
        </div>
      </div>

      <div className="mt-4">
        {!data ? (
          <Loading />
        ) : data.results.length === 0 ? (
          <Empty>{status === "pending" ? "Tekshiruv kutayotgan ariza yoʻq." : "Hech narsa topilmadi."}</Empty>
        ) : (
          <ul className="sheet divide-y divide-rule overflow-hidden p-0">
            {data.results.map((m) => (
              <li key={m.id}>
                <button type="button" onClick={() => setPicked(m)} className="group flex w-full items-center gap-4 px-4 py-3.5 text-left transition-colors hover:bg-ink-wash/60 sm:px-5">
                  <Avatar name={m.name} className="size-10 shrink-0 text-xs" />
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-ink">{m.name}</span>
                      <Pill tone={STATUS[m.status].tone}>{STATUS[m.status].label}</Pill>
                    </span>
                    <span className="mt-0.5 block truncate text-sm text-ink-soft">
                      {m.registry_no} · {REGION_LABEL[m.region]} · {m.areas.map((a) => AREA_LABEL[a]).join(", ")}
                    </span>
                  </span>
                  <span className="hidden text-right text-xs text-ink-soft sm:block">
                    {m.status === "approved" ? (
                      <>
                        <b className="text-ink tabular">{m.active_cases}</b> faol ish
                        <br />
                        {m.resolved} ta hal qilgan
                      </>
                    ) : m.joined ? (
                      <>
                        Ariza
                        <br />
                        {dateUz(m.joined, false)}
                      </>
                    ) : null}
                  </span>
                  <ChevronRight className="size-5 shrink-0 text-ink-soft transition-transform group-hover:translate-x-0.5" />
                </button>
              </li>
            ))}
          </ul>
        )}
        {data && <Pager page={data.page} pages={data.pages} count={data.count} onPage={setPage} />}
      </div>

      <Sheet open={!!shown} onOpenChange={(o) => !o && close()}>
        <SheetContent className="w-full overflow-y-auto data-[side=right]:w-full data-[side=right]:sm:max-w-md">
          {shown && (
            <Detail
              m={shown}
              onDone={(m) => {
                setPicked(m);
                void mutate();
                void refreshOverview();
              }}
            />
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
}

function Detail({ m, onDone }: { m: AdminMediator; onDone: (m: AdminMediator) => void }) {
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState<"reject" | "remove" | null>(null);

  async function act(action: "approve" | "reject" | "remove" | "restore") {
    setBusy(true);
    try {
      const next = await api<AdminMediator>(`/admin/mediators/${m.id}/`, { body: { action, note } });
      toast.success({ approve: "Tasdiqlandi: mediator katalogda koʻrinadi", reject: "Ariza rad etildi, sababi arizachiga koʻrsatiladi", remove: "Reyestrdan chiqarildi", restore: "Katalogga qaytarildi" }[action]);
      setAsking(null);
      setNote("");
      onDone(next);
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-5 p-5 pt-6">
      <SheetHeader className="p-0">
        <div className="flex items-center gap-3">
          <Avatar name={m.name} className="size-12 text-sm" />
          <div className="min-w-0">
            <SheetTitle className="text-lg text-ink">{m.name}</SheetTitle>
            <SheetDescription asChild>
              <div className="mt-1">
                <Pill tone={STATUS[m.status].tone}>{STATUS[m.status].label}</Pill>
              </div>
            </SheetDescription>
          </div>
        </div>
      </SheetHeader>

      {m.review_note && (m.status === "rejected" || m.status === "removed") && (
        <p className="rounded-xl bg-stop-tint px-4 py-3 text-sm text-stop">
          <b>Sabab:</b> {m.review_note}
        </p>
      )}

      <section>
        <h3 className="text-xs font-semibold tracking-[0.12em] text-ink-soft uppercase">Reyestr maʼlumotlari</h3>
        <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
          <Fact label="Reyestr raqami">{m.registry_no}</Fact>
          <Fact label="Reyestrga kiritilgan">{m.registry_date && dmy(m.registry_date)}</Fact>
          <Fact label="Oʻquv kursi hujjati">{m.certificate_no}</Fact>
          <Fact label="Hujjat sanasi">{m.certificate_date && dmy(m.certificate_date)}</Fact>
          <Fact label="Sohalar (3-modda)">{m.areas.map((a) => AREA_LABEL[a]).join(", ")}</Fact>
          <Fact label="Tillar">{m.languages.map((l) => LANG_LABEL[l]).join(", ")}</Fact>
          <Fact label="Hudud">{REGION_LABEL[m.region]}</Fact>
          <Fact label="Manzil">{m.address}</Fact>
        </dl>
      </section>

      <section>
        <h3 className="text-xs font-semibold tracking-[0.12em] text-ink-soft uppercase">Aloqa va profil</h3>
        <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
          <Fact label="Telefon">{m.phone}</Fact>
          <Fact label="Elektron pochta">{m.email}</Fact>
          <Fact label="Tajriba">{m.years ? `${m.years} yil` : ""}</Fact>
          <Fact label="Boshlangʻich narx">{som(m.price_uzs)}</Fact>
          <Fact label="Login">{m.username}</Fact>
          <Fact label="Ariza sanasi">{m.joined && dateUz(m.joined, false)}</Fact>
          {m.status === "approved" && (
            <>
              <Fact label="Faol ishlar">{String(m.active_cases)}</Fact>
              <Fact label="Hal qilgan / reyting">{`${m.resolved} ta · ${m.rating.toFixed(1)}`}</Fact>
            </>
          )}
        </dl>
        {m.bio && <p className="mt-3 rounded-xl bg-muted px-4 py-3 text-sm text-ink">{m.bio}</p>}
      </section>

      <section className="border-t border-rule pt-4">
        {asking ? (
          <div className="space-y-3">
            <label className="block text-sm font-semibold text-ink" htmlFor="note">
              {asking === "reject" ? "Rad etish sababi (arizachi koʻradi)" : "Reyestrdan chiqarish sababi"}
            </label>
            <textarea
              id="note"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              rows={3}
              maxLength={500}
              placeholder={asking === "reject" ? "Masalan: reyestr raqami Adliya vazirligi reyestrida topilmadi" : "Masalan: Adliya vazirligi qarori bilan reyestrdan chiqarilgan"}
              className="w-full resize-y rounded-xl border border-input bg-white px-3 py-2 text-sm text-ink outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
            {asking === "remove" && m.active_cases > 0 && (
              <p className="text-xs text-[#7a4f12]">{m.active_cases} ta faol ishi bor: ular davom etadi, faqat yangi ish taklif qilib boʻlmaydi.</p>
            )}
            <div className="flex gap-2">
              <Button variant="destructive" disabled={busy || (asking === "reject" && !note.trim())} onClick={() => void act(asking)}>
                {asking === "reject" ? "Rad etish" : "Chiqarish"}
              </Button>
              <Button variant="ghost" disabled={busy} onClick={() => setAsking(null)}>
                Bekor qilish
              </Button>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap gap-2">
            {(m.status === "pending" || m.status === "rejected") && (
              <Button variant="accord" disabled={busy} onClick={() => void act("approve")}>
                Tasdiqlash
              </Button>
            )}
            {m.status === "pending" && (
              <Button variant="destructive" disabled={busy} onClick={() => setAsking("reject")}>
                Rad etish
              </Button>
            )}
            {m.status === "approved" && (
              <Button variant="destructive" disabled={busy} onClick={() => setAsking("remove")}>
                Reyestrdan chiqarish
              </Button>
            )}
            {m.status === "removed" && (
              <Button variant="outline" disabled={busy} onClick={() => void act("restore")}>
                Katalogga qaytarish
              </Button>
            )}
          </div>
        )}
        {m.status === "pending" && !asking && (
          <p className="mt-3 text-xs text-ink-soft">Tasdiqlashdan oldin reyestr raqamini Adliya vazirligi reyestri bilan solishtiring.</p>
        )}
      </section>
    </div>
  );
}
