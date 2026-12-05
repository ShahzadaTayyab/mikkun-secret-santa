import { Mikkun } from "../components/mikkun";

// Shareable images, rendered from the real Mikkun art and saved as PNGs:
//   #/dev/mikkun?poster=og     1200x630 link preview (public/og.png, used by index.html)
//   #/dev/mikkun?poster=story  1080x1350 poster for the group chat
//   #/dev/mikkun?poster=icon   512x512 app icon (public/icon-512.png, icon-192.png, apple-touch-icon.png)
// Render: headless Chrome screenshot of these pages at exactly that size.

const DOTS = "radial-gradient(#FFC9DA 5px, transparent 5.5px) 0 0 / 40px 40px, #FFE6EF";

export function Poster({ kind }: { kind: "og" | "story" | "icon" }) {
  return (
    <div className="fixed inset-0 z-[3000] overflow-hidden text-ink" style={{ background: DOTS }}>
      {kind === "og" ? <OgCard /> : kind === "icon" ? <AppIcon /> : <StoryPoster />}
    </div>
  );
}

/** 512x512 app icon (home screen). Mikkun stays inside the middle 80% so Android can crop it to any shape. */
function AppIcon() {
  return (
    <div className="grid h-[512px] w-[512px] place-items-center" style={{ background: "radial-gradient(circle at 50% 40%, #FFF3F7 0%, #FFD3E0 75%)" }}>
      <div className="translate-y-[6px]"><Mikkun mood="naughty" size={360} animated={false} /></div>
    </div>
  );
}

function OgCard() {
  return (
    <div className="relative flex h-[630px] w-[1200px] items-center gap-6 px-16">
      <div className="relative shrink-0">
        <div className="absolute left-[-10px] top-[-30px] rotate-[-8deg] rounded-[22px] border-[3px] border-line bg-white px-5 py-2 font-heading text-[28px] font-bold shadow-[0_6px_0_#FFC0D3]">
          Ehehe~
        </div>
        <Mikkun mood="naughty" size={440} />
      </div>
      <div className="flex flex-col gap-3">
        <span className="font-heading text-[40px] font-semibold text-muted">Mikkun&rsquo;s</span>
        <span className="font-heading text-[92px] font-bold leading-[0.95]">Secret Santa</span>
        <span className="mt-2 w-max rounded-full bg-strawberry px-7 py-3 font-heading text-[44px] font-bold text-white shadow-[0_7px_0_#C9284F]">
          Coming soon~
        </span>
        <span className="mt-3 text-[32px] font-extrabold">¥3,000 gifts · one big loop</span>
        <span className="text-[28px] text-muted">Then tap Mikkun 5 times… if you dare</span>
      </div>
    </div>
  );
}

function StoryPoster() {
  return (
    <div className="relative flex h-[1350px] w-[1080px] flex-col items-center px-20 pt-12 text-center">
      <span className="font-heading text-[50px] font-semibold text-muted">Mikkun&rsquo;s</span>
      <span className="font-heading text-[120px] font-bold leading-[0.95]">Secret Santa</span>
      <span className="mt-5 rounded-full bg-strawberry px-10 py-4 font-heading text-[56px] font-bold text-white shadow-[0_9px_0_#C9284F]">
        Registration is OPEN!
      </span>

      <div className="relative mt-2 flex w-full items-end justify-center">
        <div className="absolute left-[20px] top-[30px] rotate-[-5deg] rounded-[28px] border-[3px] border-line bg-white px-6 py-3 text-left shadow-[0_7px_0_#FFC0D3]">
          <div className="font-heading text-[36px] font-bold">Zzz… mikan mochi…</div>
          <div className="text-[24px] text-muted">tap me 5 times. or don&rsquo;t. onegai~</div>
        </div>
        <Mikkun mood="sleep" size={400} />
        <div className="absolute bottom-[10px] right-[30px] flex flex-col items-center rounded-[28px] bg-scary-deep px-5 pb-3 pt-2 shadow-[0_7px_0_#3A0610]">
          <Mikkun mood="evil" size={150} hat="off" hair="spiky" />
          <span className="text-[22px] font-extrabold text-[#FFB3C3]">…or meet him</span>
        </div>
      </div>

      <div className="mt-3 w-full rounded-[40px] border-[3px] border-mikan bg-[#FFF8EE] px-12 py-7 text-left shadow-[0_8px_0_#FFC79A]">
        <div className="font-heading text-[48px] font-bold">Today&rsquo;s mission~</div>
        <ol className="m-0 mt-3 flex list-none flex-col gap-3 p-0 text-[36px] font-bold leading-snug">
          <li><span className="text-mikan-shadow">1.</span> Open the link, type the secret code</li>
          <li><span className="text-mikan-shadow">2.</span> Type your first name, pick a 4-digit PIN</li>
          <li><span className="text-mikan-shadow">3.</span> Add 3 to 5 wishes, ¥3,000 max each</li>
        </ol>
        <div className="mt-4 text-[28px] text-muted">Then Mikkun has a secret deal for you… ehehe. Kawaii gifts only, onegai shimasu!</div>
      </div>

      <div className="mt-auto mb-10 flex flex-col items-center gap-1">
        <span className="font-heading text-[44px] font-bold">mikkun-santa.vercel.app</span>
        <span className="text-[28px] font-extrabold text-muted">Secret code: in the group chat · Takes 2 minutes</span>
      </div>
    </div>
  );
}
