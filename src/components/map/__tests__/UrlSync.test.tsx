// @vitest-environment-options {"url":"https://kort.solaris.dk/"}
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { UrlSync } from "../UrlSync";

it("rewrites Solaris map URLs without a fragment or migration event", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubEnv("NEXT_PUBLIC_BRAND", "solaris");
  history.replaceState(null, "", "/?l=dtk#tur");
  const notify = vi.fn();
  window.addEventListener("kort:url", notify);
  const root = createRoot(document.createElement("div"));
  try {
    await act(async () => root.render(<UrlSync />));
    expect(location.hostname).toBe("kort.solaris.dk");
    expect(new URLSearchParams(location.search).has("c")).toBe(true);
    expect(location.hash).toBe("");
    expect(notify).not.toHaveBeenCalled();
  } finally {
    await act(async () => root.unmount());
    window.removeEventListener("kort:url", notify);
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  }
});
