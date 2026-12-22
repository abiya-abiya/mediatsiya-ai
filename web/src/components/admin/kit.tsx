"use client";

import { ArrowLeft, ChevronLeft, ChevronRight, Inbox, Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import useSWR from "swr";
import { cn } from "cn";
import { TONE } from "@/components/brand/bits";
import { AppShell } from "@/components/shell/app-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/api";
import type { Paged } from "@/lib/types";

export function AdminShell({ children }: { children: React.ReactNode }) {
  return (
    <AppShell roles={["admin"]} wide hidden>
      <Suspense>{children}</Suspense>
    </AppShell>
  );
}

/** Goes back in the browser history, so the list keeps its filters; a page opened directly goes to `fallback`. */
export function BackButton({ fallback = "/boshqaruv", className }: { fallback?: string; className?: string }) {
  const router = useRouter();
  return (
    <button
      type="button"
      onClick={() => (window.history.length > 1 ? router.back() : router.push(fallback))}
      className={cn("inline-flex items-center gap-1.5 rounded-lg py-1 text-sm font-medium text-ink-soft hover:text-ink", className)}
    >
      <ArrowLeft className="size-4" /> Orqaga
    </button>
  );
}

export function PageHead({ eyebrow = "Boshqaruv", title, children, actions, back = true }: { eyebrow?: string; title: string; children?: React.ReactNode; actions?: React.ReactNode; back?: boolean }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        {back && <BackButton className="mb-3" />}
        <p className="text-xs font-semibold tracking-[0.14em] text-accord uppercase">{eyebrow}</p>
        <h1 className="mt-1 text-[2rem] leading-tight font-semibold text-ink">{title}</h1>
        {children && <p className="mt-1 max-w-2xl text-ink-soft">{children}</p>}
      </div>
      {actions}
    </div>
  );
}

/** A server-paged list: filters go into the query string, the previous page stays on screen while the next loads. */
export function usePaged<T>(path: string, params: Record<string, string | number | undefined>) {
  const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== undefined && v !== "") as [string, string][]).toString();
  return useSWR<Paged<T>>(`${path}${qs ? `?${qs}` : ""}`, (p: string) => api<Paged<T>>(p), { keepPreviousData: true });
}

export function useDebounced<T>(value: T, ms = 300): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

export function SearchBox({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  return (
    <label className="relative block w-full sm:w-72">
      <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-soft" />
      <Input type="search" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} aria-label={placeholder} className="h-10 bg-white pl-9" />
    </label>
  );
}

export function Chips<T extends string>({ value, onChange, options, label }: { value: T; onChange: (v: T) => void; options: { v: T; label: string; n?: number }[]; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex gap-1 overflow-x-auto rounded-xl bg-muted p-1">
      {options.map((o) => (
        <button
          key={o.v}
          type="button"
          role="radio"
          aria-checked={value === o.v}
          onClick={() => onChange(o.v)}
          className={cn(
            "flex shrink-0 items-center gap-2 rounded-lg px-3 py-1.5 text-sm font-semibold transition-colors",
            value === o.v ? "bg-white text-ink shadow-sm" : "text-ink-soft hover:text-ink",
          )}
        >
          {o.label}
          {o.n !== undefined && <span className={cn("rounded-full px-1.5 text-xs tabular", value === o.v ? "bg-ink text-white" : "bg-white/70")}>{o.n}</span>}
        </button>
      ))}
    </div>
  );
}

export function Select({ value, onChange, label, options }: { value: string; onChange: (v: string) => void; label: string; options: { v: string; label: string }[] }) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} aria-label={label} className="h-10 rounded-lg border border-input bg-white px-2.5 text-sm text-ink">
      <option value="">{label}: hammasi</option>
      {options.map((o) => (
        <option key={o.v} value={o.v}>
          {o.label}
        </option>
      ))}
    </select>
  );
}

export function Pager({ page, pages, count, onPage }: { page: number; pages: number; count: number; onPage: (p: number) => void }) {
  return (
    <div className="mt-4 flex items-center justify-between gap-3 text-sm text-ink-soft">
      <span className="tabular">Jami {count} ta</span>
      {pages > 1 && (
        <div className="flex items-center gap-2">
          <Button variant="outline" size="icon-lg" aria-label="Oldingi sahifa" disabled={page <= 1} onClick={() => onPage(page - 1)}>
            <ChevronLeft className="size-4" />
          </Button>
          <span className="tabular">
            {page} / {pages}
          </span>
          <Button variant="outline" size="icon-lg" aria-label="Keyingi sahifa" disabled={page >= pages} onClick={() => onPage(page + 1)}>
            <ChevronRight className="size-4" />
          </Button>
        </div>
      )}
    </div>
  );
}

export function Empty({ children }: { children: React.ReactNode }) {
  return (
    <div className="sheet flex items-center gap-3 p-6 text-ink-soft">
      <Inbox className="size-5 shrink-0" />
      {children}
    </div>
  );
}

export function Loading() {
  return <div className="h-64 animate-pulse rounded-2xl bg-muted" />;
}

export function Pill({ tone, children, className }: { tone: "ink" | "warn" | "accord" | "seal" | "stop" | "muted"; children: React.ReactNode; className?: string }) {
  return <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap", TONE[tone], className)}>{children}</span>;
}

/** A labelled value in a detail panel. */
export function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-ink-soft">{label}</dt>
      <dd className="mt-0.5 font-medium break-words text-ink">{children || "—"}</dd>
    </div>
  );
}

/** Why the escrow went to the mediator (Art. 28). */
export const PAYOUT_REASON: Record<string, string> = {
  agreed: "Kelishuv bilan yakunlandi",
  terminated: "Mediatsiya tugatildi",
  dropped: "Taraf mediatordan voz kechdi",
  expired: "Muddat tugadi",
};
