import { describe, expect, it } from "vitest";
import { tokenExpiry } from "./expiry";

const EXP_MS = 2_000_000_000_000;

describe("tokenExpiry", () => {
  it("gives the time left before the exp of the token", () => {
    expect(tokenExpiry(EXP_MS, EXP_MS - (4 * 60 + 10) * 1000)).toEqual({
      state: "valid",
      expiresAt: EXP_MS,
      timeLeft: "4 minutes and 10 seconds",
    });
  });

  it("gives at most two units", () => {
    const left = ((20 * 60 + 5) * 60 + 30) * 1000;
    expect(tokenExpiry(EXP_MS, EXP_MS - left)).toMatchObject({ timeLeft: "20 hours and 6 minutes" });
  });

  it("is expired at the exp of the token", () => {
    expect(tokenExpiry(EXP_MS, EXP_MS)).toEqual({ state: "expired", expiresAt: EXP_MS });
  });

  it("is expired after the exp of the token", () => {
    expect(tokenExpiry(EXP_MS, EXP_MS + 1)).toEqual({ state: "expired", expiresAt: EXP_MS });
  });

  it("has no expiry time for a token with no exp", () => {
    expect(tokenExpiry(null, EXP_MS)).toEqual({ state: "none" });
  });
});
