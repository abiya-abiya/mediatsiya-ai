"use client";

import { Bell } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import useSWR from "swr";
import { cn } from "cn";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { dateUz } from "@/lib/format";
import type { Notice } from "@/lib/types";

type Feed = { unread: number; items: Notice[] };

/** FT-26: in-site notifications from the history of the user's cases. Opening the list marks it read. */
export function NotificationBell() {
  const { data, mutate } = useSWR<Feed>("/notifications/", (p: string) => api<Feed>(p), { refreshInterval: 15000 });
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  function toggle() {
    setOpen((o) => !o);
    if (!open && data?.unread) void api<Feed>("/notifications/", { body: {} }).then(() => mutate({ ...data, unread: 0 }, { revalidate: false }));
  }

  return (
    <div ref={box} className="relative">
      <Button variant="ghost" size="icon" aria-label={`Xabarlar${data?.unread ? `: ${data.unread} ta yangi` : ""}`} aria-expanded={open} onClick={toggle}>
        <Bell className="size-[18px]" />
        {!!data?.unread && (
          <span className="absolute top-1 right-1 grid min-w-4 place-items-center rounded-full bg-stop px-1 text-[0.65rem] leading-4 font-bold text-white tabular">
            {data.unread > 9 ? "9+" : data.unread}
          </span>
        )}
      </Button>
      {open && (
        <div className="absolute right-0 z-40 mt-2 w-[min(22rem,calc(100vw-2rem))] overflow-hidden rounded-2xl border border-rule bg-white shadow-xl">
          <p className="border-b border-rule px-4 py-2.5 text-sm font-semibold text-ink">Xabarlar</p>
          {!data?.items.length ? (
            <p className="px-4 py-6 text-center text-sm text-ink-soft">Hozircha xabar yoʻq.</p>
          ) : (
            <ul className="max-h-96 divide-y divide-rule overflow-y-auto">
              {data.items.map((n, i) => (
                <li key={`${n.case_id}-${n.at}-${i}`}>
                  <Link href={n.href} onClick={() => setOpen(false)} className={cn("block px-4 py-2.5 hover:bg-ink-wash", n.unread && "bg-accord-tint/40")}>
                    <span className="block font-mono text-[0.7rem] text-ink-soft">
                      {n.code} · {dateUz(n.at)}
                    </span>
                    <span className="block text-sm text-ink">{n.label}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
