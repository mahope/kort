"use client";

import { useEffect } from "react";
import dynamic from "next/dynamic";
import { Sidebar } from "@/components/sidebar/Sidebar";
import { LoadingOverlay } from "@/components/map/LoadingOverlay";
import { MapControls } from "@/components/map/MapControls";
import { SeaBadge } from "@/components/map/SeaNotice";
import { ServiceWindowNotice } from "@/components/map/ServiceWindowNotice";
import { CoordinateReadout } from "@/components/map/CoordinateReadout";
import { ZoomToPrintAreaButton } from "@/components/map/ZoomToPrintAreaButton";
import { KeyboardShortcuts } from "@/components/map/KeyboardShortcuts";
import { UrlSync } from "@/components/map/UrlSync";
import { OfflineBanner } from "@/components/ui/OfflineBanner";
import { MoveBanner } from "@/components/ui/MoveBanner";
import { getBrand } from "@/config/brand";
import { ToastContainer } from "@/components/ui/Toast";
import { registerServiceWorker } from "@/lib/pwa/register";
import { ensureOfflineKeysMigrated } from "@/lib/offline/areas";
import { useUiStore } from "@/stores/uiStore";

const MapContainer = dynamic(
  () =>
    import("@/components/map/MapContainer").then((mod) => mod.MapContainer),
  { ssr: false }
);

export default function Home() {
  const setSidebarOpen = useUiStore((s) => s.setSidebarOpen);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSidebarOpen(false);
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [setSidebarOpen]);

  useEffect(() => {
    registerServiceWorker();
    // Saved areas from before the tile route: move their tiles to the new keys.
    void ensureOfflineKeysMigrated();
  }, []);

  return (
    <div className="relative flex h-screen w-screen supports-[height:100dvh]:h-dvh overflow-hidden">
      <OfflineBanner />
      <Sidebar />
      <main className="relative flex-1" tabIndex={getBrand().id === "mahoje" ? -1 : undefined}>
        <MapContainer />
        {getBrand().id === "mahoje" && <MoveBanner map />}
        <MapControls />
        <SeaBadge />
        <ServiceWindowNotice />
        <CoordinateReadout />
        <ZoomToPrintAreaButton />
        <LoadingOverlay />
      </main>
      <UrlSync />
      <KeyboardShortcuts />
      <ToastContainer />
    </div>
  );
}
