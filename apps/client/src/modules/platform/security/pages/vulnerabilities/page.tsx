import { FindingFilterProvider } from "@/modules/platform/security/components/defectdojo/FindingFilter/provider";
import VulnerabilitiesPageContent from "./view";

export default function VulnerabilitiesPage() {
  return (
    <FindingFilterProvider kind="vulnerabilities">
      <VulnerabilitiesPageContent />
    </FindingFilterProvider>
  );
}
