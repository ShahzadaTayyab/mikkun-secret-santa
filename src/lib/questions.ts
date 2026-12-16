// Dec 16: the secret questions (Hints.dc.html "hint mission"). A Santa asks their person up to 3
// questions; the person sees Mikkun's wording, never who asked, and taps an answer. Ready-made
// questions carry their answer buttons. The person's phone finds them by Mikkun's exact wording,
// so changing a `mikkun` text here orphans questions already asked (they fall back to typing).

export type BankQuestion = { id: string; label: string; mikkun: string; options: string[] };

export const QUESTION_BANK: BankQuestion[] = [
  { id: "cozy", label: "Cozy or cute?", mikkun: "Psst~ quick one: cozy things or cute things?", options: ["Cozy", "Cute", "Both!"] },
  { id: "sweet", label: "Sweet or salty?", mikkun: "Psst~ snack time: sweet or salty?", options: ["Sweet", "Salty", "Both!"] },
  { id: "drink", label: "Tea or coffee?", mikkun: "Psst~ what do you drink most? Tea or coffee?", options: ["Tea", "Coffee", "Matcha", "Neither"] },
  { id: "color", label: "Favorite color?", mikkun: "Psst~ what's your favorite color right now?", options: ["Pink", "Blue", "Green", "Black or white", "Beige or brown"] },
  { id: "useful", label: "Useful or fun?", mikkun: "Psst~ for a gift: something useful or something fun?", options: ["Useful", "Fun", "Surprise me"] },
  { id: "scent", label: "Scented things?", mikkun: "Psst~ do you like scented things? Candles, hand cream, perfume…", options: ["Love them", "Light ones only", "Not really"] },
];

export const CUSTOM_PREFIX = "Psst~ someone wants to know: ";
export const bankByMikkun = (text: string) => QUESTION_BANK.find((q) => q.mikkun === text);
export const hintFor = (answer: string) => `Your person said: “${answer}”`;
