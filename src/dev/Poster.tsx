import { Mikkun } from "../components/mikkun";
import { YuzuKun } from "../components/mikkun/YuzuKun";
import { ProtestMikkun } from "../components/ProtestMikkun";

// Shareable images, rendered from the real Mikkun art and saved as PNGs:
//   #/dev/mikkun?poster=og     1200x630 link preview (public/og.png, used by index.html)
//   #/dev/mikkun?poster=story  1080x1350 poster for the group chat
//   #/dev/mikkun?poster=icon   512x512 app icon (public/icon-512.png, icon-192.png, apple-touch-icon.png)
// Render: headless Chrome screenshot of these pages at exactly that size.

const DOTS = "radial-gradient(#FFC9DA 5px, transparent 5.5px) 0 0 / 40px 40px, #FFE6EF";

export function Poster({ kind }: { kind: "og" | "story" | "icon" | "moods" | "punish" | "yuzu" | "drawdone" | "comeback" }) {
  return (
    <div className="fixed inset-0 z-[3000] overflow-hidden text-ink" style={{ background: DOTS }}>
      {kind === "og" ? <OgCard /> : kind === "icon" ? <AppIcon /> : kind === "moods" ? <NewMoods /> : kind === "punish" ? <PunishOptions /> : kind === "yuzu" ? <YuzuPoster /> : kind === "drawdone" ? <DrawDonePoster /> : kind === "comeback" ? <ComebackPoster /> : <StoryPoster />}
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

/** 1200x1300 punishment options (Dec 12), to show the organizer. */
function Bubble({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={`absolute rounded-[20px] border-[3px] border-line bg-white px-4 py-2 font-heading text-[24px] font-bold leading-tight shadow-[0_5px_0_#FFC0D3] ${className}`}>
      {children}
    </div>
  );
}

function Panel({ n, title, sub, children }: { n: number; title: string; sub: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center rounded-[34px] border-[3px] border-[#FFC0D3] bg-white/70 px-4 pb-4 pt-3">
      <div className="flex w-full items-baseline gap-3">
        <span className="grid size-11 place-items-center rounded-full bg-mikan font-heading text-[26px] font-bold">{n}</span>
        <span className="font-heading text-[32px] font-bold">{title}</span>
      </div>
      <div className="relative h-[470px] w-[540px]">{children}</div>
      <span className="text-center text-[19px] font-bold text-muted">{sub}</span>
    </div>
  );
}

function BossChair() {
  return (
    <svg viewBox="0 0 300 300" width="300" height="300" aria-label="A big boss chair turned away, with a SHEZY nameplate on the desk">
      <rect x="138" y="222" width="24" height="40" fill="#3A3A44" />
      <path d="M100 270 L200 270 M150 262 L150 278 M112 270 l-6 10 M188 270 l6 10" stroke="#3A3A44" strokeWidth="8" strokeLinecap="round" />
      <rect x="66" y="30" width="168" height="200" rx="46" fill="#4A2A1C" />
      <rect x="78" y="42" width="144" height="176" rx="38" fill="#5E3624" />
      {[[110, 80], [150, 80], [190, 80], [110, 125], [150, 125], [190, 125], [110, 170], [150, 170], [190, 170]].map(([x, y]) => (
        <circle key={x + "-" + y} cx={x} cy={y} r="4" fill="#3A1F14" />
      ))}
      <path d="M90 60 Q150 40 210 60" fill="none" stroke="#FFFFFF" strokeWidth="4" opacity="0.18" strokeLinecap="round" />
      <path d="M126 24 Q150 4 174 24 Q168 34 150 34 Q132 34 126 24 Z" fill="#1E1410" />
    </svg>
  );
}

function PunishOptions() {
  return (
    <div className="flex h-[1300px] w-[1200px] flex-col gap-4 px-6 pt-5">
      <span className="text-center font-heading text-[46px] font-bold">Mikkun is GUILTY ⚖️ Pick his punishment</span>
      <div className="grid grid-cols-2 gap-5">
        <Panel n={1} title="Shachiku Mikkun" sub="Black-company worker: no sleep until the midnight draw. Everyone can poke him awake.">
          <div className="absolute left-[60px] top-[10px]"><Mikkun mood="shachiku" size={420} animated={false} /></div>
          <Bubble className="right-0 top-[6px] rotate-[4deg]">Overtime: 14h 32m… 💀</Bubble>
        </Panel>
        <Panel n={2} title="Yuzu-kun takes over" sub="Mikkun's strict little brother runs the app today. Glasses, suit, zero jokes.">
          <div className="absolute left-[70px] top-[20px]"><YuzuKun size={400} /></div>
          <Bubble className="left-0 top-[6px] rotate-[-4deg]">I&rsquo;m in charge now. No naps.</Bubble>
        </Panel>
        <Panel n={3} title="Please take me back!" sub="Mikkun on the floor, holding Yuzu-kun's leg and begging.">
          <div className="absolute right-[0px] top-[40px]"><YuzuKun size={380} look="down" /></div>
          <div className="absolute left-[118px] top-[226px] rotate-[14deg]"><Mikkun mood="sob" size={230} animated={false} /></div>
          <svg className="absolute left-0 top-0" width="540" height="470" viewBox="0 0 540 470" aria-hidden="true">
            <ellipse cx="318" cy="338" rx="15" ry="11" fill="#FFFFFF" stroke="#E6DDE8" strokeWidth="1.5" transform="rotate(-20 318 338)" />
            <ellipse cx="326" cy="362" rx="15" ry="11" fill="#FFFFFF" stroke="#E6DDE8" strokeWidth="1.5" transform="rotate(-10 326 362)" />
            <path d="M282 420 q8 -14 20 -6 M274 300 l-8 -10 M290 292 l0 -12 M260 312 l-12 -4" fill="none" stroke="#8FD3FF" strokeWidth="3" strokeLinecap="round" />
          </svg>
          <Bubble className="left-0 top-[16px] rotate-[-3deg]">Bossu~ please<br />take me back 😭</Bubble>
          <Bubble className="right-[10px] top-[0px] rotate-[3deg] text-[20px]">…Hmph.</Bubble>
        </Panel>
        <Panel n={4} title="Boss Shezy" sub="The boss's chair turns away. Mikkun begs for his job.">
          <div className="absolute right-[0px] top-[60px]"><BossChair /></div>
          <div className="absolute right-[-6px] top-[318px] h-[26px] w-[330px] rounded-[8px] bg-[#8A5A3A] shadow-[0_10px_0_#6B4229]" />
          <div className="absolute right-[64px] top-[278px] rounded-[10px] border-[3px] border-[#C99A12] bg-[#FFE27A] px-4 py-1 font-heading text-[24px] font-bold">SHEZY · BOSS</div>
          <div className="absolute right-[28px] top-[262px] text-[40px]">☕</div>
          <div className="absolute left-[-10px] top-[190px]"><Mikkun mood="sob" size={270} animated={false} /></div>
          <Bubble className="left-0 top-[16px] rotate-[-3deg]">Boss, please forgive me!<br />Please don&rsquo;t fire me 😭</Bubble>
          <Bubble className="right-[20px] top-[20px] rotate-[3deg] text-[20px]">…</Bubble>
        </Panel>
      </div>
    </div>
  );
}

/** 1080x1350 group-chat poster (Dec 12): Mikkun is suspended, Yuzu-kun introduces himself. */
function YuzuPoster() {
  const img = (n: string) => `${import.meta.env.BASE_URL}yuzu/${n}.webp`;
  return (
    <div
      className="relative flex h-[1350px] w-[1080px] flex-col items-center px-16 pt-14 text-center"
      style={{ background: "radial-gradient(#FFE48A 5px, transparent 5.5px) 0 0 / 40px 40px, #FFF6CF" }}
    >
      <div className="flex items-center gap-6 rounded-[36px] border-[4px] border-[#E0102F] bg-white px-8 py-4 shadow-[0_8px_0_#FFB3C3]">
        <img src={img("mikkun-cry")} alt="" className="w-[150px]" />
        <div className="flex flex-col items-start">
          <span className="text-[30px] font-extrabold text-muted">Notice</span>
          <span className="font-heading text-[64px] font-bold leading-none text-[#E0102F]">Mikkun: SUSPENDED</span>
          <span className="mt-1 text-[28px] font-bold text-muted">until everyone forgives him</span>
        </div>
      </div>

      <div className="relative mt-8 flex w-full items-end justify-center">
        <img src={img("yuzu-glasses")} alt="" className="w-[450px]" />
        <img src={img("mikkun-beg")} alt="" className="absolute bottom-0 right-[-10px] w-[190px] rotate-[6deg]" />
      </div>

      <div className="mt-4 w-full rounded-[40px] border-[3px] border-[#F2D36B] bg-white px-12 py-8 shadow-[0_8px_0_#F2D36B]">
        <div className="font-heading text-[58px] font-bold leading-tight">Hi everyone. Nice to meet you.</div>
        <div className="mt-3 text-[36px] font-bold leading-snug">
          I&rsquo;m <b>Yuzu-kun</b>, Mikkun&rsquo;s little brother. I&rsquo;ll be your host from now on. 👓
        </div>
      </div>

      <div className="mt-auto mb-16 flex flex-col items-center gap-2">
        <span className="rounded-full bg-mikan px-10 py-4 font-heading text-[48px] font-bold shadow-[0_8px_0_#E8590C]">Draw night: tonight 00:00</span>
        <span className="mt-2 text-[32px] font-extrabold text-muted">Be on time. Exactly on time. · mikkun-santa.vercel.app</span>
      </div>
    </div>
  );
}

/** 1080x1350 group-chat poster (Dec 13): Yuzu-kun announces the draw is done. */
function DrawDonePoster() {
  const img = (n: string) => `${import.meta.env.BASE_URL}yuzu/${n}.webp`;
  return (
    <div
      className="relative flex h-[1350px] w-[1080px] flex-col items-center px-16 pt-16 text-center"
      style={{ background: "radial-gradient(#FFE48A 5px, transparent 5.5px) 0 0 / 40px 40px, #FFF6CF" }}
    >
      <span className="rounded-full bg-white px-8 py-3 text-[34px] font-extrabold text-muted shadow-[0_6px_0_#F2D36B]">Sun Dec 13 · 12:00</span>
      <div className="mt-6 whitespace-nowrap font-heading text-[96px] font-bold leading-none">The draw is done 🎁</div>
      <div className="mt-3 font-heading text-[48px] font-bold text-muted">Exactly on time.</div>

      <div className="relative mt-6 flex w-full items-end justify-center">
        <img src={img("yuzu-ok")} alt="" className="w-[400px]" />
      </div>

      <div className="mt-6 w-full rounded-[40px] border-[3px] border-[#F2D36B] bg-white px-12 py-8 shadow-[0_8px_0_#F2D36B]">
        <div className="font-heading text-[50px] font-bold leading-tight">Open the app and unwrap your box.</div>
        <div className="mt-3 text-[36px] font-bold">Shh, keep it secret 🤫 · Yuzu-kun 👓</div>
      </div>

      <div className="mt-auto mb-12 flex items-center gap-5 rounded-[30px] bg-white/80 px-8 py-4">
        <ProtestMikkun width={130} />
        <span className="max-w-[560px] text-left text-[32px] font-extrabold leading-snug">
          Psst… Mikkun can come back now, if 6 people sign his petition in the app ✍️
        </span>
      </div>
    </div>
  );
}

/** 1080x1350 group-chat poster (Dec 18): Mikkun is back and can ask secret questions for you. */
function ComebackPoster() {
  const img = (n: string) => `${import.meta.env.BASE_URL}mikkun/${n}.webp`;
  return (
    <div className="relative flex h-[1350px] w-[1080px] flex-col items-center px-16 pt-14 text-center" style={{ background: DOTS }}>
      <span className="rounded-full bg-white px-8 py-3 text-[34px] font-extrabold text-muted shadow-[0_6px_0_#FFC0D3]">Psst… remember me?</span>
      <div className="mt-6 font-heading text-[104px] font-bold leading-none">Mikkun is back! 🍊</div>
      <div className="mt-4 text-[38px] font-bold text-muted">I know you forgot about me… but I&rsquo;m back~</div>

      <div className="relative mt-6 flex w-full items-end justify-center gap-4">
        <img src={img("wave")} alt="" className="w-[380px]" />
        <img src={img("wink")} alt="" className="w-[250px]" />
      </div>

      <div className="mt-6 w-full rounded-[40px] border-[3px] border-mikan bg-white px-12 py-8 shadow-[0_8px_0_#FFC79A]">
        <div className="font-heading text-[54px] font-bold leading-tight">Can&rsquo;t find a gift? 🎁</div>
        <div className="mt-3 text-[38px] font-bold leading-snug">
          I&rsquo;ll ask your person <b>secret questions</b> for you. Cozy or cute? Sweet or salty? They&rsquo;ll never know it&rsquo;s you 🤫
        </div>
      </div>

      <div className="mt-auto mb-12 flex flex-col items-center gap-2">
        <span className="rounded-full bg-mikan px-10 py-4 font-heading text-[42px] font-bold shadow-[0_8px_0_#E8590C]">App → your person → Secret questions</span>
        <span className="mt-2 text-[30px] font-extrabold text-muted">mikkun-santa.vercel.app</span>
      </div>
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
