// Data: the answers of both procedures recorded on the testbed (see ../../__fixtures__/seed.ts), state Active unless a
// story says otherwise. Stories named SYNTHETIC use data derived from the recording (../../__fixtures__/synthetic.ts).
// The recording, Code and Image: krci-gitops and test-go-app, each judged by its default branch main. No Code scan has
// a finding. At Image the Trivy Scan of krci-gitops has High 1; test-go-app has Critical 1, High 2 (Trivy Scan) and
// Critical 1, High 1 (Anchore Grype) on its own image, and High 3 (Anchore Grype) on busybox, a third-party image.
// The recording, Runtime: eight namespaces on in-cluster and remote-cluster; argocd (Critical 15, High 180) ranks
// first; krci-demo-dev has two exposed secrets; krci-csdgfs-dev, an Environment, has no namespace product.
import { useEffect, useState } from "react";
import type { Decorator, Meta, StoryObj } from "@storybook/react-vite";
import { QueryClientProvider } from "@tanstack/react-query";
import { RouterProvider, useNavigate, useSearch } from "@tanstack/react-router";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { withAppProviders, withFailingTrpc, withPendingTrpc } from "@sb/index";
import { TRPCContext } from "@/core/providers/trpc/context";
import { trpcHttpClient } from "@/core/providers/trpc/http-client";
import { useClusterStore } from "@/k8s/store";
import { OverviewFilter } from "@/modules/platform/security/components/defectdojo/__fixtures__/filterWrappers";
import { FORBIDDEN_MESSAGE } from "@/modules/platform/security/components/defectdojo/__fixtures__/plays";
import { TEST_CLUSTER_NAME, createTestQueryClient } from "@/test/utils";
import { createTestPageRouter } from "@/test/utils/router";
import { SecurityOverview } from ".";
import { PATH_SECURITY_OVERVIEW_FULL, securityOverviewSearchSchema, tabSearch, type OverviewTab } from "../../route";
import { blockName } from "../../utils/copy";
import { ATTENTION_ROWS } from "../../utils/model";
import {
  OVERVIEW_NAMESPACE,
  recordedAnswers,
  recordedCodebases,
  recordedOutage,
  recordedRuntime,
  seedOverview,
  type OverviewAnswers,
} from "../../__fixtures__/seed";
import {
  CORE_NAMESPACES,
  syntheticClean,
  syntheticCoreVolume,
  syntheticManagedNamespace,
  syntheticNoScanData,
  syntheticOneToolAtCode,
  syntheticThirdPartyImage,
  syntheticUnknownProject,
} from "../../__fixtures__/synthetic";

const meta = {
  title: "Security/Findings Overview",
  component: SecurityOverview,
  parameters: { layout: "fullscreen" },
  tags: ["autodocs"],
  args: { tab: undefined, onTabChange: fn(), namespace: OVERVIEW_NAMESPACE, clusterName: "in-cluster" },
} satisfies Meta<typeof SecurityOverview>;

export default meta;
type Story = StoryObj<typeof meta>;

type Scope = ReturnType<typeof within>;

const seeded = (answers: OverviewAnswers, initialUrl = "/") => [
  withAppProviders({ seedQueryCache: seedOverview(answers), initialUrl, contentWrapper: OverviewFilter }),
];

const block = async (canvas: Scope, name: string): Promise<Scope> =>
  within(await canvas.findByRole("region", { name }));

const CODE = blockName("code");
const IMAGE = blockName("image");
const RUNTIME = blockName("runtime");

/** The projects of the rows of a list, by the names of their links: "test-go-app: Critical 1, High 2 on main". */
const rowNames = (list: HTMLElement) =>
  within(list)
    .getAllByTestId("attention-row")
    .map((row) => row.querySelector("a")?.getAttribute("aria-label")?.split(":")[0] ?? "");

export const Data: Story = {
  decorators: seeded(recordedAnswers("active")),
  play: async ({ canvasElement, step }) => {
    const canvas = within(canvasElement);

    await step("Code: no row and no tool name, the sentence and Clean 2 in one line", async () => {
      const code = await block(canvas, CODE);
      await expect(code.getByText("of 2 projects need attention")).toBeVisible();
      await expect(code.getByText("Clean")).toBeVisible();
      await expect(code.queryAllByTestId("attention-row")).toHaveLength(0);
      await expect(code.getByRole("link", { name: "All projects" })).toBeVisible();
    });

    await step("Image: two of two projects, one sub-group per tool, test-go-app first under Trivy Scan", async () => {
      const image = await block(canvas, IMAGE);
      await expect(image.getByText("of 2 projects need attention")).toBeVisible();
      const trivy = image.getByRole("group", { name: "Image · Trivy Scan · default branch of each project" });
      const grype = image.getByRole("group", { name: "Image · Anchore Grype · default branch of each project" });
      await expect(rowNames(trivy)).toEqual(["test-go-app", "krci-gitops"]);
      await expect(rowNames(grype)).toEqual(["test-go-app"]);
      await expect(
        within(trivy).getByRole("link", { name: /^test-go-app: Critical 1, High 2 on main/ })
      ).toBeInTheDocument();
    });

    await step("Runtime: the tool once in the header, argocd first, the first rows and All namespaces", async () => {
      const runtime = await block(canvas, RUNTIME);
      await expect(runtime.getByText("Trivy Operator Scan · all containers of each namespace")).toBeVisible();
      await expect(runtime.getByText("of 8 namespaces need attention")).toBeVisible();
      await expect(runtime.getByRole("link", { name: "2 exposed secrets" })).toBeVisible();
      const list = runtime.getByRole("list", { name: "Namespaces that need attention, Runtime" });
      const rows = within(list).getAllByTestId("attention-row");
      await expect(rows).toHaveLength(ATTENTION_ROWS);
      await expect(rows[0]).toHaveTextContent("in-cluster / argocd");
      await expect(runtime.getByRole("link", { name: "All namespaces" })).toBeVisible();
    });
  },
};

export const ImageWithAProjectUnderBothTools: Story = {
  decorators: seeded(recordedAnswers("active"), "/?level=image"),
  play: async ({ canvasElement }) => {
    const image = await block(within(canvasElement), IMAGE);
    // Three rows, two projects: K counts test-go-app once.
    await expect(image.getAllByTestId("attention-row")).toHaveLength(3);
    await expect(image.getByText("of 2 projects need attention")).toBeVisible();
    await expect(within(canvasElement).queryByRole("region", { name: CODE })).not.toBeInTheDocument();
  },
};

export const ThirdPartyImageRowSynthetic: Story = {
  decorators: seeded({ runtime: recordedRuntime(), codebases: syntheticThirdPartyImage() }, "/?level=image"),
  play: async ({ canvasElement }) => {
    const image = await block(within(canvasElement), IMAGE);
    const grype = image.getByRole("group", { name: "Image · Anchore Grype · default branch of each project" });
    await expect(within(grype).getByText("busybox")).toBeVisible();
    const trivy = image.getByRole("group", { name: "Image · Trivy Scan · default branch of each project" });
    await expect(within(trivy).queryByText("busybox")).not.toBeInTheDocument();
  },
};

export const OneToolAtCodeSynthetic: Story = {
  decorators: seeded({ runtime: recordedRuntime(), codebases: syntheticOneToolAtCode() }, "/?level=code"),
  play: async ({ canvasElement }) => {
    const code = await block(within(canvasElement), CODE);
    await expect(code.getByText("Semgrep JSON Report · default branch of each project")).toBeVisible();
    await expect(code.queryByRole("heading", { level: 4 })).not.toBeInTheDocument();
    await expect(code.getByText("of 2 projects needs attention")).toBeVisible();
  },
};

export const CleanSynthetic: Story = {
  decorators: seeded(syntheticClean()),
  play: async ({ canvasElement }) => {
    const code = await block(within(canvasElement), CODE);
    await expect(code.getByText("of 2 projects need attention")).toBeVisible();
    await expect(code.getByText("Clean")).toBeVisible();
    await expect(code.queryByText("Semgrep JSON Report", { exact: false })).not.toBeInTheDocument();
  },
};

export const NoScanDataSynthetic: Story = {
  decorators: seeded(syntheticNoScanData()),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByText("The CI security scan has not reported Code findings for the projects in view.")
    ).toBeVisible();
    // The Runtime block and the Namespaces tab say it: the part has no namespace to list.
    await expect(
      canvas.getAllByText("The security operator has not reported Runtime findings for the namespaces in view.")[0]
    ).toBeVisible();
  },
};

/** SYNTHETIC: a managed namespace that is no Environment (`syntheticManagedNamespace`). */
export const ManagedNamespaceSynthetic: Story = {
  decorators: seeded(syntheticManagedNamespace()),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const runtime = await block(canvas, RUNTIME);
    const list = runtime.getByRole("list", { name: "Namespaces that need attention, Runtime" });
    await expect(within(list).getByText("Managed")).toBeVisible();
    await expect(within(list).getAllByText("Managed")).toHaveLength(1);
  },
};

export const FalsePositive: Story = {
  decorators: seeded(recordedAnswers("falsePositive"), "/?state=falsePositive"),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByText(
        "Verdicts and attention cover active findings only. The counts below show false positive findings."
      )
    ).toBeVisible();
    // The Namespaces tab sends the reader to the Runtime list in that state.
    const link = canvas.getByRole("link", { name: "Vulnerabilities" });
    await expect(link.getAttribute("href")).toMatch(/level=runtime/);
    await expect(link.getAttribute("href")).toMatch(/state=falsePositive/);
  },
};

// The filters name no project and no namespace of the recording: every block and both tabs say so.
export const NoMatch: Story = {
  decorators: seeded(
    recordedAnswers("active"),
    "/?codebase=no-such-project&cluster=in-cluster&namespace=no-such-namespace"
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    for (const name of [CODE, IMAGE]) {
      await expect((await block(canvas, name)).getByText("No project matches the filters.")).toBeVisible();
    }
    await expect((await block(canvas, RUNTIME)).getByText("No namespace matches the filters.")).toBeVisible();
    // The Namespaces tab says it too.
    await expect(canvas.getAllByText("No namespace matches the filters.")).toHaveLength(2);
  },
};

// A state other than Active on the Projects tab: the counts of that state, the exposed secrets apart.
export const MitigatedProjectsTab: Story = {
  args: { tab: "codebases" },
  decorators: seeded(recordedAnswers("mitigated"), "/?state=mitigated"),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByRole("table", { name: "Default-branch verdicts by project" })).toBeVisible();
    await expect(canvas.queryByRole("region", { name: CODE })).not.toBeInTheDocument();
  },
};

export const Mitigated: Story = {
  decorators: seeded(recordedAnswers("mitigated"), "/?state=mitigated"),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByText(
        "Verdicts and attention cover active findings only. The counts below show mitigated findings."
      )
    ).toBeVisible();
    await expect(canvas.queryByRole("region", { name: CODE })).not.toBeInTheDocument();
    await expect(
      canvas.getByText("Runtime findings have no Mitigated state: closing a scan mitigates all of its findings.")
    ).toBeVisible();
  },
};

export const ProjectsTabSynthetic: Story = {
  args: { tab: "codebases" },
  decorators: seeded({ runtime: recordedRuntime(), codebases: syntheticUnknownProject() }),
  play: async ({ canvasElement }) => {
    const table = within(
      await within(canvasElement).findByRole("table", { name: "Default-branch verdicts by project" })
    );
    await expect(table.getByText("Default branch unknown")).toBeVisible();
    await expect(table.getByRole("link", { name: /^DefectDojo: Image scan of test-go-app/ })).toBeInTheDocument();
    await expect(table.getAllByRole("columnheader").map((head) => head.textContent)).toEqual([
      "Project",
      "Default branch",
      "Code",
      "Image",
      "Last upload",
    ]);
  },
};

export const NotConfigured: Story = {
  decorators: seeded(recordedOutage("notConfigured")),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText("DefectDojo is not connected")).toBeVisible();
    await expect(canvas.queryByRole("combobox", { name: "Level" })).not.toBeInTheDocument();
  },
};

export const Unreachable: Story = {
  decorators: seeded(recordedOutage("unreachable")),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText("Security findings cannot be loaded.")).toBeVisible();
    await expect(canvas.getAllByRole("button", { name: "Retry" })).toHaveLength(1);
    await expect(canvas.queryByRole("combobox", { name: "Level" })).not.toBeInTheDocument();
  },
};

export const UnreachableRuntimePart: Story = {
  decorators: seeded({ runtime: recordedOutage("unreachable").runtime, codebases: recordedCodebases("active") }),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByText("Runtime findings cannot be loaded. The rest of the page is not affected.")
    ).toBeVisible();
    await expect(canvas.getByRole("region", { name: CODE })).toBeVisible();
    await expect(canvas.getByRole("combobox", { name: "Level" })).toBeVisible();
    // The tab bar draws its tabs as buttons.
    await expect(canvas.getByRole("button", { name: "Projects" })).toBeVisible();
    await expect(canvas.queryByRole("button", { name: "Namespaces" })).not.toBeInTheDocument();
  },
};

export const UnreachableCiPart: Story = {
  decorators: seeded({ runtime: recordedRuntime(), codebases: recordedOutage("unreachable").codebases }),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByText("Code and Image findings cannot be loaded. The rest of the page is not affected.")
    ).toBeVisible();
    await expect(canvas.queryByRole("region", { name: CODE })).not.toBeInTheDocument();
    await expect(canvas.getByRole("region", { name: RUNTIME })).toBeVisible();
    await expect(canvas.getByRole("button", { name: "Namespaces" })).toBeVisible();
    await expect(canvas.queryByRole("button", { name: "Projects" })).not.toBeInTheDocument();
  },
};

export const LoadFailed: Story = {
  decorators: [withFailingTrpc(FORBIDDEN_MESSAGE), withAppProviders({ contentWrapper: OverviewFilter })],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText("Failed to load security findings", {}, { timeout: 10_000 })).toBeVisible();
    await expect(canvas.getByText(FORBIDDEN_MESSAGE)).toBeVisible();
  },
};

export const Loading: Story = {
  decorators: [withPendingTrpc(), withAppProviders({ contentWrapper: OverviewFilter })],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByRole("region", { name: CODE })).toBeVisible();
    await expect(canvas.getByRole("region", { name: RUNTIME })).toBeVisible();
    await expect(canvas.queryByText("Trivy Operator Scan", { exact: false })).not.toBeInTheDocument();
  },
};

/** SYNTHETIC: about the volume of the core cluster (`syntheticCoreVolume`). */
export const CoreVolumeSynthetic: Story = {
  decorators: seeded(syntheticCoreVolume()),
  play: async ({ canvasElement }) => {
    const runtime = await block(within(canvasElement), RUNTIME);
    await expect(runtime.getAllByTestId("attention-row")).toHaveLength(ATTENTION_ROWS);
    await expect(runtime.getByText(`of ${CORE_NAMESPACES} namespaces need attention`)).toBeVisible();
  },
};

/**
 * The page on a route under the root of a router that restores the scroll, as the portal's does: a navigation to a new
 * page scrolls to the top, a link that keeps the scroll does not. The room above the page stands for the portal's
 * header and lets a link of the first block sit in the middle of the window.
 */
function RoutedOverview() {
  const { tab } = useSearch({ strict: false }) as { tab?: OverviewTab };
  const navigate = useNavigate();
  return (
    <OverviewFilter>
      <div className="p-4 pt-[24rem]">
        <SecurityOverview
          tab={tab}
          onTabChange={(next) =>
            void navigate({
              to: PATH_SECURITY_OVERVIEW_FULL,
              params: { clusterName: "in-cluster" },
              search: (previous) => tabSearch(previous, next),
              resetScroll: false,
            })
          }
          namespace={OVERVIEW_NAMESPACE}
          clusterName="in-cluster"
        />
      </div>
    </OverviewFilter>
  );
}

const withRoutedPage = (answers: OverviewAnswers): Decorator =>
  function RoutedPageDecorator() {
    const [queryClient] = useState(() => {
      const client = createTestQueryClient();
      seedOverview(answers)(client);
      return client;
    });
    const [router] = useState(() =>
      createTestPageRouter({
        component: RoutedOverview,
        validateSearch: (search) => securityOverviewSearchSchema.parse(search),
        path: PATH_SECURITY_OVERVIEW_FULL,
        initialUrl: PATH_SECURITY_OVERVIEW_FULL.replace("$clusterName", "in-cluster"),
        scrollRestoration: true,
      })
    );
    useEffect(() => {
      useClusterStore.setState({ clusterName: TEST_CLUSTER_NAME });
    }, []);
    return (
      <TRPCContext.Provider value={trpcHttpClient}>
        <QueryClientProvider client={queryClient}>
          <RouterProvider router={router} />
        </QueryClientProvider>
      </TRPCContext.Provider>
    );
  };

export const RoutedPage: Story = {
  decorators: [withRoutedPage(recordedAnswers("active"))],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const code = await block(canvas, CODE);
    await userEvent.click(code.getByRole("link", { name: "All projects" }));
    await expect(await canvas.findByRole("table", { name: "Default-branch verdicts by project" })).toBeVisible();
    await waitFor(() => expect(canvas.getByTestId("overview-tabs")).toHaveClass("ring-2"));

    await waitFor(() => expect(canvas.getByTestId("overview-tabs")).not.toHaveClass("ring-2"), { timeout: 3000 });
    await userEvent.click((await block(canvas, RUNTIME)).getByRole("link", { name: "All namespaces" }));
    await expect(await canvas.findByRole("table", { name: "Namespaces of cluster in-cluster" })).toBeVisible();
    await waitFor(() => expect(canvas.getByTestId("overview-tabs")).toHaveClass("ring-2"));
  },
};
