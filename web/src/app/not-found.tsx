import Link from "next/link";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <main className="grid min-h-dvh place-items-center px-6 text-center">
      <div>
        <p className="font-mono text-sm text-ink-soft">404</p>
        <h1 className="mt-2 font-display text-3xl font-semibold text-ink">Sahifa topilmadi</h1>
        <p className="mt-2 text-ink-soft">Bunday sahifa yoʻq yoki u koʻchirilgan.</p>
        <Button asChild className="mt-6">
          <Link href="/">Bosh sahifaga</Link>
        </Button>
      </div>
    </main>
  );
}
