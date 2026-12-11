import { Mikkun } from "../components/mikkun";

// Shareable images, rendered from the real Mikkun art and saved as PNGs:
//   #/dev/mikkun?poster=og     1200x630 link preview (public/og.png, used by index.html)
//   #/dev/mikkun?poster=story  1080x1350 poster for the group chat
//   #/dev/mikkun?poster=icon   512x512 app icon (public/icon-512.png, icon-192.png, apple-touch-icon.png)
// Render: headless Chrome screenshot of these pages at exactly that size.

const DOTS = "radial-gradient(#FFC9DA 5px, transparent 5.5px) 0 0 / 40px 40px, #FFE6EF";

export function Poster({ kind }: { kind: "og" | "story" | "icon" | "moods" }) {
  return (
    <div className="fixed inset-0 z-[3000] overflow-hidden text-ink" style={{ background: DOTS }}>
      {kind === "og" ? <OgCard /> : kind === "icon" ? <AppIcon /> : kind === "moods" ? <NewMoods /> : <StoryPoster />}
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

/** 1200x620 preview of the Dec 11 moods (crying v2 and boss), to show the organizer. */
function NewMoods() {
  return (
    <div className="flex h-[620px] w-[1200px] items-center justify-around px-10">
      {([["sob", "Crying Mikkun (cuter)"], ["boss", "Boss Mikkun 😎"]] as const).map(([m, label]) => (
        <div key={m} className="flex flex-col items-center gap-2">
          <Mikkun mood={m} size={460} animated={false} />
          <span className="font-heading text-[36px] font-bold">{label}</span>
        </div>
      ))}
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
      <span className="mt-5 rounded-full bg-strawberry px-10 py-4 font-heading text-[50px] font-bold text-white shadow-[0_9px_0_#C9284F]">
        Opens Sun Dec 6, 00:00
      </span>

      <div className="relative mt-2 flex w-full items-end justify-center">
        <div className="absolute left-[10px] top-[24px] rotate-[-5deg] rounded-[28px] border-[3px] border-line bg-white px-6 py-3 text-left shadow-[0_7px_0_#FFC0D3]">
          <div className="font-heading text-[38px] font-bold">Hehe~ I&rsquo;m your host!</div>
          <div className="text-[25px] text-muted">come join, onegai~ I made it kawaii for you</div>
        </div>
        <Mikkun mood="naughty" size={400} />
        <div className="absolute bottom-[14px] right-[20px] flex flex-col items-center rounded-[28px] border-[3px] border-[#FF9DB8] bg-white px-4 pb-3 pt-1 shadow-[0_7px_0_#FFC0D3]">
          <Mikkun mood="angry" size={150} animated={false} />
          <span className="text-[22px] font-extrabold text-[#E0102F]">don&rsquo;t tap me 5 times!</span>
        </div>
      </div>

      <div className="mt-3 w-full rounded-[40px] border-[3px] border-mikan bg-[#FFF8EE] px-12 py-7 text-left shadow-[0_8px_0_#FFC79A]">
        <div className="font-heading text-[48px] font-bold">How to join~</div>
        <ol className="m-0 mt-3 flex list-none flex-col gap-3 p-0 text-[35px] font-bold leading-snug">
          <li><span className="text-mikan-shadow">1.</span> Tap the link, type the secret code</li>
          <li><span className="text-mikan-shadow">2.</span> Your first name + a 4-digit PIN</li>
          <li><span className="text-mikan-shadow">3.</span> Add 3 or more wishes (¥3,000 max)</li>
          <li><span className="text-mikan-shadow">4.</span> Play with Mikkun, explore the app!</li>
        </ol>
      </div>

      <div className="mt-auto mb-10 flex flex-col items-center gap-1">
        <span className="font-heading text-[44px] font-bold">mikkun-santa.vercel.app</span>
        <span className="text-[28px] font-extrabold text-muted">Secret code: in the message · Takes 2 minutes</span>
      </div>
    </div>
  );
}
