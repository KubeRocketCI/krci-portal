import { FindingFilterProvider } from "@/modules/platform/security/components/defectdojo/FindingFilter/provider";
import SecurityOverviewPageContent from "./view";

export default function SecurityOverviewPage() {
  return (
    <FindingFilterProvider kind="overview">
      <SecurityOverviewPageContent />
    </FindingFilterProvider>
  );
}
