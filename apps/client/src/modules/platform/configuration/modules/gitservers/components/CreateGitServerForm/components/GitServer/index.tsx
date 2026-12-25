import {
  GitProviderField,
  HostName,
  HTTPSPort,
  OverrideWebhookURL,
  SkipWebHookSSL,
  SSHPort,
  TektonDisabled,
  UserName,
} from "./components/fields";
import { Boxes } from "lucide-react";
import { useStore } from "@tanstack/react-form";
import { gitServerSecretForm } from "@my-project/shared";
import { NAMES } from "../../constants";
import { useCreateGitServerForm } from "../../providers/form/hooks";
import { FormSection } from "@/core/components/FormSection";

export const GitServerForm = ({ hasSecretRef }: { hasSecretRef: boolean }) => {
  const form = useCreateGitServerForm();
  const usesSshKey = useStore(form.store, (state) => state.values[NAMES.SECRET_FORM] === gitServerSecretForm.sshKey);

  return (
    <FormSection icon={Boxes} title="Server Configuration">
      <div className="grid grid-cols-12 gap-4">
        <div className="col-span-12">
          <GitProviderField hasSecretRef={hasSecretRef} />
        </div>
        <div className="col-span-12">
          <div className="grid grid-cols-12 gap-4">
            <div className="col-span-6">
              <HostName />
            </div>
            {usesSshKey && (
              <div className="col-span-6">
                <UserName />
              </div>
            )}
          </div>
        </div>
        <div className="col-span-12">
          <div className="grid grid-cols-12 gap-4">
            {usesSshKey && (
              <div className="col-span-6">
                <SSHPort />
              </div>
            )}
            <div className="col-span-6">
              <HTTPSPort />
            </div>
          </div>
        </div>
        <div className="col-span-12">
          <OverrideWebhookURL />
        </div>
        <div className="col-span-12">
          <SkipWebHookSSL />
        </div>
        <div className="col-span-12">
          <TektonDisabled />
        </div>
      </div>
    </FormSection>
  );
};
