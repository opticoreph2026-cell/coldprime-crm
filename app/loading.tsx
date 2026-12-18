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
          <div className="mx-auto mt-1 max-w-[320px] text-[10px] font-bold uppercase leading-relaxed tracking-[0.08em] text-[#1d6b34] sm:text-[11px]">
            Engineered HVAC &amp; Indoor Air Quality Solutions
          </div>
        </div>
        <p role="status" aria-live="polite" className="m-0 text-[13px] text-ink-muted">
          Preparing your workspace...
        </p>
      </div>
    </div>
  );
}
