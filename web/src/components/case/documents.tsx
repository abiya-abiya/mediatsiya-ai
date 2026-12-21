"use client";

import { FileText, ImageIcon, Paperclip, Upload } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import useSWR from "swr";
import { Button } from "@/components/ui/button";
import { api, errorText } from "@/lib/api";
import { getToken } from "@/lib/auth";
import { dateUz } from "@/lib/format";
import { base, type RoomTarget } from "@/lib/rooms";
import type { CaseDocument } from "@/lib/types";

const WHO = { claimant: "Murojaatchi", respondent: "Ikkinchi tomon", mediator: "Mediator" } as const;
const MAX = 10 * 1024 * 1024;

export function useDocuments(target: RoomTarget | null) {
  return useSWR<CaseDocument[]>(target ? ["docs", base(target)] : null, () => api<CaseDocument[]>(`${base(target!)}documents/`), { refreshInterval: 8000 });
}

/** Opens a private file: the respondent's link is its own key; a signed-in user sends the token header. */
async function open(target: RoomTarget, d: CaseDocument) {
  const url = `/api${base(target)}documents/${d.id}/`;
  if (target.kind === "token") return void window.open(url, "_blank", "noopener");
  const res = await fetch(url, { headers: { Authorization: `Token ${getToken() ?? ""}` } });
  if (!res.ok) return void toast.error("Faylni ochib boʻlmadi");
  window.open(URL.createObjectURL(await res.blob()), "_blank", "noopener");
}

export async function uploadDocument(target: RoomTarget, file: File) {
  if (file.size > MAX) throw new Error("Fayl 10 MB dan katta boʻlmasligi kerak");
  const form = new FormData();
  form.append("file", file);
  return api<CaseDocument>(`${base(target)}documents/`, { form });
}

export function DocumentList({ docs, target }: { docs: CaseDocument[]; target: RoomTarget }) {
  return (
    <ul className="grid gap-2">
      {docs.map((d) => (
        <li key={d.id}>
          <button
            type="button"
            onClick={() => void open(target, d)}
            className="flex w-full items-center gap-3 rounded-xl bg-muted px-3.5 py-2.5 text-left text-sm hover:bg-ink-wash"
          >
            {d.mime === "application/pdf" ? <FileText className="size-4 shrink-0 text-accord" /> : <ImageIcon className="size-4 shrink-0 text-accord" />}
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium text-ink">{d.name}</span>
              <span className="block text-xs text-ink-soft">
                {d.kind === "signed_agreement" ? "Imzolangan kelishuv" : WHO[d.uploaded_by]} · {dateUz(d.at)} · {Math.max(1, Math.round(d.size / 1024))} KB
              </span>
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

/** FT-3: a party attaches evidence (PDF, JPG, PNG up to 10 MB). Only the party and the mediator see it (Art. 27). */
export function DocumentsCard({ target, canUpload = true }: { target: RoomTarget; canUpload?: boolean }) {
  const { data, mutate } = useDocuments(target);
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  async function pick(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    try {
      await uploadDocument(target, file);
      toast.success("Hujjat yuklandi");
      void mutate();
    } catch (e) {
      toast.error(e instanceof Error && !("status" in e) ? e.message : errorText(e));
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }

  return (
    <section className="sheet p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-lg font-semibold text-ink">
          <Paperclip className="size-5 text-accord" /> Hujjatlar
        </h2>
        {canUpload && (
          <>
            <input ref={input} type="file" accept="application/pdf,image/jpeg,image/png" className="hidden" onChange={(e) => void pick(e.target.files?.[0])} />
            <Button size="sm" variant="outline" disabled={busy} onClick={() => input.current?.click()}>
              <Upload className="size-4" /> {busy ? "Yuklanmoqda…" : "Fayl yuklash"}
            </Button>
          </>
        )}
      </div>
      <p className="mt-1 text-xs text-ink-soft">Shartnoma, tilxat, chek yoki rasm: PDF, JPG, PNG, 10 MB gacha. Siz yuklaganini faqat siz va mediator koʻradi.</p>
      <div className="mt-3">
        {data?.length ? <DocumentList docs={data} target={target} /> : <p className="text-sm text-ink-soft">Hali hujjat yoʻq.</p>}
      </div>
    </section>
  );
}
