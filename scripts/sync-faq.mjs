// Copies the FAQ (src/content/faq.json, also shown in the app) into README.md
// between the FAQ markers. Run: npm run faq
import { readFileSync, writeFileSync } from "node:fs";

const faq = JSON.parse(readFileSync(new URL("../src/content/faq.json", import.meta.url), "utf8"));
const readmeUrl = new URL("../README.md", import.meta.url);
const readme = readFileSync(readmeUrl, "utf8");
const md = [`_${faq.intro}_`, ...faq.items.map((i) => `### ${i.q}\n\n${i.a.join("\n\n")}`)].join("\n\n");
const START = "<!-- FAQ:START (generated from src/content/faq.json by `npm run faq`) -->";
const END = "<!-- FAQ:END -->";
const re = new RegExp(`${START.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}[\\s\\S]*?${END}`);
if (!re.test(readme)) throw new Error("FAQ markers not found in README.md");
writeFileSync(readmeUrl, readme.replace(re, `${START}\n\n${md}\n\n${END}`));
console.log("README FAQ updated");
