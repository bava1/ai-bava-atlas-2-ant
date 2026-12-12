import { SREALITY_LAYOUTS } from "../../types/sreality";

export const SREALITY_FILTER_URL =
  "https://www.sreality.cz/hledani/filtr/byty";

export const DEFAULT_SREALITY_FILTERS = {
  propertyType: "Byty",
  offerType: "Prodej",
  layouts: [...SREALITY_LAYOUTS],
} as const;

export const SREALITY_PROPERTY_TYPES = [
  "Byty",
  "Domy",
  "Pozemky",
  "Komerční",
  "Ostatní",
] as const;

export const SREALITY_OFFER_TYPES = [
  "Prodej",
  "Pronájem",
  "Dražby",
  "Podíly",
] as const;

export const SREALITY_ALL_LAYOUTS = [
  "1+kk",
  "1+1",
  "2+kk",
  "2+1",
  "3+kk",
  "3+1",
  "4+kk",
  "4+1",
  "5+kk",
  "5+1",
  "6 a více",
  "Atypický",
  "Pokoj",
] as const;
