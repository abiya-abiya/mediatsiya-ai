"use client";

import { BadgeCheck } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { AdminShell, Chips, Empty, Loading, PageHead, Pager, Pill, SearchBox, useDebounced, usePaged } from "@/components/admin/kit";
import { Avatar } from "@/components/brand/bits";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { api, errorText } from "@/lib/api";
import { dateUz } from "@/lib/format";
import { ROLE_LABEL } from "@/lib/labels";
import type { AdminUser, Role } from "@/lib/types";

export default function UsersPage() {
  return (
    <AdminShell>
      <Users />
    </AdminShell>
  );
}

function Users() {
  const [role, setRole] = useState<Role | "">("");
  const [state, setState] = useState<"" | "active" | "blocked">("");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const query = useDebounced(q);
  const { data, mutate } = usePaged<AdminUser>("/admin/users/", { role, state, q: query, page });
  const [asking, setAsking] = useState<AdminUser | null>(null);
  const [busy, setBusy] = useState(false);

  async function setActive(u: AdminUser, is_active: boolean) {
    setBusy(true);
    try {
      await api(`/admin/users/${u.id}/`, { body: { is_active } });
      toast.success(is_active ? `${u.name} blokdan chiqarildi` : `${u.name} bloklandi: tizimdan chiqarildi`);
      setAsking(null);
      void mutate();
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <PageHead title="Foydalanuvchilar">
        Roʻyxatdan oʻtgan murojaatchilar, mediatorlar va administratorlar. Bloklangan foydalanuvchi tizimga kira olmaydi; uning ishlari va maʼlumotlari saqlanadi.
      </PageHead>

      <div className="flex flex-wrap items-center gap-3">
        <Chips
          label="Rol"
          value={role}
          onChange={(v) => {
            setRole(v);
            setPage(1);
          }}
          options={[
            { v: "", label: "Hammasi" },
            { v: "claimant", label: "Murojaatchilar" },
            { v: "mediator", label: "Mediatorlar" },
            { v: "admin", label: "Administratorlar" },
          ]}
        />
        <Chips
          label="Holat"
          value={state}
          onChange={(v) => {
            setState(v);
            setPage(1);
          }}
          options={[
            { v: "", label: "Barchasi" },
            { v: "active", label: "Faol" },
            { v: "blocked", label: "Bloklangan" },
          ]}
        />
        <div className="w-full sm:ml-auto sm:w-auto">
          <SearchBox
            value={q}
            onChange={(v) => {
              setQ(v);
              setPage(1);
            }}
            placeholder="Ism, login yoki telefon"
          />
        </div>
      </div>

      <div className="mt-4">
        {!data ? (
          <Loading />
        ) : data.results.length === 0 ? (
          <Empty>Foydalanuvchi topilmadi.</Empty>
        ) : (
          <div className="sheet overflow-x-auto p-0">
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead className="border-b border-rule text-xs text-ink-soft">
                <tr>
                  <th className="px-4 py-3 font-medium">Foydalanuvchi</th>
                  <th className="px-4 py-3 font-medium">Rol</th>
                  <th className="px-4 py-3 font-medium">Telefon</th>
                  <th className="px-4 py-3 text-right font-medium">Ishlar</th>
                  <th className="px-4 py-3 font-medium">Oxirgi kirish</th>
                  <th className="px-4 py-3" />
                </tr>
              </thead>
              <tbody className="divide-y divide-rule">
                {data.results.map((u) => (
                  <tr key={u.id} className={u.is_active ? "" : "bg-muted/50"}>
                    <td className="px-4 py-3">
                      <span className="flex items-center gap-3">
                        <Avatar name={u.name} className="size-9 shrink-0 text-xs" />
                        <span className="min-w-0">
                          <span className="flex items-center gap-2 font-semibold text-ink">
                            {u.name}
                            {!u.is_active && <Pill tone="stop">Bloklangan</Pill>}
                          </span>
                          <span className="block text-xs text-ink-soft">
                            {u.username} · {dateUz(u.joined, false)} dan
                          </span>
                        </span>
                      </span>
                    </td>
                    <td className="px-4 py-3 text-ink">{ROLE_LABEL[u.role]}</td>
                    <td className="px-4 py-3 whitespace-nowrap text-ink">
                      {u.phone || <span className="text-ink-soft">—</span>}
                      {u.phone_verified && <BadgeCheck className="ml-1 inline size-4 text-accord" aria-label="SMS bilan tasdiqlangan" />}
                    </td>
                    <td className="px-4 py-3 text-right text-ink tabular">{u.cases || "—"}</td>
                    <td className="px-4 py-3 text-xs whitespace-nowrap text-ink-soft">{u.last_login ? dateUz(u.last_login) : "Kirmagan"}</td>
                    <td className="px-4 py-3 text-right">
                      {u.role !== "admin" &&
                        (u.is_active ? (
                          <Button size="sm" variant="ghost" className="text-stop" onClick={() => setAsking(u)}>
                            Bloklash
                          </Button>
                        ) : (
                          <Button size="sm" variant="outline" disabled={busy} onClick={() => void setActive(u, true)}>
                            Blokdan chiqarish
                          </Button>
                        ))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {data && <Pager page={data.page} pages={data.pages} count={data.count} onPage={setPage} />}
      </div>

      <Dialog open={!!asking} onOpenChange={(o) => !o && setAsking(null)}>
        <DialogContent className="sm:max-w-md">
          {asking && (
            <>
              <DialogHeader>
                <DialogTitle className="text-ink">{asking.name}ni bloklaysizmi?</DialogTitle>
                <DialogDescription>
                  U darhol tizimdan chiqariladi va qayta kira olmaydi. Ishlari, toʻlovlari va hujjatlari oʻchirilmaydi; istalgan payt blokdan chiqarish mumkin.
                </DialogDescription>
              </DialogHeader>
              <DialogFooter>
                <Button variant="ghost" onClick={() => setAsking(null)}>
                  Bekor qilish
                </Button>
                <Button variant="destructive" disabled={busy} onClick={() => void setActive(asking, false)}>
                  Bloklash
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
