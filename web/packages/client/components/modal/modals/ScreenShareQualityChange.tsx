import { Show } from "solid-js";

import { Trans, useLingui } from "@lingui/solid/macro";
import { createFormControl, createFormGroup } from "solid-forms";

import {
  ScreenShareFrameRate,
  ScreenShareFrameRates,
} from "@revolt/state/stores/Voice";
import { Column, Dialog, DialogProps, Form2 } from "@revolt/ui";

import { Modals } from "../types";

/**
 * Change the quality of the screen share in progress
 */
export function ScreenShareQualityChangeModal(
  props: DialogProps & Modals & { type: "screen_share_quality" },
) {
  const { t } = useLingui();

  const group = createFormGroup({
    qualityName: createFormControl(props.current, { required: true }),
    frameRate: createFormControl(String(props.frameRate)),
  });

  /**
   * Quality button label; motion qualities show the frame rate picked below
   */
  const label = (quality: { name: string; fullName: string }) =>
    quality.name === "text"
      ? quality.fullName
      : quality.fullName.replace(
          /\d+FPS$/,
          `${group.controls.frameRate.value}FPS`,
        );

  function onSubmit() {
    props.callback(
      group.controls.qualityName.value,
      Number(group.controls.frameRate.value) as ScreenShareFrameRate,
    );
    props.onClose();
  }

  const submit = Form2.useSubmitHandler(group, onSubmit);

  return (
    <Dialog
      minWidth={420}
      show={props.show}
      onClose={props.onClose}
      title={t`Change quality`}
      actions={[
        { text: <Trans>Cancel</Trans> },
        {
          text: t`Apply`,
          onClick: () => {
            onSubmit();
            return false;
          },
        },
      ]}
    >
      <form onSubmit={submit}>
        <Column>
          <Form2.ButtonGroup
            control={group.controls.qualityName}
            buttonDefinitions={props.qualities.map((quality) => {
              return {
                children: label(quality),
                value: quality.name,
              };
            })}
          />
          <Show when={group.controls.qualityName.value !== "text"}>
            <Form2.ButtonGroup
              control={group.controls.frameRate}
              buttonDefinitions={ScreenShareFrameRates.map((frameRate) => {
                return {
                  children: t`${frameRate} FPS`,
                  value: String(frameRate),
                };
              })}
            />
          </Show>
        </Column>
      </form>
    </Dialog>
  );
}
