import Image from "next/image";
import { getBrand } from "@/config/brand";

export function AppStoreLink({ className = "" }: { className?: string }) {
  const app = getBrand().appStore;
  if (!app) return null;
  const link = "inline-flex min-h-11 items-center rounded focus-visible:outline-2";
  return (
    <span className={`inline-flex flex-wrap items-center gap-x-2 ${className}`}>
      <a href={app.url} target="_blank" rel="noopener noreferrer" className={link}>
        <Image src="/badges/apple.svg" alt="Hent Kort i App Store" width={120} height={40} unoptimized />
        <span className="sr-only"> (åbner i ny fane)</span>
      </a>
      <a href={app.playUrl} target="_blank" rel="noopener noreferrer" className={link}>
        <Image src="/badges/google.png" alt="Hent Kort i Google Play" width={155} height={60} unoptimized />
        <span className="sr-only"> (åbner i ny fane)</span>
      </a>
    </span>
  );
}
