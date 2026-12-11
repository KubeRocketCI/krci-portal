import type { ReactElement } from "react";
import { defaultParseSearch } from "@tanstack/react-router";
import { screen, within } from "@testing-library/react";
import type { ScanFinding } from "@my-project/shared";
import { describe, expect, it, vi } from "vitest";
import { renderWithRouter } from "@/test/utils/router";
import { recordedCodebase } from "@/modules/platform/codebases/pages/details/components/SecurityFindingsTab/__fixtures__/seed";
import { recordedPage } from "@/modules/platform/security/pages/vulnerabilities/__fixtures__/seed";
import { FOUND_IN_SHARE, FindingsTable } from ".";

// The routes of the links pull in the tRPC client; the table needs only their paths.
vi.mock("@/core/router/routes", () => ({ routeSecurity: {} }));
// The recorded fixtures import the hooks that read them, which import the client.
vi.mock("@/core/providers/trpc", () => ({ useTRPCClient: vi.fn() }));
vi.mock("@/core/providers/trpc/handleAuthError", () => ({ handleAuthError: vi.fn() }));
vi.mock("@/k8s/store", () => ({
  useClusterStore: (select: (state: { clusterName: string }) => unknown) => select({ clusterName: "in-cluster" }),
}));

function finding(overrides: Partial<ScanFinding> = {}): ScanFinding {
  return {
    title: "CVE-2026-0001 in libssl 3.0.1",
    severity: "High",
    active: true,
    mitigated: false,
    falsePositive: false,
    outOfScope: false,
    riskAccepted: false,
    underReview: false,
    date: null,
    componentName: "libssl",
    componentVersion: "3.0.1",
    vulnerabilityIds: ["CVE-2026-0001"],
    filePath: null,
    line: null,
    fixAvailable: true,
    fixVersion: "3.0.2",
    url: "https://dd.test/finding/1",
    ...overrides,
  };
}

const headers = () => screen.getAllByRole("columnheader").map((header) => header.textContent);
const bodyRows = () => screen.getAllByRole("row").slice(1);

/** Each row names its finding, the component and the version once, in a cell of their own. */
function expectEachValueOnce(findings: ScanFinding[]) {
  expect(bodyRows()).toHaveLength(findings.length);
  findings.forEach((row, index) => {
    const cells = within(bodyRows()[index]);
    expect(
      cells.getAllByText(row.vulnerabilityIds.length > 0 ? row.vulnerabilityIds.join(", ") : row.title)
    ).toHaveLength(1);
    if (row.componentName) {
      expect(cells.getAllByText(row.componentName)).toHaveLength(1);
    }
    if (row.componentVersion) {
      expect(cells.getAllByText(row.componentVersion)).toHaveLength(1);
    }
  });
}

/** The component is a link, so the router has to be there before the table is. */
async function renderTable(table: ReactElement) {
  renderWithRouter(table);
  await screen.findByRole("table");
}

describe("FindingsTable", () => {
  describe("the columns of the image level", () => {
    it("has no Finding column: the id, the component and the fix have a cell of their own", async () => {
      await renderTable(<FindingsTable findings={[finding()]} level="image" caption="Findings" />);

      expect(headers()).toEqual(["Severity", "Vulnerability", "Component", "Fix"]);
    });

    it("prints the id, the component and the version once in a row", async () => {
      await renderTable(<FindingsTable findings={[finding()]} level="image" caption="Findings" />);

      const row = within(bodyRows()[0]);
      expect(row.getAllByText(/CVE-2026-0001/)).toHaveLength(1);
      expect(row.getAllByText(/libssl/)).toHaveLength(1);
      expect(row.getAllByText(/3\.0\.1/)).toHaveLength(1);
    });

    it("draws the id as the link to the finding in DefectDojo, named by its text and where it opens", async () => {
      await renderTable(<FindingsTable findings={[finding()]} level="image" caption="Findings" />);

      const link = screen.getByRole("link", { name: "CVE-2026-0001 (opens DefectDojo in a new tab)" });
      expect(link).toHaveAttribute("href", "https://dd.test/finding/1");
      expect(link).toHaveAttribute("target", "_blank");
    });

    it("lets the id wrap in full beside the text of its row, not clamp it to a line", async () => {
      await renderTable(<FindingsTable findings={[finding()]} level="image" caption="Findings" />);

      const link = screen.getByRole("link", { name: "CVE-2026-0001 (opens DefectDojo in a new tab)" });
      expect(link).toHaveClass("h-auto");
      expect(within(link).getByText("CVE-2026-0001")).toHaveClass("line-clamp-none");
    });

    it("draws no icon column: the id is the way to DefectDojo", async () => {
      await renderTable(<FindingsTable findings={[finding()]} level="image" caption="Findings" />);

      expect(screen.queryByRole("columnheader", { name: "DefectDojo" })).not.toBeInTheDocument();
      expect(screen.getAllByRole("link")).toHaveLength(1);
    });

    it("joins the ids of a finding with more than one into the one link", async () => {
      await renderTable(
        <FindingsTable
          findings={[finding({ vulnerabilityIds: ["CVE-2026-0001", "GHSA-xxxx-yyyy"] })]}
          level="image"
          caption="Findings"
        />
      );

      expect(
        screen.getByRole("link", { name: "CVE-2026-0001, GHSA-xxxx-yyyy (opens DefectDojo in a new tab)" })
      ).toBeInTheDocument();
    });

    it("names a finding with no id by its title: no finding loses its only name", async () => {
      await renderTable(
        <FindingsTable
          findings={[finding({ vulnerabilityIds: [], title: "Outdated base image" })]}
          level="image"
          caption="Findings"
        />
      );

      expect(
        screen.getByRole("link", { name: "Outdated base image (opens DefectDojo in a new tab)" })
      ).toBeInTheDocument();
    });

    it("shows the title of a finding with no id as plain text in the panel of a scan: its icon opens DefectDojo", async () => {
      await renderTable(
        <FindingsTable
          findings={[finding({ vulnerabilityIds: [], title: "Outdated base image" })]}
          level="image"
          vulnerabilityLevel="image"
          caption="Findings"
        />
      );

      expect(screen.getByText("Outdated base image").closest("a")).toBeNull();
      expect(
        screen.getByRole("link", { name: "Finding Outdated base image (opens DefectDojo in a new tab)" })
      ).toBeInTheDocument();
    });
  });

  describe("a finding that is not active", () => {
    const triaged = finding({ active: false, falsePositive: true, riskAccepted: true });

    it("strikes the id through and says why under it, in the cell of the id", async () => {
      await renderTable(<FindingsTable findings={[triaged]} level="image" caption="Findings" />);

      const cell = within(bodyRows()[0]).getAllByRole("cell")[1];
      expect(within(cell).getByRole("link")).toHaveClass("line-through");
      expect(within(cell).getByText("False positive")).toBeInTheDocument();
      expect(within(cell).getByText("Risk accepted")).toBeInTheDocument();
    });

    it("is muted by its text colour, not by opacity: 60 % opacity fails the contrast check", async () => {
      await renderTable(<FindingsTable findings={[triaged]} level="image" caption="Findings" />);

      const row = bodyRows()[0];
      expect(row).toHaveClass("text-muted-foreground");
      expect(row.className).not.toMatch(/opacity/);
    });

    it("leaves an active finding in the colour of the page", async () => {
      await renderTable(<FindingsTable findings={[finding()]} level="image" caption="Findings" />);

      expect(bodyRows()[0]).not.toHaveClass("text-muted-foreground");
      expect(within(bodyRows()[0]).getByRole("link")).not.toHaveClass("line-through");
    });
  });

  describe("the columns of the code level", () => {
    const secret = finding({
      title: "Secret Detected in /app/fixture-0.env - Fixture Secret 2-0",
      filePath: "/app/fixture-0.env",
      line: 7,
      vulnerabilityIds: [],
      componentName: null,
      componentVersion: null,
      fixAvailable: null,
      fixVersion: null,
    });

    it("has the Rule and the File : line, and nothing of the image level", async () => {
      await renderTable(<FindingsTable findings={[secret]} level="code" caption="Findings" />);

      expect(headers()).toEqual(["Severity", "Rule", "File : line"]);
    });

    it("draws the rule without its file as the link to DefectDojo, named by the text it shows and described by the whole title", async () => {
      await renderTable(<FindingsTable findings={[secret]} level="code" caption="Findings" />);

      const link = screen.getByRole("link", {
        name: "Secret Detected - Fixture Secret 2-0 (opens DefectDojo in a new tab)",
      });
      expect(link).toHaveTextContent("Secret Detected - Fixture Secret 2-0");
      expect(link).toHaveAccessibleDescription(secret.title);
      expect(within(bodyRows()[0]).getByText("/app/fixture-0.env:7")).toBeInTheDocument();
    });

    it("lets the rule wrap in full, not clamp it to a line", async () => {
      await renderTable(<FindingsTable findings={[secret]} level="code" caption="Findings" />);

      const link = screen.getByRole("link", {
        name: "Secret Detected - Fixture Secret 2-0 (opens DefectDojo in a new tab)",
      });
      expect(link).toHaveClass("h-auto");
      expect(within(link).getByText("Secret Detected - Fixture Secret 2-0")).toHaveClass("line-clamp-none");
    });

    it("breaks a long path at its separators and inside a token only when the token is wider than the cell", async () => {
      await renderTable(<FindingsTable findings={[secret]} level="code" caption="Findings" />);

      const path = within(bodyRows()[0]).getByText("/app/fixture-0.env:7");
      expect(path).toHaveClass("break-words");
      expect(path).not.toHaveClass("break-all");
      expect(path.querySelectorAll("wbr")).toHaveLength(2);
    });
  });

  describe("the extra column", () => {
    it("comes after the columns of the level, with the header it gives", async () => {
      await renderTable(
        <FindingsTable
          findings={[finding()]}
          level="image"
          caption="Findings"
          extraColumn={{ id: "foundIn", header: "Found in", cell: () => "demo-app" }}
        />
      );

      expect(headers()).toEqual(["Severity", "Vulnerability", "Component", "Fix", "Found in"]);
      expect(within(bodyRows()[0]).getByText("demo-app")).toBeInTheDocument();
    });
  });

  describe("the scan of a finding, which a list of two scans names under the id", () => {
    const scanTypeOf = (row: { scan?: string }) => row.scan ?? null;
    const trivy = { ...finding({ url: "https://dd.test/finding/1" }), scan: "Trivy Scan" };
    const grype = {
      ...finding({ url: "https://dd.test/finding/2", vulnerabilityIds: ["CVE-2026-0002"] }),
      scan: "Anchore Grype",
    };

    it("prints the scan under the id of every row when the rows hold two scans", async () => {
      await renderTable(
        <FindingsTable findings={[trivy, grype]} level="image" caption="Findings" scanTypeOf={scanTypeOf} />
      );

      expect(within(bodyRows()[0]).getByText("Trivy Scan")).toBeInTheDocument();
      expect(within(bodyRows()[1]).getByText("Anchore Grype")).toBeInTheDocument();
    });

    it("prints nothing when the rows hold one scan: the second line would say the same on every row", async () => {
      await renderTable(
        <FindingsTable
          findings={[trivy, { ...trivy, url: "https://dd.test/finding/3" }]}
          level="image"
          caption="Findings"
          scanTypeOf={scanTypeOf}
        />
      );

      expect(screen.queryByText("Trivy Scan")).not.toBeInTheDocument();
    });

    it("prints nothing for a table that gives no scan: the scan panel of a project never names one", async () => {
      await renderTable(<FindingsTable findings={[trivy, grype]} level="image" caption="Findings" />);

      expect(screen.queryByText("Trivy Scan")).not.toBeInTheDocument();
      expect(screen.queryByText("Anchore Grype")).not.toBeInTheDocument();
    });
  });

  describe("with the level of a vulnerability list", () => {
    it("keeps the icon column, so a row keeps a way to DefectDojo", async () => {
      await renderTable(
        <FindingsTable findings={[finding()]} level="image" caption="Findings" vulnerabilityLevel="runtime" />
      );

      expect(headers()).toEqual(["Severity", "Vulnerability", "Component", "Fix", "DefectDojo"]);
      expect(
        screen.getByRole("link", { name: "Finding CVE-2026-0001 in libssl 3.0.1 (opens DefectDojo in a new tab)" })
      ).toHaveAttribute("href", "https://dd.test/finding/1");
    });

    it("draws the id of an active finding as the link to the list of that level, with the id as its search", async () => {
      await renderTable(
        <FindingsTable findings={[finding()]} level="image" caption="Findings" vulnerabilityLevel="runtime" />
      );

      const link = screen.getByRole("link", { name: "CVE-2026-0001, Vulnerabilities list at the Runtime level" });
      expect(link.getAttribute("href")).toContain("/security/trivy/vulnerabilities");
      expect(link.getAttribute("href")).toContain("level=runtime");
      expect(link.getAttribute("href")).toContain("search=CVE-2026-0001");
      expect(link).not.toHaveAttribute("target");
    });

    it("carries the level and the search and nothing else, so the list opens as if the owner had typed the id", async () => {
      await renderTable(
        <FindingsTable findings={[finding()]} level="image" caption="Findings" vulnerabilityLevel="image" />
      );

      const query = new URL(
        screen
          .getByRole("link", { name: "CVE-2026-0001, Vulnerabilities list at the Image level" })
          .getAttribute("href") ?? "",
        "http://x"
      ).searchParams;
      expect([...query.keys()].sort()).toEqual(["level", "search"]);
    });

    it("keeps an id with a colon or only digits whole in the search", async () => {
      await renderTable(
        <FindingsTable
          findings={[
            finding({
              title: "GHSA:abcd 68121 in libssl 3.0.1",
              vulnerabilityIds: ["GHSA:abcd", "68121"],
              url: "https://dd.test/finding/9",
            }),
          ]}
          level="image"
          caption="Findings"
          vulnerabilityLevel="image"
        />
      );

      // The router writes a text that reads as a number in quotes; its own parser reads it back as the text.
      const searchOf = (name: string) =>
        (
          defaultParseSearch(
            new URL(screen.getByRole("link", { name }).getAttribute("href") ?? "", "http://x").search
          ) as {
            search: unknown;
          }
        ).search;
      expect(searchOf("GHSA:abcd, Vulnerabilities list at the Image level")).toBe("GHSA:abcd");
      expect(searchOf("68121, Vulnerabilities list at the Image level")).toBe("68121");
    });

    it("draws an id that the title does not hold as text: a search for it would find nothing", async () => {
      await renderTable(
        <FindingsTable
          findings={[finding({ vulnerabilityIds: ["CVE-2026-0001", "GHSA-not-in-title"] })]}
          level="image"
          caption="Findings"
          vulnerabilityLevel="image"
        />
      );

      expect(screen.getByRole("link", { name: /^CVE-2026-0001, / })).toBeInTheDocument();
      expect(screen.queryByRole("link", { name: /GHSA-not-in-title/ })).not.toBeInTheDocument();
      expect(screen.getByText("GHSA-not-in-title")).toBeInTheDocument();
    });

    it("draws the id of a finding that is not active as plain struck-through text: the link would open an empty Active list", async () => {
      await renderTable(
        <FindingsTable
          findings={[finding({ active: false, falsePositive: true })]}
          level="image"
          caption="Findings"
          vulnerabilityLevel="runtime"
        />
      );

      expect(screen.queryByRole("link", { name: /^CVE-2026-0001, / })).not.toBeInTheDocument();
      expect(screen.getByText("CVE-2026-0001")).toHaveClass("line-through");
    });
  });

  describe("the recorded findings of both consumers", () => {
    it("print the id, the component and the version once in every row of the list page", async () => {
      const { output } = recordedPage("runtimeDefault").list;
      if (output.state !== "data") throw new Error("The recording holds no data");

      await renderTable(<FindingsTable findings={output.findings} level="image" caption="Findings" />);

      expectEachValueOnce(output.findings);
    });

    it("draw the findings of the scan panel of a project with the same columns and no repeated value", async () => {
      const { scanFindings } = recordedCodebase("testGoApp");
      const page = scanFindings
        .map(({ output }) => output)
        .find((output) => output.state === "data" && output.findings.length > 0);
      if (page?.state !== "data") throw new Error("The recording holds no page of findings");

      await renderTable(<FindingsTable findings={page.findings} level="image" caption="Findings" />);

      expect(headers()).toEqual(["Severity", "Vulnerability", "Component", "Fix"]);
      expectEachValueOnce(page.findings);
    });
  });

  describe("the widths of the columns", () => {
    const foundIn = { id: "foundIn", header: "Found in", share: FOUND_IN_SHARE, cell: () => null };

    /** The width of each column header that has a share, in per cent, and the number of headers that have a width class. */
    function drawnShares() {
      const headers = screen.getAllByRole("columnheader");
      return {
        shares: headers.map((header) => parseFloat(header.style.width)).filter((share) => !Number.isNaN(share)),
        fixed: headers.filter((header) => /\bw-\d+\b/.test(header.className)).length,
        free: headers.filter((header) => header.style.width === "" && !/\bw-\d+\b/.test(header.className)).length,
      };
    }

    it("make 100 per cent beside the fixed Severity column, with the Found in column of the lists", async () => {
      await renderTable(
        <FindingsTable findings={[finding()]} level="image" caption="Findings" extraColumn={foundIn} />
      );

      const { shares } = drawnShares();
      expect(shares).toHaveLength(4);
      expect(shares.reduce((sum, share) => sum + share, 0)).toBeCloseTo(100, 1);
    });

    it("give the panel of a scan Vulnerability 22 % and Component 38 %, Severity 96 px and the icon 64 px at the right, and Fix the rest", async () => {
      await renderTable(
        <FindingsTable findings={[finding()]} level="image" caption="Findings" vulnerabilityLevel="image" />
      );

      const headers = screen.getAllByRole("columnheader");
      expect(headers.map((header) => header.style.width)).toEqual(["", "22%", "38%", "", ""]);
      expect(headers[0]).toHaveClass("w-24");
      expect(headers[3].className).not.toMatch(/\bw-\d+\b/);
      expect(headers[4]).toHaveClass("w-16", "text-right");
      expect(within(bodyRows()[0]).getAllByRole("cell")[4]).toHaveClass("text-right");
    });

    it("leave the Rule column free to take the rest at Code", async () => {
      await renderTable(<FindingsTable findings={[finding()]} level="code" caption="Findings" extraColumn={foundIn} />);

      const { shares, free } = drawnShares();
      expect(free).toBe(1);
      expect(shares).toEqual([22, 38]);
    });
  });
});
