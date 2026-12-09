import { useMemo } from "react";
import { X } from "lucide-react";
import { useStore } from "@tanstack/react-form";
import { DEFECTDOJO_LEVELS, DEFECTDOJO_SEVERITIES, FINDING_SEARCH_MAX_LENGTH } from "@my-project/shared";
import type { SelectOption } from "@/core/components/form";
import { Button } from "@/core/components/ui/button";
import { Label } from "@/core/components/ui/label";
import { mapArrayToSelectOptions } from "@/core/utils/forms/mapToSelectOptions";
import { cn } from "@/core/utils/classname";
import { FINDING_STATE_LABELS, LEVEL_META } from "../constants";
import { useFindingFilterData } from "../useFindingFilterData";
import { PlaceField } from "./components/PlaceField";
import { SPAN_CLASSES } from "./constants";
import { useFindingFilter } from "./hooks/useFindingFilter";
import { ALL, type FilterFormValues, type FindingFilterControl } from "./types";
import { isBlankSearch, levelView, type ScopeData } from "./utils";

const LEVEL_OPTIONS: SelectOption[] = DEFECTDOJO_LEVELS.map((level) => {
  const { label, icon: Icon } = LEVEL_META[level];
  return { value: level, label, icon: <Icon className="size-4" /> };
});

const LEVEL_OPTIONS_WITH_ALL: SelectOption[] = [{ value: ALL, label: "All" }, ...LEVEL_OPTIONS];

const SEVERITY_OPTIONS: SelectOption[] = [
  { value: ALL, label: "All severities" },
  ...DEFECTDOJO_SEVERITIES.map((severity) => ({ value: severity, label: severity })),
];

export interface FindingFilterProps {
  /** The controls of the page, in the order the bar shows them. Clear follows them. */
  filterControls: readonly FindingFilterControl[];
  /** The installation namespace: its Stages, Applications and Codebases. */
  installationNamespace: string;
  /** The places of the Namespace control when the page holds them (`null` while they load): the bar reads none. */
  scope?: ScopeData | null;
}

/**
 * The filter bar of the Security > Findings lists: a page gives the controls it shows.
 */
export function FindingFilter({ filterControls, installationNamespace, scope: givenScope }: FindingFilterProps) {
  const { form, reset, isDefaultValue, patchValues } = useFindingFilter();
  const level = useStore(form.store, (state) => (state.values as FilterFormValues).level);
  const { scope, codebases } = useFindingFilterData({
    namespace: installationNamespace,
    readCodebases: filterControls.some((control) => control.name === "codebase"),
    scope: givenScope,
  });

  const stateSelectOptions = useMemo(
    () => levelView(level).states.map((state): SelectOption => ({ value: state, label: FINDING_STATE_LABELS[state] })),
    [level]
  );
  const codebaseOptions = useMemo(() => mapArrayToSelectOptions(codebases), [codebases]);

  const renderControl = ({ name, tooltip, allOption }: FindingFilterControl) => {
    switch (name) {
      case "search":
        // A Search of spaces is no Search: the provider's value rules empty it, as they do on a Level change.
        return (
          <form.AppField
            name="search"
            listeners={{
              onChange: ({ value }) => {
                if (isBlankSearch(value)) {
                  patchValues({});
                }
              },
            }}
          >
            {(field) => (
              <field.FormTextField
                label="Search"
                placeholder="Search vulnerabilities"
                tooltipText={tooltip}
                inputProps={{ maxLength: FINDING_SEARCH_MAX_LENGTH }}
              />
            )}
          </form.AppField>
        );
      case "level":
        // A new Level clears what it hides: the provider applies its value rules to the form it is given.
        return (
          <form.AppField name="level" listeners={{ onChange: () => patchValues({}) }}>
            {(field) => (
              <field.FormSelect
                label="Level"
                placeholder="Select level"
                options={allOption ? LEVEL_OPTIONS_WITH_ALL : LEVEL_OPTIONS}
              />
            )}
          </form.AppField>
        );
      case "namespace":
        return <PlaceField scope={scope} tooltip={tooltip} />;
      case "codebase":
        return (
          <form.AppField name="codebase">
            {(field) => (
              <field.FormCombobox
                label="Project"
                placeholder="Select project"
                tooltipText={tooltip}
                options={codebaseOptions}
              />
            )}
          </form.AppField>
        );
      case "severity":
        return (
          <form.AppField name="severity">
            {(field) => (
              <field.FormSelect
                label="Severity"
                placeholder="All severities"
                tooltipText={tooltip}
                options={SEVERITY_OPTIONS}
              />
            )}
          </form.AppField>
        );
      case "state":
        return (
          <form.AppField name="state">
            {(field) => <field.FormSelect label="State" placeholder="Select state" options={stateSelectOptions} />}
          </form.AppField>
        );
    }
  };

  return (
    <div className="@container">
      <div className="grid grid-cols-12 gap-4">
        {filterControls.map((control) => (
          <div key={control.name} className={SPAN_CLASSES[control.spans]}>
            {renderControl(control)}
          </div>
        ))}

        {!isDefaultValue && (
          <div className={cn(SPAN_CLASSES[1], "flex flex-col gap-2")}>
            <Label> </Label>
            <Button variant="secondary" onClick={reset} size="sm" className="mt-0.5">
              <X size={16} />
              Clear
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
