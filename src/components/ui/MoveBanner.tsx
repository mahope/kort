"use client";

import { useState, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { getBrand, LEGACY_HOST, TOPO_HOST, type BrandId } from "@/config/brand";
import { LINK_CLASS } from "@/lib/ui/linkClasses";
import { useOfflineStore } from "@/stores/offlineStore";

const storageKey = "kort:topokortet-dismissed";

export function moveUrl(brand: BrandId, url: URL | Location) {
  if (brand !== "mahoje" || url.hostname !== LEGACY_HOST) return null;
  return `https://${TOPO_HOST}${url.pathname}${url.search}${url.hash}`;
}

function subscribe(update: () => void) {
  const events = ["kort:url", "hashchange", "popstate", "storage"];
  events.forEach((event) => window.addEventListener(event, update));
  return () => events.forEach((event) => window.removeEventListener(event, update));
}

function destination() {
  const href = moveUrl(getBrand().id, window.location);
  if (!href) return null;
  try {
    if (localStorage.getItem(storageKey) === "1") return null;
  } catch {}
  return href;
}

export function MoveBanner({ map = false }: { map?: boolean }) {
  const path = usePathname();
  const href = useSyncExternalStore(subscribe, destination, () => null);
  const [closed, setClosed] = useState(false);
  const saved = useOfflineStore((s) => s.areas.length > 0);
  if (!href || closed || (path === "/") !== map) return null;

  function close() {
    setClosed(true);
    try {
      localStorage.setItem(storageKey, "1");
    } catch {}
    const target = document.querySelector<HTMLElement>("main, h1");
    if (target) {
      target.tabIndex = -1;
      target.focus({ preventScroll: true });
    }
  }

  return (
    <aside
      aria-label="Ny adresse til kortet"
      className={map
        ? "absolute inset-x-3 top-24 z-[2] mx-auto w-fit max-w-[calc(100%-1.5rem)] max-md:top-16 max-md:[[role=note]+&]:top-24 min-[620px]:max-md:landscape:inset-x-auto min-[620px]:max-md:landscape:left-16 min-[620px]:max-md:landscape:top-2 min-[620px]:max-md:landscape:max-w-[calc(50%-5.5rem)]"
        : "relative z-10"}
    >
      <div className="flex items-center justify-center gap-1 rounded border border-border bg-surface pl-3 pr-1 text-sm leading-snug text-foreground shadow-sm">
        <div>
          <a className="flex min-h-11 items-center py-1 focus-visible:outline-2" href={href}>
            <span>Vi hedder nu Topokortet. <span className={LINK_CLASS}>{TOPO_HOST}</span></span>
          </a>
          {saved && <p className="pb-2">Offlinekort bliver på {LEGACY_HOST}. Hent dem igen på {TOPO_HOST}.</p>}
        </div>
        <button type="button" aria-label="Luk beskeden om ny adresse" onClick={close}
          className="size-11 shrink-0 rounded text-xl hover:bg-surface-secondary focus-visible:outline-2">
          <span aria-hidden="true">×</span>
        </button>
      </div>
    </aside>
  );
}
