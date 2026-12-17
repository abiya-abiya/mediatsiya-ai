"use client";

import { Building2, User, UserRoundCheck } from "lucide-react";
import { cn } from "cn";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { BASIS_LABEL } from "@/lib/labels";
import type { Behalf } from "@/lib/types";
import { formatPhone } from "./steps";

export type BehalfDraft = Behalf & { declaration: boolean };

export const EMPTY_BEHALF: BehalfDraft = {
  kind: "person",
  name: "",
  phone: "",
  stir: "",
  basis: "ishonchnoma",
  doc_no: "",
  doc_date: "",
  declaration: false,
};

const BASES: Record<Behalf["kind"], Behalf["basis"][]> = { person: ["ishonchnoma", "qonuniy"], company: ["rahbar", "ishonchnoma"] };
const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Tashkent" });

/** Same rules as BehalfSerializer on the server. */
export function behalfReady(b: BehalfDraft): boolean {
  const digits = b.phone.replace(/\D/g, "").length;
  return (
    b.name.trim().length >= 3 &&
    (digits <= 3 || digits === 12) &&
    (b.kind === "person" || b.stir.length === 9) &&
    !!b.doc_no.trim() &&
    !!b.doc_date &&
    b.doc_date <= today() &&
    b.declaration
  );
}

/** Art. 10, 11: the applicant acts for themselves, or as a vakil for a person or a company. */
export function BehalfPicker({ value, onChange }: { value: BehalfDraft | null; onChange: (b: BehalfDraft | null) => void }) {
  const set = (patch: Partial<BehalfDraft>) => value && onChange({ ...value, ...patch });
  return (
    <section className="mb-5">
      <fieldset>
        <legend className="mb-2 text-sm font-medium text-ink">Kim uchun murojaat qilyapsiz?</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          <Choice name="who" checked={!value} onSelect={() => onChange(null)} icon={<User className="size-5" />} title="Oʻzim uchun" />
          <Choice
            name="who"
            checked={!!value}
            onSelect={() => onChange(value ?? EMPTY_BEHALF)}
            icon={<UserRoundCheck className="size-5" />}
            title="Boshqa shaxs yoki tashkilot nomidan"
            hint="Siz uning vakili boʻlasiz"
          />
        </div>
      </fieldset>

      {value && (
        <div className="sheet mt-3 space-y-4 p-4 sm:p-5">
          <fieldset>
            <legend className="mb-2 text-sm font-medium text-ink">Kimning vakilisiz?</legend>
            <div className="grid gap-2 sm:grid-cols-2">
              {(["person", "company"] as const).map((k) => (
                <Choice
                  key={k}
                  name="kind"
                  checked={value.kind === k}
                  onSelect={() => set({ kind: k, basis: BASES[k][0], stir: "" })}
                  icon={k === "person" ? <User className="size-5" /> : <Building2 className="size-5" />}
                  title={k === "person" ? "Jismoniy shaxs" : "Tashkilot"}
                />
              ))}
            </div>
          </fieldset>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="b-name">{value.kind === "person" ? "Uning ism va familiyasi" : "Tashkilot nomi"}</Label>
              <Input
                id="b-name"
                value={value.name}
                maxLength={160}
                onChange={(e) => set({ name: e.target.value })}
                placeholder={value.kind === "person" ? "Nodira Karimova" : "“Baraka Savdo” MChJ"}
                className="h-12 text-base"
              />
            </div>
            {value.kind === "company" && (
              <div className="space-y-1.5">
                <Label htmlFor="b-stir">STIR (9 ta raqam)</Label>
                <Input
                  id="b-stir"
                  inputMode="numeric"
                  value={value.stir}
                  onChange={(e) => set({ stir: e.target.value.replace(/\D/g, "").slice(0, 9) })}
                  placeholder="301234567"
                  className="h-12 text-base tabular"
                />
              </div>
            )}
            <div className="space-y-1.5">
              <Label htmlFor="b-phone">Telefoni (ixtiyoriy)</Label>
              <Input
                id="b-phone"
                inputMode="tel"
                value={value.phone}
                onChange={(e) => set({ phone: formatPhone(e.target.value) })}
                placeholder="+998 90 123 45 67"
                className="h-12 text-base tabular"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="b-basis">Vakillik asosi</Label>
              <select
                id="b-basis"
                value={value.basis}
                onChange={(e) => set({ basis: e.target.value as Behalf["basis"] })}
                className="h-12 w-full rounded-lg border border-input bg-white px-3 text-base text-ink"
              >
                {BASES[value.kind].map((x) => (
                  <option key={x} value={x}>
                    {BASIS_LABEL[x]}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="b-doc">Hujjat raqami</Label>
              <Input id="b-doc" value={value.doc_no} maxLength={60} onChange={(e) => set({ doc_no: e.target.value })} className="h-12 text-base" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="b-date">Hujjat sanasi</Label>
              <Input id="b-date" type="date" max={today()} value={value.doc_date} onChange={(e) => set({ doc_date: e.target.value })} className="h-12 text-base" />
            </div>
          </div>
          <label className="flex min-h-12 cursor-pointer items-center gap-3 text-sm text-ink">
            <input
              type="checkbox"
              checked={value.declaration}
              onChange={(e) => set({ declaration: e.target.checked })}
              className="size-5 shrink-0 accent-[var(--accord)]"
            />
            Uning nomidan murojaat qilish va kelishuv tuzishga vakolatim borligini tasdiqlayman.
          </label>
        </div>
      )}
    </section>
  );
}

function Choice({
  name,
  checked,
  onSelect,
  icon,
  title,
  hint,
}: {
  name: string;
  checked: boolean;
  onSelect: () => void;
  icon: React.ReactNode;
  title: string;
  hint?: string;
}) {
  return (
    <label
      className={cn(
        "flex min-h-14 cursor-pointer items-center gap-3 rounded-xl border bg-white px-4 py-3 transition-colors has-focus-visible:ring-3 has-focus-visible:ring-accord/40",
        checked ? "border-accord bg-accord-tint text-accord-strong" : "border-rule text-ink hover:border-accord/50",
      )}
    >
      <input type="radio" name={name} checked={checked} onChange={onSelect} className="sr-only" />
      {icon}
      <span className="leading-tight">
        <span className="block font-medium">{title}</span>
        {hint && <span className="mt-0.5 block text-xs text-ink-soft">{hint}</span>}
      </span>
    </label>
  );
}
