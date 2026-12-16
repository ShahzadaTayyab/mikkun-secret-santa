// Dec 16: the secret questions (Hints.dc.html "hint mission"). A Santa asks their person up to 3
// questions; the person sees Mikkun's wording, never who asked, and taps an answer. Ready-made
// questions carry their answer buttons. The person's phone finds them by Mikkun's exact wording,
// so changing a `mikkun` text here orphans questions already asked (they fall back to typing).

export type BankQuestion = { id: string; label: string; mikkun: string; options: string[]; hints: Record<string, string> };

// Dec 16 (Tayyab): the Santa never sees the answer straight. Button answers become these vague
// hints at once; typed answers wait for Mikkun to decode them (scripts/decode-hints.mjs, every 12 h).
export const QUESTION_BANK: BankQuestion[] = [
  { id: "cozy", label: "Cozy or cute?", mikkun: "Psst~ quick one: cozy things or cute things?", options: ["Cozy", "Cute", "Both!"],
    hints: { Cozy: "Mikkun's read: think soft, warm and comfy.", Cute: "Mikkun's read: the more adorable, the better.", "Both!": "Mikkun's read: fluffy AND adorable wins." } },
  { id: "sweet", label: "Sweet or salty?", mikkun: "Psst~ snack time: sweet or salty?", options: ["Sweet", "Salty", "Both!"],
    hints: { Sweet: "Mikkun's read: a sugar fan. Treats are safe.", Salty: "Mikkun's read: crunchy savory snacks over candy.", "Both!": "Mikkun's read: a snack of any kind makes them happy." } },
  { id: "drink", label: "Tea or coffee?", mikkun: "Psst~ what do you drink most? Tea or coffee?", options: ["Tea", "Coffee", "Matcha", "Neither"],
    hints: { Tea: "Mikkun's read: a calm cup of leaves, not beans.", Coffee: "Mikkun's read: beans keep them going.", Matcha: "Mikkun's read: something green and Japanese in a cup.", Neither: "Mikkun's read: skip the hot drinks." } },
  { id: "color", label: "Favorite color?", mikkun: "Psst~ what's your favorite color right now?", options: ["Pink", "Blue", "Green", "Black or white", "Beige or brown"],
    hints: { Pink: "Mikkun's read: think sakura.", Blue: "Mikkun's read: think sky and sea.", Green: "Mikkun's read: think leaves and matcha.", "Black or white": "Mikkun's read: simple, no loud colors.", "Beige or brown": "Mikkun's read: soft, natural, cafe colors." } },
  { id: "useful", label: "Useful or fun?", mikkun: "Psst~ for a gift: something useful or something fun?", options: ["Useful", "Fun", "Surprise me"],
    hints: { Useful: "Mikkun's read: something they'd use every day.", Fun: "Mikkun's read: something that makes them laugh.", "Surprise me": "Mikkun's read: they trust you. Go wild (kindly)." } },
  { id: "scent", label: "Scented things?", mikkun: "Psst~ do you like scented things? Candles, hand cream, perfume…", options: ["Love them", "Light ones only", "Not really"],
    hints: { "Love them": "Mikkun's read: a nice smell would be a hit.", "Light ones only": "Mikkun's read: gentle scents only, nothing strong.", "Not really": "Mikkun's read: skip anything scented." } },
];

export const CUSTOM_PREFIX = "Psst~ someone wants to know: ";
export const bankByMikkun = (text: string) => QUESTION_BANK.find((q) => q.mikkun === text);
/** The hint the Santa sees right away: a button answer's vague hint, or "" (Mikkun decodes it later). */
export const hintFor = (bank: BankQuestion | undefined, answer: string) => bank?.hints[answer] ?? "";
