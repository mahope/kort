import { LEGACY_HOST, type Brand } from "@/config/brand";

export function isMoving(brand: Brand, url: URL | Location) {
  return brand.id === "mahoje" && url.hostname === LEGACY_HOST && brand.domain !== LEGACY_HOST;
}

export function moveUrl(brand: Brand, url: URL | Location) {
  if (!isMoving(brand, url)) return null;
  return brand.baseUrl + url.pathname + url.search + url.hash;
}
