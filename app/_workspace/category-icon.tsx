import {
  airplane, bagHandle, basket, beer, briefcase, bus, cafe, car, cart, cash, cut,
  ellipsisHorizontalCircle, film, fitness, flash, gameController, gift, heart, home, laptop,
  medkit, paw, phonePortrait, receipt, restaurant, returnDownBack, school, shirt, trendingUp,
  trophy, wallet, business,
} from "ionicons/icons";
import type { CSSProperties } from "react";
import { hexColour } from "./format";
import type { Row } from "./types";

// Keep the saved keys used by the category picker in SakuTera mobile.
const icons = {
  restaurant: { label: "Dining", image: restaurant },
  car: { label: "Car", image: car },
  receipt: { label: "Bills", image: receipt },
  "bag-handle": { label: "Shopping bag", image: bagHandle },
  cart: { label: "Groceries", image: cart },
  film: { label: "Film", image: film },
  "ellipsis-horizontal-circle": { label: "Other", image: ellipsisHorizontalCircle },
  cafe: { label: "Coffee", image: cafe },
  medkit: { label: "Healthcare", image: medkit },
  school: { label: "Education", image: school },
  home: { label: "Home", image: home },
  airplane: { label: "Travel", image: airplane },
  gift: { label: "Gifts", image: gift },
  paw: { label: "Pets", image: paw },
  fitness: { label: "Fitness", image: fitness },
  "phone-portrait": { label: "Phone", image: phonePortrait },
  flash: { label: "Electricity", image: flash },
  shirt: { label: "Clothing", image: shirt },
  heart: { label: "Family and giving", image: heart },
  "game-controller": { label: "Gaming", image: gameController },
  cash: { label: "Cash", image: cash },
  briefcase: { label: "Work", image: briefcase },
  laptop: { label: "Computer", image: laptop },
  trophy: { label: "Bonus", image: trophy },
  "trending-up": { label: "Investments", image: trendingUp },
  "return-down-back": { label: "Refunds", image: returnDownBack },
  wallet: { label: "Wallet", image: wallet },
  business: { label: "Business", image: business },
  basket: { label: "Basket", image: basket },
  beer: { label: "Drinks", image: beer },
  bus: { label: "Public transport", image: bus },
  cut: { label: "Personal care", image: cut },
};

type CategoryIconName = keyof typeof icons;

export const categoryIconOptions = Object.entries(icons).map(([value, { label }]) => ({ value, label }));

function isCategoryIcon(value: unknown): value is CategoryIconName {
  return typeof value === "string" && Object.hasOwn(icons, value);
}

const categoryMatches: [RegExp, CategoryIconName][] = [
  [/\b(grocer\w*|supermarket|barangan dapur|barang dapur)\b/i, "cart"],
  [/\b(coffee|cafe|kopi)\b/i, "cafe"],
  [/\b(food|dining|restaurant|makan\w*)\b/i, "restaurant"],
  [/\b(transport|fuel|petrol|parking|toll|minyak)\b/i, "car"],
  [/\b(bus|train|rail|transit)\b/i, "bus"],
  [/\b(refund\w*|reimburse\w*|bayaran balik)\b/i, "return-down-back"],
  [/\b(bonus|rewards?)\b/i, "trophy"],
  [/\b(freelance\w*)\b/i, "laptop"],
  [/\b(salary|wages?|payroll|employment|gaji|upah)\b/i, "cash"],
  [/\b(business|perniagaan)\b/i, "briefcase"],
  [/\b(invest\w*|dividend\w*|pelaburan)\b/i, "trending-up"],
  [/\b(family|nafkah|donation\w*|charity|sedekah|zakat)\b/i, "heart"],
  [/\b(gift\w*|hadiah)\b/i, "gift"],
  [/\b(electric\w*|elektrik)\b/i, "flash"],
  [/\b(phone|mobile|internet|telecom)\b/i, "phone-portrait"],
  [/\b(rent|housing|sewa)\b/i, "home"],
  [/\b(bills?|utilit\w*|bil)\b/i, "receipt"],
  [/\b(cinema|entertainment|movie\w*|hiburan)\b/i, "film"],
  [/\b(game\w*)\b/i, "game-controller"],
  [/\b(health\w*|medical|clinic|ubat|kesihatan)\b/i, "medkit"],
  [/\b(fitness|gym|sport\w*)\b/i, "fitness"],
  [/\b(education|tuition|school|sekolah)\b/i, "school"],
  [/\b(travel|flights?|holiday|percutian)\b/i, "airplane"],
  [/\b(pet\w*|kucing)\b/i, "paw"],
  [/\b(cloth\w*|baju)\b/i, "shirt"],
  [/\b(shopping|belanja)\b/i, "bag-handle"],
];

function categoryIconName(row: Row): CategoryIconName {
  if (isCategoryIcon(row.icon)) return row.icon;
  for (const value of [row.name, row.group_name]) {
    if (typeof value !== "string") continue;
    const match = categoryMatches.find(([pattern]) => pattern.test(value));
    if (match) return match[1];
  }
  return row.kind === "inflow" ? "cash" : "ellipsis-horizontal-circle";
}

export function CategoryIcon({ row }: { row: Row }) {
  const name = categoryIconName(row);
  const colour = hexColour(row.colour);
  return <span className="entity-category-icon" aria-hidden="true" style={colour ? { "--entity-tint": colour } as CSSProperties : undefined}>
    <span className="category-glyph" style={{ maskImage: `url("${icons[name].image}")` }} />
  </span>;
}
