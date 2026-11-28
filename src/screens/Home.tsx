import { Link } from "react-router";
import { Mikkun } from "../components/mikkun";

// Placeholder until step 3 (teaser, join, wishlist).
export function Home() {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col items-center justify-center gap-6 px-4 py-10 text-center">
      <Mikkun mood="sleep" size={220} />
      <h1 className="m-0 font-heading text-[34px] font-bold leading-tight">
        Mikkun&rsquo;s
        <br />
        Secret Santa
      </h1>
      <p className="m-0 text-[15px] text-muted">Shh… Mikkun is still getting dressed. Come back when registration opens.</p>
      <Link to="/faq" className="btn-pill flex w-full items-center justify-center no-underline">
        How it works
      </Link>
    </main>
  );
}
