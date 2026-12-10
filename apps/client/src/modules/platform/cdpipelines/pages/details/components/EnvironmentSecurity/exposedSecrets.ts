import { NO_VALUE } from "@/modules/platform/security/components/defectdojo/constants";
import { secretsWords } from "@/modules/platform/security/components/defectdojo/copy";
import { kindLine, secretsCount } from "@/modules/platform/security/components/defectdojo/SecurityStatus/statusCopy";
import type { DataStatusValue } from "@/modules/platform/security/components/defectdojo/SecurityStatus/types";

/** The exposed secrets of an Environment on its card: the total of the hover's "Exposed secrets" line. */
export interface SecretsFigure {
  /** `null`: secrets were not scanned, printed as a dash and never as 0. */
  count: number | null;
  /** "+" where the list was cut at the read limit and the total is a floor. */
  suffix: string;
  /** The figure as the card prints it, in the visible part of the link's name. */
  text: string;
  /** "Exposed secrets: 2", for the name of the link that holds the figure in place of the key icon. */
  name: string;
}

export function secretsFigure(
  value: Pick<DataStatusValue, "secrets" | "secretsTotal" | "secretsTruncated">
): SecretsFigure {
  if (value.secrets === null) {
    return { count: null, suffix: "", text: NO_VALUE, name: kindLine("secrets", "no scan data").text };
  }

  const count = secretsCount(value);
  const { plus } = secretsWords(count, Boolean(value.secretsTruncated) && count > 0);
  const text = `${count}${plus}`;
  return { count, suffix: plus, text, name: kindLine("secrets", text).text };
}
