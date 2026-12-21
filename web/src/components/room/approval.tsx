"use client";

import { CheckCircle2, CircleDashed, FileSignature, MessageSquareWarning, PenLine } from "lucide-react";
import { motion } from "motion/react";
import { useState } from "react";
import { toast } from "sonner";
import { cn } from "cn";
import { EnforcementNote } from "@/components/case/agreement";
import { Button } from "@/components/ui/button";
import { errorText } from "@/lib/api";
import { PARTY_TITLE, roomApi, type RoomTarget } from "@/lib/rooms";
import type { ApprovalState, Room, RoomParty } from "@/lib/types";

export function ApprovalChip({ name, state }: { name: string; state: ApprovalState }) {
  const ok = state?.current && state.decision === "approved";
  const changes = state?.current && state.decision === "changes";
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-medium",
        ok ? "bg-accord-tint text-accord-strong" : changes ? "bg-warn-tint text-[#7a4f12]" : "bg-muted text-ink-soft",
      )}
    >
      {ok ? <CheckCircle2 className="size-4" /> : changes ? <MessageSquareWarning className="size-4" /> : <CircleDashed className="size-4" />}
      {name}: {ok ? "tasdiqladi" : changes ? "oʻzgartirish soʻradi" : "kutilmoqda"}
    </span>
  );
}

/** Mediator's view of the two approvals; sealing is allowed only when both approved the current text. */
export function ApprovalStatus({ room }: { room: Room }) {
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        {(["claimant", "respondent"] as RoomParty[]).map((p) => (
          <ApprovalChip key={p} name={room.names[p]} state={room.approvals[p]} />
        ))}
      </div>
      {(["claimant", "respondent"] as RoomParty[]).map((p) => {
        const s = room.approvals[p];
        return s?.current && s.decision === "changes" && s.comment ? (
          <p key={p} className="rounded-xl bg-warn-tint px-3 py-2 text-sm text-ink">
            <b>{room.names[p]}:</b> {s.comment}
          </p>
        ) : null;
      })}
    </div>
  );
}

/** A party reviews the draft and approves it or asks for changes. */
export function PartyApproval({ room, target, party, onChange }: { room: Room; target: RoomTarget; party: RoomParty; onChange: () => void }) {
  const [asking, setAsking] = useState(false);
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const mine = room.approvals[party];
  const agreed = room.status === "agreed" || room.status === "closed";
  // Art. 29: the agreement names each party in full (with patronymic) and gives a residence or postal address
  const behalf = party === "claimant" ? room.represented : null;
  const company = behalf?.kind === "company";
  const [fullName, setFullName] = useState(mine?.full_name || (behalf?.name ?? room.names[party]));
  const [address, setAddress] = useState(mine?.address ?? "");
  const [repName, setRepName] = useState(mine?.rep_full_name || (behalf?.representative ?? ""));
  const [repAddress, setRepAddress] = useState(mine?.rep_address ?? "");
  const threeWords = (v: string) => v.trim().split(/\s+/).length >= 3;
  const signerOk =
    (company ? fullName.trim().length >= 3 : threeWords(fullName)) &&
    address.trim().length >= 10 &&
    (!behalf || (threeWords(repName) && repAddress.trim().length >= 10));

  if (!room.agreement) {
    return (
      <div className="flex items-center gap-3 rounded-2xl border border-dashed border-rule p-6 text-ink-soft">
        <PenLine className="size-5 shrink-0" /> Mediator suhbatlardan keyin kelishuv loyihasini tayyorlaydi. U shu yerda koʻrinadi va siz tasdiqlaysiz.
      </div>
    );
  }

  async function send(decision: "approved" | "changes") {
    setBusy(true);
    try {
      await roomApi.approve(target, decision, decision === "changes" ? comment : "", decision === "approved" ? { full_name: fullName, address, ...(behalf && { rep_full_name: repName, rep_address: repAddress }) } : {});
      toast.success(decision === "approved" ? "Kelishuv tasdiqlandi" : "Izohingiz mediatorga yuborildi");
      setAsking(false);
      onChange();
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="hujjat p-5 pl-14 font-doc">
        <p className="flex items-center gap-2 font-sans text-xs font-semibold tracking-[0.12em] text-accord uppercase">
          <FileSignature className="size-4" /> {agreed ? "Muhrlangan kelishuv" : "Kelishuv loyihasi"}
        </p>
        <p className="mt-2 text-lg font-semibold text-ink">{room.agreement.title}</p>
        <ol className="mt-3 space-y-2.5">
          {room.agreement.clauses.map((c) => (
            <li key={c.title}>
              <p className="font-semibold text-ink">{c.title}</p>
              <p className="text-[1rem] leading-relaxed text-ink">{c.body}</p>
            </li>
          ))}
        </ol>
      </div>
      {agreed ? (
        <>
          <p className="rounded-xl bg-accord-tint px-4 py-3 font-medium text-accord-strong">
            Kelishuv taraflar imzosi va mediator tasdigʻi bilan muhrlandi. Imzolangan nusxa «Hujjatlar» boʻlimida.
          </p>
          <EnforcementNote />
        </>
      ) : mine?.current && mine.decision === "approved" ? (
        <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="flex items-center gap-2 rounded-xl bg-accord-tint px-4 py-3 font-medium text-accord-strong">
          <CheckCircle2 className="size-5" /> Siz tasdiqladingiz. Ikkinchi tomon tasdiqlagach, mediator kelishuvni muhrlaydi.
        </motion.p>
      ) : (
        <div className="space-y-3">
          {mine?.current && mine.decision === "changes" && (
            <p className="rounded-xl bg-warn-tint px-4 py-3 text-sm text-ink">Siz oʻzgartirish soʻradingiz. Mediator loyihani yangilaganda qayta koʻrasiz.</p>
          )}
          {asking ? (
            <div className="space-y-2">
              <textarea
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                rows={3}
                placeholder="Qaysi band va nimani oʻzgartirish kerak?"
                className="w-full rounded-xl border border-input bg-white p-3 text-ink outline-none focus:border-accord"
              />
              <div className="flex gap-2">
                <Button variant="accord" disabled={busy || comment.trim().length < 5} onClick={() => send("changes")}>
                  Mediatorga yuborish
                </Button>
                <Button variant="ghost" onClick={() => setAsking(false)}>
                  Bekor
                </Button>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="grid gap-3 rounded-xl border border-rule bg-white p-4 sm:grid-cols-2">
                <p className="text-sm text-ink-soft sm:col-span-2">Kelishuvda koʻrsatiladi (29-modda):</p>
                {behalf && <p className="text-sm font-semibold text-ink sm:col-span-2">Siz vakili boʻlgan taraf</p>}
                <SignerField
                  label={company ? "Tashkilot nomi" : "Familiya, ism, otasining ismi"}
                  value={fullName}
                  onChange={setFullName}
                  autoComplete={behalf ? "off" : "name"}
                  placeholder="Karimov Aziz Bahodirovich"
                />
                <SignerField
                  label={company ? "Joylashgan yeri (pochta manzili)" : "Yashash joyi yoki pochta manzili"}
                  value={address}
                  onChange={setAddress}
                  autoComplete={behalf ? "off" : "street-address"}
                  placeholder="Toshkent sh., Chilonzor t., 9-mavze, 14-uy"
                />
                {behalf && (
                  <>
                    <p className="text-sm font-semibold text-ink sm:col-span-2">Siz (vakil)</p>
                    <SignerField label="Familiya, ism, otasining ismi" value={repName} onChange={setRepName} autoComplete="name" placeholder="Karimov Aziz Bahodirovich" />
                    <SignerField
                      label="Yashash joyingiz"
                      value={repAddress}
                      onChange={setRepAddress}
                      autoComplete="street-address"
                      placeholder="Toshkent sh., Chilonzor t., 9-mavze, 14-uy"
                    />
                  </>
                )}
              </div>
            <div className="flex flex-wrap gap-2">
              <Button size="lg" variant="accord" disabled={busy || !signerOk} onClick={() => send("approved")}>
                <CheckCircle2 className="size-5" /> Tasdiqlayman
              </Button>
              <Button size="lg" variant="outline" disabled={busy} onClick={() => setAsking(true)}>
                Oʻzgartirish soʻrash
              </Button>
            </div>
            </div>
          )}
          <p className="text-xs text-ink-soft">{behalf ? `${behalf.name} vakili` : PARTY_TITLE[party]} sifatida tasdiqlaysiz. Matn oʻzgarsa, tasdiq qayta soʻraladi.</p>
        </div>
      )}
    </div>
  );
}

function SignerField({ label, value, onChange, autoComplete, placeholder }: { label: string; value: string; onChange: (v: string) => void; autoComplete: string; placeholder: string }) {
  return (
    <label className="space-y-1 text-sm font-medium text-ink">
      {label}
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        autoComplete={autoComplete}
        placeholder={placeholder}
        className="h-11 w-full rounded-lg border border-input bg-transparent px-2.5 text-base font-normal outline-none focus:border-accord"
      />
    </label>
  );
}
