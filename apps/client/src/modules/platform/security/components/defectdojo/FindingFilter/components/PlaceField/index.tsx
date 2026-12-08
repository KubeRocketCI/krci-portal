import { useId, useMemo } from "react";
import { useStore } from "@tanstack/react-form";
import {
  FORM_COMBOBOX_FIELD_LAYOUT_CLASS,
  FORM_COMBOBOX_TRIGGER_DEFAULTS,
} from "@/core/components/form/components/FormCombobox";
import { Combobox } from "@/core/components/ui/combobox";
import { FormField } from "@/core/components/ui/form-field";
import { useFindingFilter } from "../../hooks/useFindingFilter";
import { placeOfValue, placeSelection, type ScopeData } from "../../utils";

export interface PlaceFieldProps {
  scope: ScopeData | null;
  tooltip?: string;
}

/**
 * The Namespace control: one place of the scope, which is a namespace of a cluster. A pick writes `namespace` and
 * `cluster` in one navigation, which is why the control is not bound to one field.
 */
export function PlaceField({ scope, tooltip }: PlaceFieldProps) {
  const { form, patchValues } = useFindingFilter();
  const namespace = useStore(form.store, (state) => state.values.namespace);
  const cluster = useStore(form.store, (state) => state.values.cluster);
  const id = useId();

  const { options, value } = useMemo(() => placeSelection(scope, { namespace, cluster }), [scope, namespace, cluster]);

  return (
    <FormField label="Namespace" tooltipText={tooltip} id={id} className={FORM_COMBOBOX_FIELD_LAYOUT_CLASS}>
      <Combobox
        id={id}
        options={options}
        value={value}
        onValueChange={(next) => typeof next === "string" && patchValues(placeOfValue(scope, next))}
        placeholder="Select namespace"
        multiple={false}
        className={FORM_COMBOBOX_TRIGGER_DEFAULTS}
      />
    </FormField>
  );
}
