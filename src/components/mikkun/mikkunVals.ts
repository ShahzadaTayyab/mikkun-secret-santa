// Port of renderVals() from design/screens/Mikkun.dc.html. Keep in sync with the design.

// "angry" (Dec 5), "sob" and "boss" (Dec 11), "shachiku" (Dec 12) are not in Mikkun.dc.html: re-add it after running `npm run port:mikkun`.
export const MIKKUN_MOODS = ["cute", "naughty", "strain", "teary", "sus", "crack", "evil", "why", "sorry", "sleep", "angry", "sob", "boss", "shachiku"] as const;
export type MikkunMood = (typeof MIKKUN_MOODS)[number];
export type MikkunOutfit = "suit" | "suitScarf" | "none";
export type MikkunHat = "on" | "off";
export type MikkunHair = "none" | "flat" | "spiky";

const ANIMS: Record<MikkunMood, [string, string, string]> = {
  cute: ["translate", "0 0; 0 -8; 0 0", "1.3s"],
  naughty: ["rotate", "-5 100 184; 5 100 184; -5 100 184", "1.6s"],
  strain: ["translate", "0 0; 0 -12; 0 0", "0.66s"],
  teary: ["translate", "0 0; -1.5 0; 1.5 0; 0 0", "0.4s"],
  sus: ["rotate", "0 100 184; -6 100 184; 0 100 184", "2.4s"],
  crack: ["translate", "0 0; -2 1; 2 -1; -1.5 -1; 1.5 1; 0 0", "0.14s"],
  evil: ["translate", "0 0; -4 2; 4 -2; -3 -1; 3 1; 0 -3; 0 0", "0.26s"],
  why: ["rotate", "-10 100 184; 10 100 184; -10 100 184", "0.8s"],
  sorry: ["rotate", "0 100 188; 12 100 188; 0 100 188", "1.8s"],
  sleep: ["translate", "0 0; 0 3; 0 0", "3s"],
  angry: ["translate", "0 0; 0 -7; 0 0; -2 -4; 2 -4; 0 0", "0.45s"],
  sob: ["translate", "0 0; -2 2; 2 2; -2 0; 2 0; 0 0", "0.5s"],
  boss: ["rotate", "-4 100 184; 4 100 184; -4 100 184", "1.8s"],
  shachiku: ["rotate", "-3 100 184; 2 100 184; -3 100 184", "3.2s"],
};

export const MIKKUN_LABELS: Record<MikkunMood, string> = {
  cute: "Mikkun, cute",
  naughty: "Mikkun, winking and whistling",
  strain: "Mikkun straining to reach his hat",
  teary: "Mikkun, teary",
  sus: "Mikkun, suspicious",
  crack: "Mikkun, cracking",
  evil: "Mikkun, evil",
  why: "Mikkun asking why",
  sorry: "Mikkun apologizing",
  sleep: "Mikkun asleep",
  angry: "Mikkun, puffed up and angry",
  sob: "Mikkun, sobbing with rivers of tears",
  boss: "Mikkun the boss, sunglasses up and a gold chain",
  shachiku: "Mikkun the exhausted office worker, necktie on his head, energy drink in hand",
};

export function mikkunVals(mood: MikkunMood, outfit: MikkunOutfit, hat: MikkunHat, hair: MikkunHair) {
  const m: MikkunMood = MIKKUN_MOODS.includes(mood) ? mood : "cute";
  const show = (k: MikkunMood) => (m === k ? "inline" : "none");
  const a = ANIMS[m];
  const evil = m === "evil";
  const crack = m === "crack";
  const office = m === "shachiku";   // black-company look: business suit, no Santa hat or beard
  const hatOff = hat === "off" || office;
  const dressed = outfit !== "none" && !office;
  return {
    mood: m,
    animType: a[0],
    animVals: a[1],
    animDur: a[2],
    peel: evil ? "mk-peel-evil" : "mk-peel",
    bellyShade: evil ? "0" : "0.18",
    dEvil: evil ? "inline" : "none",
    dHat: evil || hatOff ? "none" : "inline",
    dHairFlat: hair === "flat" && (evil || hatOff) ? "inline" : "none",
    dHairSpiky: hair === "spiky" && (evil || hatOff) ? "inline" : "none",
    dSuit: dressed ? "inline" : "none",
    suitFill: evil ? "#2A0509" : "#E5384F",
    beltFill: evil ? "#12060A" : "#3A2117",
    buckle: evil ? "#FF2D55" : "#FFD84D",
    trimFill: evil ? "#5E5560" : "#FFFFFF",
    dScarf: !evil && !office && outfit === "suitScarf" ? "inline" : "none",
    dBeard: !evil && !office && outfit === "suit" ? "inline" : "none",
    dGloves: dressed ? "inline" : "none",
    footFill: dressed || office ? "#2A1B14" : "#E0600F",
    footShine: dressed ? "#8A7A70" : "#FFB060",
    armFill: office ? "#2B3550" : dressed ? "#FFFFFF" : "#F27A1E",
    armLine: office ? "#1C2338" : dressed ? "#E6DDE8" : "#F27A1E",
    dLeaf: evil ? "none" : "inline",
    dArms: evil ? "none" : "inline",
    dFeet: evil ? "none" : "inline",
    waveVals:
      m === "cute"
        ? "0 152 118; -30 152 118; 0 152 118"
        : m === "strain"
          ? "0 152 118; -80 152 118; -60 152 118; -85 152 118; 0 152 118"
          : "0 152 118; 0 152 118",
    waveDur: m === "strain" ? "0.66s" : "0.9s",
    dStrain: show("strain"),
    leafTf: m === "sus" || m === "sorry" || m === "angry" || m === "boss" || crack ? "rotate(38 136 46)" : "rotate(0 136 46)",
    dCheeks: ["cute", "naughty", "teary", "sorry", "why", "sleep"].includes(m) ? "inline" : "none",
    dNaughty: show("naughty"),
    dCrackLines: evil || crack ? "inline" : "none",
    crackInk: evil ? "#FF8A1F" : "#FF2D55",
    dCute: show("cute"),
    dTeary: show("teary"),
    dSus: show("sus"),
    dCrack: show("crack"),
    dWhy: show("why"),
    dSorry: show("sorry"),
    dSleep: show("sleep"),
    dAngry: show("angry"),
    dSob: show("sob"),
    dBoss: show("boss"),
    dShachiku: show("shachiku"),
  };
}

export type MikkunVals = ReturnType<typeof mikkunVals>;
