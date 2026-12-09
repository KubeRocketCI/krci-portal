import { render, screen } from "@testing-library/react";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ChipLinkAnchor } from "./ChipLinkAnchor";
import { chipLinkName } from "./chipLink";

describe("chipLinkName", () => {
  it("is the visible text alone without a caption or a target description", () => {
    expect(chipLinkName({ visible: "High 2" })).toBe("High 2");
  });

  it("starts with the caption, then the visible text", () => {
    expect(
      chipLinkName({ caption: "Runtime · all containers of krci-demo-dev", visible: "Critical 3, 2 secrets" })
    ).toBe("Runtime · all containers of krci-demo-dev: Critical 3, 2 secrets");
  });

  it("ends with the linkLabel of the target", () => {
    expect(
      chipLinkName({ visible: "High 2, 1 secret", linkLabel: "security findings of test-go-app in demo / dev" })
    ).toBe("High 2, 1 secret, security findings of test-go-app in demo / dev");
  });

  it("keeps a date printed inside the link", () => {
    expect(
      chipLinkName({
        caption: "Code · default branch",
        visible: "Clean, Dec 1, 2026",
        linkLabel: "security findings of test-go-app",
      })
    ).toBe("Code · default branch: Clean, Dec 1, 2026, security findings of test-go-app");
  });

  it("names a bar block by its letter form, then the word and the count", () => {
    expect(
      chipLinkName({ visible: "C 212", expanded: "Critical 212", linkLabel: "vulnerabilities in this Environment" })
    ).toBe("C 212, Critical 212, vulnerabilities in this Environment");
  });

  it("does not repeat a block that prints its word", () => {
    expect(
      chipLinkName({ visible: "Critical 3", expanded: "Critical  3", linkLabel: "vulnerabilities in this Environment" })
    ).toBe("Critical 3, vulnerabilities in this Environment");
  });

  it("names a block that prints nothing by its word and count", () => {
    expect(
      chipLinkName({ visible: "", expanded: "Critical 3", linkLabel: "vulnerabilities in this Environment" })
    ).toBe("Critical 3, vulnerabilities in this Environment");
  });

  it("does not repeat a figure printed with its thousands grouped", () => {
    expect(chipLinkName({ visible: "High 1,604", expanded: "High 1604", linkLabel: "vulnerabilities" })).toBe(
      "High 1,604, vulnerabilities"
    );
  });

  it("names a block of figures in the order figures, counts, scope", () => {
    expect(
      chipLinkName({
        visible: "C 3 H 4 2",
        expanded: "Critical 3, High 4, Medium 4, Low 1, Info 21, Exposed secrets: 2",
        linkLabel: "dev: Runtime · all containers of this Environment",
      })
    ).toBe(
      "C 3 H 4 2, Critical 3, High 4, Medium 4, Low 1, Info 21, Exposed secrets: 2, dev: Runtime · all containers of this Environment"
    );
  });
});

describe("ChipLinkAnchor", () => {
  it("opens an external target in a new tab, named and with no title", () => {
    render(
      <ChipLinkAnchor link={{ href: "https://defectdojo.example/test/7", linkLabel: "x" }} name="High 2, x">
        High 2
      </ChipLinkAnchor>
    );

    const link = screen.getByRole("link", { name: "High 2, x" });
    expect(link).toHaveAttribute("href", "https://defectdojo.example/test/7");
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
    expect(link).not.toHaveAttribute("title");
  });

  it("hands the name and the content to an internal link, which stays in the tab", () => {
    render(
      <ChipLinkAnchor
        link={{ render: (anchor) => <a href="/c/core/security/trivy" {...anchor} /> }}
        name="Critical 3"
        className="chip"
      >
        Critical 3
      </ChipLinkAnchor>
    );

    const link = screen.getByRole("link", { name: "Critical 3" });
    expect(link).toHaveTextContent("Critical 3");
    expect(link).toHaveClass("chip");
    expect(link).not.toHaveAttribute("target");
    expect(link).not.toHaveAttribute("rel");
  });
});

/** A second copy of the link look would drift from this one: a surface imports these classes, never redefines them. */
describe("the chip-link classes", () => {
  const sources = (dir: string): string[] =>
    readdirSync(dir).flatMap((entry) => {
      const path = join(dir, entry);
      if (statSync(path).isDirectory()) return entry === "node_modules" ? [] : sources(path);
      return /\.tsx?$/.test(entry) && !/\.test\.tsx?$/.test(entry) ? [path] : [];
    });
  const files = sources(join(__dirname, "..", "..", "..", "..", "..")).map((path) => readFileSync(path, "utf8"));
  const count = (pattern: RegExp) => files.filter((text) => pattern.test(text)).length;

  it("are each defined once in the client", () => {
    expect(count(/export const CHIP_LINK_CLASS\b/)).toBe(1);
    expect(count(/export const PLAIN_CHIP_LINKS_CLASS\b/)).toBe(1);
  });

  it("are the only place that sets the link decoration switch", () => {
    expect(count(/--chip-link-decoration:/)).toBe(1);
  });
});
