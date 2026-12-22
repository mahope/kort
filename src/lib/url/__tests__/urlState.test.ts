import { describe, it, expect } from "vitest";
import { serializeState, deserializeState } from "../urlState";

describe("serializeState → deserializeState round-trip", () => {
  it("preserves a full state through a round-trip", () => {
    const input = {
      lat: 56.15678,
      lng: 10.21079,
      zoom: 12.3,
      bearing: 45,
      baseLayer: "ortofoto" as const,
      style: "moerkt" as const,
      scale: 25000,
      paperFormat: "A3" as const,
      orientation: "landscape" as const,
      dpi: 200 as const,
    };
    const round = deserializeState(serializeState(input));

    expect(round.lat).toBeCloseTo(input.lat, 4);
    expect(round.lng).toBeCloseTo(input.lng, 4);
    expect(round.zoom).toBeCloseTo(input.zoom, 1);
    expect(round.bearing).toBe(45);
    expect(round.baseLayer).toBe("ortofoto");
    expect(round.style).toBe("moerkt");
    expect(round.scale).toBe(25000);
    expect(round.paperFormat).toBe("A3");
    expect(round.orientation).toBe("landscape");
    expect(round.dpi).toBe(200);
  });

  it("preserves no base map with 5 m contours and scale 1:5.000", () => {
    const state = {
      baseLayer: "none",
      overlays: [{ id: "kurver5", opacity: 1 }],
      scale: 5000,
    } as const;
    expect(deserializeState(serializeState({ ...state, overlays: [...state.overlays] }))).toMatchObject(state);
  });

  it("omits bearing when zero", () => {
    const qs = serializeState({ bearing: 0 });
    expect(qs).not.toContain("b=");
  });

  it("uses short codes for layer and style", () => {
    const qs = serializeState({ baseLayer: "skaermkort", style: "klassisk" });
    expect(qs).toContain("l=sk");
    expect(qs).toContain("v=kl");
  });
});

describe("overlays / UTM grid / multipage in URL", () => {
  it("round-trips enabled overlays with opacity", () => {
    const qs = serializeState({
      overlays: [
        { id: "contours", opacity: 1 },
        { id: "hillshade", opacity: 0.5 },
      ],
    });
    expect(qs).toContain("ov=");
    const round = deserializeState(qs);
    expect(round.overlays).toEqual([
      { id: "contours", opacity: 1 },
      { id: "hillshade", opacity: 0.5 },
    ]);
  });

  it("leaves the opacity to the layer's default when a hand-written link gives none", () => {
    // ov=sm,hb used to mean 100 %, so the grey seabed relief covered the depths.
    expect(deserializeState("ov=sm,hb-30").overlays).toEqual([
      { id: "soemaerker" },
      { id: "havbund", opacity: 0.3 },
    ]);
  });

  it("omits the overlay param when none are enabled", () => {
    expect(serializeState({ overlays: [] })).not.toContain("ov=");
  });

  it("ignores unknown overlay codes", () => {
    expect(deserializeState("ov=zz-100").overlays).toBeUndefined();
  });

  it("round-trips the UTM grid flag", () => {
    expect(serializeState({ showUtmGrid: true })).toContain("g=1");
    expect(deserializeState("g=1").showUtmGrid).toBe(true);
    expect(deserializeState("").showUtmGrid).toBeUndefined();
  });

  it("round-trips UTM grid options (spacing, labels, format, zone)", () => {
    const qs = serializeState({
      showUtmGrid: true,
      gridSpacing: 1000,
      showGridLabels: false,
      gridLabelFormat: "full",
      utmZoneMode: "std",
    });
    const round = deserializeState(qs);
    expect(round.gridSpacing).toBe(1000);
    expect(round.showGridLabels).toBe(false);
    expect(round.gridLabelFormat).toBe("full");
    expect(round.utmZoneMode).toBe("std");
  });

  it("keeps grid defaults out of the URL and ignores bad spacings", () => {
    const qs = serializeState({
      showUtmGrid: true,
      gridSpacing: "auto",
      showGridLabels: true,
      gridLabelFormat: "short",
      utmZoneMode: "dk",
    });
    expect(qs).toBe("g=1");
    expect(serializeState({ showUtmGrid: false, gridSpacing: 1000 })).not.toContain("gs=");
    expect(deserializeState("g=1&gs=1234").gridSpacing).toBeUndefined();
    expect(deserializeState("g=1&gs=100").gridSpacing).toBe(100);
  });

  it("round-trips multipage grid settings", () => {
    const qs = serializeState({ multiPage: true, gridCols: 3, gridRows: 2 });
    const round = deserializeState(qs);
    expect(round.multiPage).toBe(true);
    expect(round.gridCols).toBe(3);
    expect(round.gridRows).toBe(2);
  });

  it("ignores out-of-range grid dimensions", () => {
    const round = deserializeState("mp=1&gc=99&gr=0");
    expect(round.multiPage).toBe(true);
    expect(round.gridCols).toBeUndefined();
    expect(round.gridRows).toBeUndefined();
  });
});

describe("deserializeState validation", () => {
  it("ignores an unknown base layer code", () => {
    expect(deserializeState("l=bogus").baseLayer).toBeUndefined();
  });

  it("ignores an unknown style code", () => {
    expect(deserializeState("v=bogus").style).toBeUndefined();
  });

  it("accepts a full layer value as well as its code", () => {
    expect(deserializeState("l=of").baseLayer).toBe("ortofoto");
    expect(deserializeState("l=ortofoto").baseLayer).toBe("ortofoto");
  });

  it("rejects an out-of-whitelist paper format", () => {
    expect(deserializeState("f=A6").paperFormat).toBeUndefined();
    expect(deserializeState("f=A0").paperFormat).toBe("A0");
    expect(deserializeState("f=A4").paperFormat).toBe("A4");
  });

  it("rejects an out-of-whitelist dpi", () => {
    expect(deserializeState("d=999").dpi).toBeUndefined();
    expect(deserializeState("d=300").dpi).toBe(300);
  });

  it("ignores a non-positive scale", () => {
    expect(deserializeState("s=-1").scale).toBeUndefined();
    expect(deserializeState("s=0").scale).toBeUndefined();
  });

  it("ignores malformed center coordinates", () => {
    const state = deserializeState("c=abc,def");
    expect(state.lat).toBeUndefined();
    expect(state.lng).toBeUndefined();
  });
});

describe("coordinate system links", () => {
  it("round trips MGRS, even with the grid hidden", () => {
    expect(deserializeState(serializeState({ gridSystem: "mgrs" })).gridSystem).toBe("mgrs");
  });
  it("keeps old grid links in UTM and ignores unknown systems", () => {
    expect(deserializeState("?g=1").gridSystem).toBe("utm");
    expect(deserializeState("?cs=invalid").gridSystem).toBeUndefined();
  });
  it.each(["dktm1", "dktm2", "dktm3", "dktm4"] as const)("round trips %s", (system) => {
    const qs = serializeState({ gridSystem: system });
    expect(qs).toContain(`cs=${system}`);
    expect(deserializeState(qs).gridSystem).toBe(system);
  });
});

describe("deserializeState validation of numeric params", () => {
  const view = (qs: string) => {
    const s = deserializeState(qs);
    return { lat: s.lat, lng: s.lng, zoom: s.zoom };
  };
  const none = { lat: undefined, lng: undefined, zoom: undefined };

  it.each([[64.18, -51.72], [83.5, -31], [62, -6.77], [64.15, -21.94], [66.5, 25.73]])("accepts Nordic centres %s,%s", (lat, lng) => {
    expect(view(`c=${lat},${lng},13`)).toEqual({ lat, lng, zoom: 13 });
  });
  it("accepts a valid view", () => {
    expect(view("c=56,10,13")).toEqual({ lat: 56, lng: 10, zoom: 13 });
  });
  it("drops latitude 999", () => {
    expect(view("c=999,10,13")).toEqual(none);
  });
  it("drops Infinity coordinates", () => {
    expect(view("c=Infinity,10,5")).toEqual(none);
    expect(view("c=56,-Infinity,5")).toEqual(none);
    expect(view("c=56,10,Infinity")).toEqual(none);
  });
  it("drops zoom 99 and negative zoom", () => {
    expect(view("c=56,10,99")).toEqual(none);
    expect(view("c=56,10,-5")).toEqual(none);
  });
  it("accepts zoom boundaries 0 and 22", () => {
    expect(view("c=56,10,0").zoom).toBe(0);
    expect(view("c=56,10,22").zoom).toBe(22);
    expect(view("c=56,10,22.1")).toEqual(none);
  });
  it("drops longitude beyond 180 and latitude beyond 90", () => {
    expect(view("c=56,181,5")).toEqual(none);
    expect(view("c=91,10,5")).toEqual(none);
    expect(view("c=-91,10,5")).toEqual(none);
  });
  it("drops coordinates outside the map's maxBounds", () => {
    expect(view("c=-33.9,18.4,10")).toEqual(none);
  });
  it("drops empty or non-numeric parts", () => {
    expect(view("c=56,,5")).toEqual(none);
    expect(view("c=56,10,abc")).toEqual(none);
  });
  it("rejects scale 1, 0.0001, 1e12, Infinity and negatives", () => {
    for (const s of ["1", "0.0001", "1e12", "Infinity", "-25000", "0"]) {
      expect(deserializeState(`s=${s}`).scale).toBeUndefined();
    }
  });
  it("accepts presets and custom scale boundaries", () => {
    for (const s of [10000, 25000, 500000, 1000, 1000000]) {
      expect(deserializeState(`s=${s}`).scale).toBe(s);
    }
  });
  it("drops non-finite bearing", () => {
    expect(deserializeState("b=Infinity").bearing).toBeUndefined();
    expect(deserializeState("b=abc").bearing).toBeUndefined();
  });
  it("normalizes huge bearing into [-180, 180]", () => {
    const b = deserializeState("b=1e9").bearing!;
    expect(b).toBeGreaterThanOrEqual(-180);
    expect(b).toBeLessThanOrEqual(180);
  });
  it("normalizes bearing 190, -190, 360 and keeps 180", () => {
    expect(deserializeState("b=190").bearing).toBe(-170);
    expect(deserializeState("b=-190").bearing).toBe(170);
    expect(deserializeState("b=360").bearing).toBe(0);
    expect(deserializeState("b=180").bearing).toBe(180);
    expect(deserializeState("b=-180").bearing).toBe(-180);
  });
});

describe("then/now swipe in URL (sw=<left>,<right>,<pos>)", () => {
  it("writes left, right and the rounded divider position as short codes", () => {
    const qs = new URLSearchParams(serializeState({
      baseLayer: "dtk25",
      swipe: { left: "historisk_hoeje", right: "dtk25", position: 37.6 },
    }));
    expect(qs.get("sw")).toBe("hh,dtk,38");
  });

  it("round-trips and makes the right map the base map", () => {
    const state = deserializeState(serializeState({
      baseLayer: "ortofoto",
      swipe: { left: "historisk_lave", right: "ortofoto", position: 25 },
    }));
    expect(state.swipe).toEqual({ left: "historisk_lave", right: "ortofoto", position: 25 });
    expect(state.baseLayer).toBe("ortofoto");
  });

  it("lets the swipe's right map win over l=", () => {
    const state = deserializeState("l=of&sw=hh,dtk,50");
    expect(state.baseLayer).toBe("dtk25");
  });

  it("accepts full layer names and a missing position (middle)", () => {
    expect(deserializeState("sw=historisk_hoeje,dtk25").swipe).toEqual({ left: "historisk_hoeje", right: "dtk25", position: 50 });
  });

  it.each([
    ["sw=xx,dtk,50", "unknown left map"],
    ["sw=hh,xx,50", "unknown right map"],
    ["sw=ok,dtk,50", "a left map that needs a coverage lookup"],
    ["sw=n,dtk,50", "no map on the left"],
    ["sw=hh,dtk,101", "position over 100"],
    ["sw=hh,dtk,-1", "negative position"],
    ["sw=hh,dtk,abc", "junk position"],
    ["sw=constructor,dtk,50", "an Object key as code"],
  ])("drops %s (%s) and leaves the base map alone", (qs) => {
    const state = deserializeState(`l=of&${qs}`);
    expect(state.swipe).toBeUndefined();
    expect(state.baseLayer).toBe("ortofoto");
  });

  it("writes nothing when the swipe is off", () => {
    expect(serializeState({ baseLayer: "dtk25" })).not.toContain("sw=");
  });
});

describe("orthophoto under the base map in URL (lu=<pct>)", () => {
  it("round-trips the base map's opacity", () => {
    const qs = serializeState({ baseLayer: "okort", photoUnderlay: 0.6 });
    expect(new URLSearchParams(qs).get("lu")).toBe("60");
    expect(deserializeState(qs)).toMatchObject({ baseLayer: "okort", photoUnderlay: 0.6 });
  });

  it("keeps 0 % (only the photo shows)", () => {
    expect(deserializeState(serializeState({ photoUnderlay: 0 })).photoUnderlay).toBe(0);
  });

  it.each(["lu=150", "lu=-5", "lu=x", "lu="])("ignores %s", (qs) => {
    expect(deserializeState(qs).photoUnderlay).toBeUndefined();
  });

  it("writes nothing when off", () => {
    expect(serializeState({ baseLayer: "okort" })).not.toContain("lu=");
  });
});
