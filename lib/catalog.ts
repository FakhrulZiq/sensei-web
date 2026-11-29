import { publicApi } from "./api";

export type CatalogEntry = {
  id: string;
  name: string;
  short: string;
  aliases?: string[];
  colour: string;
  logo: { url: string; width: number; height: number } | null;
};

export type CatalogManifest = {
  banks: CatalogEntry[];
  brands: CatalogEntry[];
};

export const EMPTY_CATALOG: CatalogManifest = { banks: [], brands: [] };

export const loadCatalog = () => publicApi<CatalogManifest>("/catalog/manifest");

export function findCatalogEntry(catalog: CatalogManifest, kind: "bank" | "brand", id: unknown) {
  if (!id) return null;
  return (kind === "bank" ? catalog.banks : catalog.brands).find((entry) => entry.id === id) ?? null;
}

const normaliseName = (value: string) =>
  value.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

function findByName(entries: CatalogEntry[], names: unknown[]) {
  for (const name of names) {
    if (typeof name !== "string") continue;
    const wanted = normaliseName(name);
    if (!wanted) continue;
    const match = entries.find((entry) =>
      [entry.id, entry.name, entry.short, ...(entry.aliases ?? [])].some((candidate) => normaliseName(candidate) === wanted),
    );
    if (match) return match;
  }
  return null;
}

/** Older records may have a recognizable institution name but no catalog ID. */
export function findBankForAccount(catalog: CatalogManifest, bankId: unknown, name: unknown) {
  return findCatalogEntry(catalog, "bank", bankId) ?? findByName(catalog.banks, [bankId, name]);
}

/** Resolve legacy merchants only when a catalog name or alias matches exactly. */
export function findBrandForMerchant(catalog: CatalogManifest, brandId: unknown, ...names: unknown[]) {
  return findCatalogEntry(catalog, "brand", brandId) ?? findByName(catalog.brands, [brandId, ...names]);
}
