import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { PathText } from ".";

describe("PathText", () => {
  it("puts a break opportunity after each slash and no character", () => {
    const { container } = render(<PathText text="app/go-go-gin/config/app.env:3" />);

    expect(container.querySelectorAll("wbr")).toHaveLength(3);
    expect(container.textContent).toBe("app/go-go-gin/config/app.env:3");
  });

  it("breaks after a leading and a trailing slash too, and not inside a segment", () => {
    const { container } = render(<PathText text="/opt/data/" />);

    expect(container.querySelectorAll("wbr")).toHaveLength(2);
    expect(container.innerHTML).toBe("/<wbr>opt/<wbr>data/");
  });

  it("leaves a text without a slash as it is", () => {
    const { container } = render(<PathText text="feature-17593" />);

    expect(container.querySelector("wbr")).toBeNull();
    expect(container.textContent).toBe("feature-17593");
  });
});
