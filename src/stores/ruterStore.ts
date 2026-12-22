import { create } from "zustand";
import type { RouteDetail } from "@/lib/ruter/catalogue";
import { DEFAULT_FILTERS, type RouteFilters } from "@/lib/ruter/filter";
import { loadRoute } from "@/lib/ruter/load";

interface RuterStore {
  /** Route lines on the map (switched on when the Ruter panel opens). */
  showLayer: boolean;
  filters: RouteFilters;
  /** Key ("dk/geofa-…") of the chosen route, set at once; `selected` follows when loaded. */
  selectedKey: string | null;
  selected: RouteDetail | null;
  loading: boolean;
  error: string | null;
  /** Keys of the routes the list's filters match, for the map; null shows all of the chosen type. */
  matchKeys: string[] | null;
  /** Set by a choice in the list, so the detail view takes keyboard focus once it shows. */
  focusDetail: boolean;
  setMatchKeys: (keys: string[] | null) => void;
  setShowLayer: (show: boolean) => void;
  setFilters: (patch: Partial<RouteFilters>) => void;
  /** Choose a route (null to clear). Resolves with the loaded route, or null. */
  select: (key: string | null) => Promise<RouteDetail | null>;
}

export const useRuterStore = create<RuterStore>()((set, get) => ({
  showLayer: false,
  filters: DEFAULT_FILTERS,
  selectedKey: null,
  selected: null,
  loading: false,
  error: null,
  matchKeys: null,
  focusDetail: false,
  setMatchKeys: (matchKeys) => set({ matchKeys }),
  setShowLayer: (showLayer) => set({ showLayer }),
  setFilters: (patch) => set((s) => ({ filters: { ...s.filters, ...patch } })),
  select: async (key) => {
    if (!key) {
      set({ selectedKey: null, selected: null, loading: false, error: null });
      return null;
    }
    set({ selectedKey: key, loading: true, error: null });
    try {
      const route = await loadRoute(key);
      if (get().selectedKey !== key) return null; // another route was chosen meanwhile
      set({ selected: route, loading: false });
      return route;
    } catch {
      if (get().selectedKey === key) set({ selected: null, loading: false, error: "Ruten kunne ikke hentes. Prøv igen om lidt." });
      return null;
    }
  },
}));
