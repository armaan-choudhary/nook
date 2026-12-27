import type { TreeInput } from "./tree";
export type Card =
  | {
      kind: "letter";
      text: string;
      from?: string;
      to?: string;
      ornament: string;
    }
  | { kind: "ticket"; name: string; deadline: string }
  | {
      kind: "portrait" | "invitation";
      name: string;
      season: string;
      tree: TreeInput;
    };

type Heading = {
  value: string; y: number; size: number; color?: string;
  x?: number; width?: number; rows?: number;
};
type Template = {
  background: string;
  foreground?: string;
  height: number;
  pixel: number;
  width: number;
  font: "pixel" | "letter";
  headings: (card: Card) => Heading[];
  tree?: { size: number; ground: number };
  body?: { top: number; leading: number; rows: number; size: number; ornamentY: number };
  pagination: "message" | "trees" | "single";
  counter?: {x: number; y: number; color: string};
};
const gold = "#ffda77", ink = "#472038";
export const templates: Record<Card["kind"], Template> = {
  invitation: {
    background: "postcard.webp", foreground: "postcard-front.webp",
    height: 1332, pixel: 6, font: "pixel", width: 800, pagination: "trees",
    tree: { ground: 1116, size: 714 },
    headings: c => c.kind === "invitation" ? [
      { value: "Leave a", y: 132, size: 52, color: gold },
      { value: "New Year wish", y: 205, size: 54, color: gold },
      { value: "on " + c.name + "’s tree", y: 295, size: 48, rows: 2 },
    ] : [],
    counter: {x: 540, y: 1200, color: ink},
  },
  portrait: {
    background: "print.webp", foreground: "print-front.webp",
    height: 1296, pixel: 6, font: "pixel", width: 728, pagination: "trees",
    tree: { ground: 955, size: 792 },
    headings: c => c.kind === "portrait" ? [
      { value: c.name + "’s tree", y: 1134, size: 44, color: ink },
      { value: "WINTER " + c.season, y: 1218, size: 28, color: "#a33a3c" },
    ] : [],
    counter: {x: 862, y: 158, color: gold},
  },
  ticket: {
    background: "express.webp", height: 576, pixel: 4, font: "pixel",
    width: 694, pagination: "single",
    headings: c => c.kind === "ticket" ? [
      { value: "NOOK EXPRESS", x: 408, y: 85, size: 28, color: gold },
      { value: "Secret Santa", x: 408, y: 181, size: 56 },
      { value: c.name, x: 408, y: 293, size: 35, rows: 3, color: gold },
      { value: "JOIN BY", x: 928, y: 235, size: 24, color: gold },
      { value: c.deadline, x: 928, y: 322, size: 32, width: 190 },
      { value: "ADMIT", x: 928, y: 448, size: 23 },
      { value: "ONE", x: 928, y: 494, size: 23 },
    ] : [],
  },
  letter: {
    background: "stationery.webp", height: 1368, pixel: 6,
    font: "letter", width: 788, pagination: "message",
    body: {top: 322, leading: 72, rows: 9, size: 54, ornamentY: 144},
    headings: c => c.kind === "letter" ? [
      { value: c.to ? "Dear " + c.to + "," : "", x: 466, width: 515, y: 152, size: 64 },
      { value: c.from ? "— " + c.from : "", y: 964, size: 53, width: 592 },
    ] : [],
    counter: {x: 540, y: 1018, color: ink},
  },
};
