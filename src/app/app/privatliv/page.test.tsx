import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import AppPrivacyPage from "./page";

describe("App privacy policy", () => {
  it.each([
    ["Køb i appen", "da"],
    ["Purchases in the app", "en"],
  ])("discloses RevenueCat under %s", (title, language) => {
    const container = document.createElement("div");
    container.innerHTML = renderToStaticMarkup(<AppPrivacyPage />);
    const english = container.querySelector("#english")!;
    const headings = container.querySelectorAll("h2, h3");
    const heading = Array.from(headings).find(
      (element) =>
        element.textContent === title &&
        english.contains(element) === (language === "en"),
    );

    expect(heading).toBeDefined();
    expect(heading?.parentElement?.textContent).toContain("RevenueCat");
  });
});
