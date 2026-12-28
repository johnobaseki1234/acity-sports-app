import { describe, expect, it } from "vitest";
import { isPublicPage, loginDestination } from "./routes";

describe("protected navigation", () => {
  it.each(["/admin/matches/new", "/scorer/match-1", "/admin"])("keeps %s", path => {
    expect(loginDestination(path)).toBe(path);
  });
  it.each([null, "//example.org", "/admin/../coach", "/admin#fragment", "/login", "https://example.org"])("rejects unrelated destinations", path => {
    expect(loginDestination(path)).toBe("/admin");
  });
  it.each(["/admin", "/coach/demo", "/score/demo", "/scorer/demo", "/reset-password", "/login", "/register"])("excludes %s from analytics", path => {
    expect(isPublicPage(path)).toBe(false);
  });
  it("includes the public match centre", () => expect(isPublicPage("/match/demo")).toBe(true));
});
