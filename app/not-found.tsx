import Image from "next/image";
import Link from "next/link";
import { Card } from "@/components/ui";

export default function NotFound() {
  return (
    <div className="iaq-splash flex min-h-[70vh] items-center justify-center p-6">
      <Card padding={24} className="w-full max-w-md text-center">
        <Image
          src="/brand/coldprime-logo.png"
          alt="Coldprime IAQ"
          width={52}
          height={52}
          unoptimized
          className="mx-auto mb-3 h-[52px] w-[52px] object-contain"
        />
        <p className="mb-1 text-[11px] font-bold uppercase tracking-[0.14em] text-[#1d6b34]">
          Coldprime CRM
        </p>
        <h1 className="mb-2 text-xl font-bold text-ink">Page not found</h1>
        <p className="mb-5 text-[13px] leading-relaxed text-ink-muted">
          The page you are looking for does not exist or you may not have access
          to it.
        </p>
        <Link href="/dashboard" className="btn btn-primary">
          Back to dashboard
        </Link>
      </Card>
    </div>
  );
}
