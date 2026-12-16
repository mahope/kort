"use client";

import { getBrand } from "@/config/brand";

/**
 * Plain text link to the iPhone app in the App Store. Renders nothing for
 * brands that do not publish the app (kort.solaris.dk). Official badges come
 * later; this is the link only.
 */
export function AppStoreLink({
  className,
  children = "Kort i App Store",
}: {
  className?: string;
  children?: React.ReactNode;
}) {
  const app = getBrand().appStore;
  if (!app) return null;
  return (
    <a href={app.url} target="_blank" rel="noopener noreferrer" className={className}>
      {children}
      <span className="sr-only"> (åbner i ny fane)</span>
    </a>
  );
}
