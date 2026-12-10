import { KeyRound } from "lucide-react";
import { SeverityCountBadge } from "@/modules/platform/security/components/shared/SeverityCountBadge";
import type { SecretsFigure } from "../../exposedSecrets";

/**
 * The total of the exposed secrets after C and H: the key icon and the figure in the chip of C and H, in the Low
 * colours, which differ from those of Critical and High. The key names the chip, so it does not read as a count of Low.
 * A zero or a dash is the muted figure with the key, and no chip.
 */
export function ExposedSecretsFigure({ figure }: { figure: SecretsFigure }) {
  return <SeverityCountBadge severity="Low" count={figure.count} suffix={figure.suffix} icon={KeyRound} />;
}
