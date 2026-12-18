import { describe, expect, it } from "vitest";
import { getApplicationLink } from "./index.js";

describe("getApplicationLink", () => {
  it("gives the page of the applications with the labels of the Deployment, the Environment and the Project", () => {
    expect(getApplicationLink("https://argocd-test.com/", "demo", "dev", "api-app")).toBe(
      "https://argocd-test.com/applications?labels=app.edp.epam.com%2Fpipeline%3Ddemo%2Capp.edp.epam.com%2Fstage%3Ddev%2Capp.edp.epam.com%2Fapp-name%3Dapi-app"
    );
  });

  it("takes the origin only, not the path of the URL", () => {
    expect(getApplicationLink(new URL("https://argocd-test.com/settings"), "demo", "dev", "api-app")).toMatch(
      /^https:\/\/argocd-test\.com\/applications\?/
    );
  });

  it("throws a TypeError for a text that is not a URL", () => {
    expect(() => getApplicationLink("not a url", "demo", "dev", "api-app")).toThrow(TypeError);
  });
});
