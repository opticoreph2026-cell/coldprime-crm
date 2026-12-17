import { IaqLoader } from "@/components/brand/iaq-loader";

export default function GlobalLoading() {
  return (
    <div className="iaq-splash flex min-h-screen flex-col items-center justify-center gap-4 p-6">
      <div className="flex flex-col items-center gap-3 text-center">
        <IaqLoader size={76} />
        <div>
          <div className="text-[17px] font-extrabold tracking-tight text-ink">
            COLDPRIME <span className="text-brand">CRM</span>
          </div>
          <div className="mt-1 text-[11px] font-bold uppercase tracking-[0.14em] text-[#1d6b34]">
            Indoor Air Quality &amp; HVAC
          </div>
        </div>
        <p role="status" aria-live="polite" className="m-0 text-[13px] text-ink-muted">
          Preparing your workspace...
        </p>
      </div>
    </div>
  );
}
