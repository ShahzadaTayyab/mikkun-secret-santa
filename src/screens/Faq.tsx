import { Link } from "react-router";
import { Mikkun } from "../components/mikkun";
import faq from "../content/faq.json";

// Same text as the README (npm run faq keeps them in sync).
export function Faq() {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-col gap-4 px-4 pb-14 pt-5">
      <div className="flex items-center justify-between">
        <Link to="/" className="flex min-h-11 items-center font-heading text-[15px] font-semibold text-ink">
          ← Back
        </Link>
      </div>
      <header className="flex items-center gap-3">
        <Mikkun mood="naughty" size={96} />
        <div>
          <h1 className="m-0 font-heading text-[30px] font-bold leading-tight">{faq.title}</h1>
          <p className="m-0 text-[14px] text-muted">{faq.intro}</p>
        </div>
      </header>
      {faq.items.map((item) => (
        <details key={item.q} className="group rounded-[22px] border-2 border-line bg-white px-4 py-3 open:pb-4">
          <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 font-heading text-[19px] font-semibold">
            {item.q}
            <span aria-hidden="true" className="text-mikan transition-transform group-open:rotate-45">+</span>
          </summary>
          <div className="flex flex-col gap-2 pt-1 text-[15px] leading-relaxed">
            {item.a.map((p) => (
              <p key={p} className="m-0">{p}</p>
            ))}
          </div>
        </details>
      ))}
    </main>
  );
}
