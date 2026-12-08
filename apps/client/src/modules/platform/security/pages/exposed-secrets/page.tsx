import { FindingFilterProvider } from "@/modules/platform/security/components/defectdojo/FindingFilter/provider";
import ExposedSecretsPageContent from "./view";

export default function ExposedSecretsPage() {
  return (
    <FindingFilterProvider kind="secrets">
      <ExposedSecretsPageContent />
    </FindingFilterProvider>
  );
}
