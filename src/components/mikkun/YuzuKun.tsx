import { useId } from "react";

// Yuzu-kun (Dec 12): Mikkun's strict younger brother, a yuzu in a business suit with square glasses.
// He takes over the app while Mikkun is punished. 200x200 viewBox like Mikkun, so they line up.
export function YuzuKun({ size = 240, look = "front", className }: { size?: number; look?: "front" | "down"; className?: string }) {
  const raw = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const id = (s: string) => `${s}-${raw}`;
  const py = look === "down" ? 4 : 0;
  return (
    <div className={className} style={{ width: size, height: size }}>
      <svg viewBox="0 0 200 200" width="100%" height="100%" style={{ overflow: "visible" }} role="img" aria-label="Yuzu-kun, Mikkun's strict brother, in a suit and glasses">
        <defs>
          <radialGradient id={id("yz-peel")} cx="36%" cy="28%" r="80%">
            <stop offset="0%" stopColor="#FFF4A3" />
            <stop offset="45%" stopColor="#FFDB2E" />
            <stop offset="85%" stopColor="#F2B705" />
            <stop offset="100%" stopColor="#D69A00" />
          </radialGradient>
          <clipPath id={id("yz-clip")}>
            <path d="M100 34 C138 30 166 58 166 96 C168 134 140 160 100 160 C60 160 32 134 34 96 C34 58 62 30 100 34 Z" />
          </clipPath>
        </defs>
        <ellipse cx="100" cy="191" rx="46" ry="6" fill="#3A2117" opacity="0.16" />
        {/* legs */}
        <rect x="78" y="148" width="17" height="34" rx="5" fill="#232B44" />
        <rect x="105" y="148" width="17" height="34" rx="5" fill="#232B44" />
        <ellipse cx="84" cy="184" rx="14" ry="7" fill="#15110E" />
        <ellipse cx="116" cy="184" rx="14" ry="7" fill="#15110E" />
        <ellipse cx="80" cy="181" rx="5" ry="2" fill="#6A625C" opacity="0.7" />
        <ellipse cx="112" cy="181" rx="5" ry="2" fill="#6A625C" opacity="0.7" />
        {/* body: a slightly bumpy yuzu */}
        <path d="M100 34 C138 30 166 58 166 96 C168 134 140 160 100 160 C60 160 32 134 34 96 C34 58 62 30 100 34 Z" fill={`url(#${id("yz-peel")})`} />
        <g fill="#C99400" opacity="0.35">
          {[[58, 70], [72, 54], [128, 52], [146, 74], [150, 104], [52, 104], [62, 128], [140, 128], [96, 48], [116, 44], [44, 88], [156, 88]].map(([x, y]) => (
            <circle key={x + "-" + y} cx={x} cy={y} r="1.7" />
          ))}
        </g>
        <ellipse cx="70" cy="62" rx="18" ry="9" fill="#FFFFFF" opacity="0.5" transform="rotate(-32 70 62)" />
        {/* stem and leaves */}
        <path d="M100 36 L102 24" stroke="#6B4A2A" strokeWidth="4" strokeLinecap="round" />
        <path d="M102 26 C110 8 136 6 146 18 C134 30 114 32 102 26 Z" fill="#2E8A4A" />
        <path d="M104 26 C116 18 130 16 144 18" fill="none" stroke="#1F6B3A" strokeWidth="2" strokeLinecap="round" />
        <path d="M100 28 C92 14 72 12 64 22 C74 32 90 34 100 28 Z" fill="#43A85F" />
        {/* suit */}
        <g style={{ clipPath: `url(#${id("yz-clip")})` }}>
          <path d="M20 118 Q100 140 180 118 L190 200 L10 200 Z" fill="#2B3550" />
          <path d="M84 126 L100 156 L116 126 Q100 132 84 126 Z" fill="#FFFFFF" />
          <path d="M84 126 L96 150 L90 170 L64 170 L68 122 Z M116 126 L104 150 L110 170 L136 170 L132 122 Z" fill="#232B44" />
          <path d="M96 130 L104 130 L106 138 L100 160 L94 138 Z" fill="#1F6B3A" />
        </g>
        {/* arms crossed */}
        <path d="M46 132 Q100 156 154 132 L150 146 Q100 168 50 146 Z" fill="#2B3550" stroke="#1C2338" strokeWidth="1.5" />
        <ellipse cx="62" cy="138" rx="9" ry="7" fill="#FFDB2E" stroke="#D69A00" strokeWidth="1.2" />
        <ellipse cx="138" cy="138" rx="9" ry="7" fill="#FFDB2E" stroke="#D69A00" strokeWidth="1.2" />
        {/* strict brows */}
        <path d="M60 70 L90 78 M140 70 L110 78" stroke="#3A2117" strokeWidth="5" strokeLinecap="round" />
        {/* square glasses */}
        <rect x="58" y="80" width="36" height="25" rx="6" fill="#FFFFFF" opacity="0.92" />
        <rect x="106" y="80" width="36" height="25" rx="6" fill="#FFFFFF" opacity="0.92" />
        <circle cx="77" cy={92 + py} r="5" fill="#2A1810" />
        <circle cx="123" cy={92 + py} r="5" fill="#2A1810" />
        <circle cx="79" cy={90 + py} r="1.6" fill="#FFFFFF" />
        <circle cx="125" cy={90 + py} r="1.6" fill="#FFFFFF" />
        <rect x="58" y="80" width="36" height="25" rx="6" fill="none" stroke="#1E1E2A" strokeWidth="4" />
        <rect x="106" y="80" width="36" height="25" rx="6" fill="none" stroke="#1E1E2A" strokeWidth="4" />
        <path d="M94 89 Q100 85 106 89 M58 88 L40 84 M142 88 L160 84" fill="none" stroke="#1E1E2A" strokeWidth="3.5" strokeLinecap="round" />
        <path d="M64 100 L74 84 M112 100 L122 84" stroke="#FFFFFF" strokeWidth="2.6" strokeLinecap="round" opacity="0.85" />
        {/* flat, unimpressed mouth */}
        <path d="M89 118 Q100 114 111 118" fill="none" stroke="#3A2117" strokeWidth="3.4" strokeLinecap="round" />
      </svg>
    </div>
  );
}
