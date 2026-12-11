import { useState, useCallback, useId } from "react";
import { Card, CardHeader, CardTitle, CardContent } from "@/core/components/ui/card";
import { TabBar } from "@/core/components/TabBar";
import type { Tab } from "@/core/providers/Tabs/components/Tabs/types";
import { getTabElementIds } from "@/core/providers/Tabs/components/Tabs/utils";
import { IssueSeverity } from "@my-project/shared";
import { DataTable } from "@/core/components/Table";
import { useProjectIssues } from "../../hooks/useProjectIssues";
import { useIssuesColumns } from "../../hooks/useIssuesColumns";
import { IssueFilters } from "./IssueFilters";
import { IssueDetailContent } from "./IssueDetailContent";
import { ISSUE_TYPES, ISSUE_TYPE_TABS, IssueTypeTab, ISSUES_PAGE_SIZE } from "./constants";
import { routeSASTProjectDetails, PATH_SAST_PROJECT_DETAILS_FULL, type Search } from "../../route";
import { router } from "@/core/router";

const TABS: Tab[] = ISSUE_TYPE_TABS.map(({ value, label }) => ({ id: value, label, component: null }));

interface IssuesSectionProps {
  projectKey: string;
}

export function IssuesSection({ projectKey }: IssuesSectionProps) {
  const params = routeSASTProjectDetails.useParams();
  const search = routeSASTProjectDetails.useSearch();

  // Convert from 1-indexed URL page to 0-indexed table page
  const urlPage = search.page;
  const page = urlPage !== undefined ? urlPage - 1 : 0;

  const [selectedTab, setSelectedTab] = useState<IssueTypeTab>(ISSUE_TYPES.ALL);
  const [severityFilter, setSeverityFilter] = useState<IssueSeverity[]>([]);
  const [expandedRowIds, setExpandedRowIds] = useState<Set<string | number>>(new Set());
  const tabIdPrefix = useId();
  const tablePanelId = `${tabIdPrefix}-panel`;
  const activeTabIdx = ISSUE_TYPE_TABS.findIndex((tab) => tab.value === selectedTab);

  const queryParams = {
    componentKeys: projectKey,
    resolved: "false" as const,
    types: selectedTab === ISSUE_TYPES.ALL ? undefined : selectedTab,
    severities: severityFilter.length > 0 ? severityFilter.join(",") : undefined,
    p: page + 1, // SonarQube uses 1-indexed pages
    ps: ISSUES_PAGE_SIZE,
  };

  const { data, isLoading, error } = useProjectIssues(queryParams);
  const columns = useIssuesColumns(data?.components);

  const handlePageChange = useCallback(
    (newPage: number) => {
      // Convert from 0-indexed table page to 1-indexed URL page
      const urlPage = newPage + 1;
      router.navigate({
        to: PATH_SAST_PROJECT_DETAILS_FULL,
        params,
        search: (prev) => ({ ...(prev as Search), page: urlPage }),
      });
    },
    [params]
  );

  const handleTabChange = (value: string) => {
    setSelectedTab(value as IssueTypeTab);
    handlePageChange(0);
    // Clear expanded rows when changing tabs
    setExpandedRowIds(new Set());
  };

  const handleSeveritiesChange = (severities: IssueSeverity[]) => {
    setSeverityFilter(severities);
    handlePageChange(0);
    // Clear expanded rows when changing filters
    setExpandedRowIds(new Set());
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Issues</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="border-border border-b">
          <TabBar
            tabs={TABS}
            activeIndex={activeTabIdx}
            onChange={(idx) => handleTabChange(ISSUE_TYPE_TABS[idx].value)}
            idPrefix={tabIdPrefix}
            panelId={tablePanelId}
            aria-label="Issue type"
          />
        </div>

        <div role="tabpanel" id={tablePanelId} aria-labelledby={getTabElementIds(tabIdPrefix, activeTabIdx).tabId}>
          <DataTable
            id="sast-issues-table"
            mode="server"
            data={data?.issues || []}
            columns={columns}
            isLoading={isLoading}
            blockerError={error ? new Error("Failed to load issues. Please try again later.") : null}
            expandable={{
              getRowId: (issue) => issue.key,
              getRowName: (issue) => issue.message,
              expandedRowIds,
              onExpandedRowsChange: setExpandedRowIds,
              expandedRowRender: (issue) => <IssueDetailContent issue={issue} components={data?.components} />,
            }}
            slots={{
              header: {
                component: <IssueFilters severities={severityFilter} onSeveritiesChange={handleSeveritiesChange} />,
              },
            }}
            pagination={{
              show: true,
              page,
              rowsPerPage: ISSUES_PAGE_SIZE,
              totalCount: data?.total,
              onPageChange: handlePageChange,
            }}
            settings={{
              show: true,
            }}
            outlined={false}
          />
        </div>
      </CardContent>
    </Card>
  );
}
