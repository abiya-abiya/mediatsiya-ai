"use client";

import { ShieldCheck, Smartphone } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import useSWR from "swr";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { api, errorText } from "@/lib/api";
import { dateUz } from "@/lib/format";
import type { Me, SentCode } from "@/lib/types";

export function useMe() {
  return useSWR<Me>("/auth/me/", (p: string) => api<Me>(p));
}

/** FT-24: the two consents. AI can be withdrawn and given back at any time; the platform keeps working without it. */
export function ConsentCard() {
  const { data: me, mutate } = useMe();
  const [busy, setBusy] = useState(false);
  if (!me) return null;
  const ai = !!me.consent_ai_at;

  async function toggle() {
    setBusy(true);
    try {
      await mutate(await api<Me>("/auth/me/", { method: "PATCH", body: { consent_ai: !ai } }), { revalidate: false });
      toast.success(ai ? "AI roziligi qaytarib olindi: endi shablon javoblar ishlatiladi" : "AI ishlatilishiga rozilik berildi");
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="sheet p-5">
      <h2 className="flex items-center gap-2 font-semibold text-ink">
        <ShieldCheck className="size-5 text-accord" /> Roziliklar
      </h2>
      <ul className="mt-3 space-y-2 text-sm">
        <li className="flex items-center justify-between gap-3">
          <span className="text-ink">Shaxsiy maʼlumotlarni qayta ishlash</span>
          <span className="shrink-0 text-xs text-ink-soft">{me.consent_pd_at ? `berilgan · ${dateUz(me.consent_pd_at, false)}` : "berilmagan"}</span>
        </li>
        <li className="flex items-center justify-between gap-3">
          <span className="text-ink">
            AI yordamchi <span className="text-ink-soft">(ixtiyoriy)</span>
          </span>
          <Button size="sm" variant={ai ? "outline" : "accord"} disabled={busy} onClick={toggle}>
            {ai ? "Qaytarib olish" : "Rozilik berish"}
          </Button>
        </li>
      </ul>
      <p className="mt-2 text-xs text-ink-soft">
        {ai ? "Nizo matni AI xizmatiga yuboriladi; mediator bilan suhbatlar hech qachon yuborilmaydi." : "AI ishlatilmaydi: nizo turini oʻzingiz tanlaysiz, matnlar shablondan olinadi."}
      </p>
    </section>
  );
}

/** FT-6: the phone is confirmed with an SMS code before invitations to it are shown. Demo: the code is on screen. */
export function PhoneVerify({ onDone }: { onDone: () => void }) {
  const [sent, setSent] = useState<SentCode | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-3 space-y-3">
      {!sent ? (
        <Button variant="outline" disabled={busy} onClick={() => void run(async () => setSent(await api<SentCode>("/auth/phone/send-code/", { body: {} })))}>
          <Smartphone className="size-4" /> SMS kod olish
        </Button>
      ) : (
        <form
          className="space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            void run(async () => {
              await api("/auth/phone/verify/", { body: { code } });
              toast.success("Telefon tasdiqlandi");
              onDone();
            });
          }}
        >
          <p className="text-sm text-ink-soft">
            Kod {sent.sent_to} raqamiga yuborildi.{" "}
            <span className="rounded bg-warn-tint px-1.5 py-0.5 text-ink">
              Demo kod: <b className="font-mono tracking-widest">{sent.demo_code}</b>
            </span>
          </p>
          <div className="flex flex-wrap gap-2">
            <Input
              inputMode="numeric"
              autoComplete="one-time-code"
              aria-label="SMS kod"
              placeholder="000000"
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
              className="h-11 w-36 text-center font-mono text-lg tracking-[0.25em]"
            />
            <Button type="submit" variant="accord" disabled={busy || code.length !== 6}>
              Tasdiqlash
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}
