import { beforeEach, describe, expect, it } from "vitest";
import { createMockedContext } from "../../../../__mocks__/context.js";
import { makeJwt } from "../../../../__mocks__/token.js";
import { createCaller } from "../../../../routers/index.js";

describe("auth.assistantConnection", () => {
  let mockContext: ReturnType<typeof createMockedContext>;

  beforeEach(() => {
    mockContext = createMockedContext();
  });

  const withIdToken = (idToken: string) => {
    mockContext.session.user!.secret = {
      idToken,
      idTokenExpiresAt: Date.now() + 60_000,
      accessToken: makeJwt({ exp: 2_000_003_600 }),
      accessTokenExpiresAt: 2_000_003_600_000,
      refreshToken: "",
    };
  };

  it("gives the API address, the session ID token and the exp claim of that token", async () => {
    const idToken = makeJwt({ exp: 2_000_000_000 });
    withIdToken(idToken);
    mockContext.portalUrl = "https://portal.example.com";

    const result = await createCaller(mockContext).auth.assistantConnection();

    expect(result).toEqual({
      apiUrl: "https://portal.example.com",
      token: idToken,
      tokenExpiresAt: 2_000_000_000_000,
    });
  });

  it("gives the API address with no path and no trailing slash", async () => {
    withIdToken(makeJwt({ exp: 2_000_000_000 }));
    mockContext.portalUrl = "https://portal.example.com:8443/some/path/";

    const result = await createCaller(mockContext).auth.assistantConnection();

    expect(result.apiUrl).toBe("https://portal.example.com:8443");
  });

  it("gives no expiry time for a token with no exp claim", async () => {
    withIdToken(makeJwt({ sub: "system:serviceaccount:krci:ci" }));

    const result = await createCaller(mockContext).auth.assistantConnection();

    expect(result.tokenExpiresAt).toBeNull();
  });

  it("rejects a call with no session and no bearer token", async () => {
    mockContext.session.user = undefined;

    await expect(createCaller(mockContext).auth.assistantConnection()).rejects.toMatchObject({
      code: "UNAUTHORIZED",
    });
  });
});
