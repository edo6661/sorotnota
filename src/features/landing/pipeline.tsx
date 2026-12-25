import { ArrowDown, ArrowRight } from "lucide-react";
import { useTranslations } from "next-intl";

const STEPS = ["browser", "web", "queue", "worker", "model", "review"] as const;
const FACTS = ["source", "races", "quota", "failure"] as const;

export function Pipeline() {
  const t = useTranslations("landing.pipeline");
  return (
    <>
      <ol className="mt-6 flex flex-col gap-1 lg:flex-row lg:items-stretch">
        {STEPS.map((step, index) => (
          <li key={step} className="contents">
            {index > 0 ? (
              <span aria-hidden className="flex items-center justify-center text-muted">
                <ArrowRight size={16} strokeWidth={1.75} className="hidden lg:block" />
                <ArrowDown size={16} strokeWidth={1.75} className="lg:hidden" />
              </span>
            ) : null}
            <div className="flex-1 rounded-control border border-control bg-panel px-3 py-2.5">
              <p className="font-[620]">{t(`${step}.title`)}</p>
              <p className="mt-0.5 text-muted">{t(`${step}.detail`)}</p>
            </div>
          </li>
        ))}
      </ol>
      <dl className="mt-8 grid gap-x-10 gap-y-6 lg:grid-cols-2">
        {FACTS.map((fact) => (
          <div key={fact}>
            <dt className="type-title">{t(`${fact}.title`)}</dt>
            <dd className="type-prose mt-1">{t(`${fact}.detail`)}</dd>
          </div>
        ))}
      </dl>
    </>
  );
}
