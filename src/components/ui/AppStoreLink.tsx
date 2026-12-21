import Image from "next/image";
import { getBrand } from "@/config/brand";
import type { AppPlacement } from "@/lib/analytics";

export function AppStoreLink({ placering }: { placering: AppPlacement }) {
  const app = getBrand().appStore;
  if (!app) return null;
  const ios = new URL(app.url);
  ios.searchParams.set("ct", placering);
  const android = new URL(app.playUrl);
  android.searchParams.set("referrer", `utm_source=web&utm_content=${placering}`);
  const link = "inline-flex min-h-11 items-center rounded focus-visible:outline-2";
  return (
    <span data-app-placering={placering} className="flex flex-wrap items-center gap-x-2">
      <a href={ios.href} target="_blank" rel="noopener noreferrer" className={link}>
        <Image src="/badges/apple.svg" alt="Hent Kort i App Store" width={120} height={40} unoptimized />
        <span className="sr-only"> (åbner i ny fane)</span>
      </a>
      <a href={android.href} target="_blank" rel="noopener noreferrer" className={link}>
        <Image src="/badges/google.png" alt="Hent Kort i Google Play" width={155} height={60} unoptimized />
        <span className="sr-only"> (åbner i ny fane)</span>
      </a>
    </span>
  );
}
