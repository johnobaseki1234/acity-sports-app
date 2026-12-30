import { expect, it } from "vitest";
import { buildRecapCardUrl, publicRecapUrl } from "./recapCard";

it("uses Fenrix for saved fetch cards and new links", () => {
  const saved = "https://res.cloudinary.com/demo/image/fetch/q_auto/old.png";
  expect(publicRecapUrl(saved, "a")).toBe("https://fenrix-sports.vercel.app/recap/a");
  expect(buildRecapCardUrl("a")).toBe(publicRecapUrl(saved, "a"));
});

it("preserves custom artwork", () => {
  const other = "https://example.org/team.png";
  expect(publicRecapUrl(other, "a")).toBe(other);
});
