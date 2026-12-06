import { Trans, useLingui } from "@lingui/solid/macro";
import { createFormControl, createFormGroup } from "solid-forms";

import { useState } from "@revolt/state";
import {
  ScreenShareFrameRates,
  ScreenShareQualityName,
} from "@revolt/state/stores/Voice";
import { Avatar, Column, Dialog, DialogProps, Form2, Ripple } from "@revolt/ui";

import { For, Show } from "solid-js";
import { styled } from "styled-system/jsx";
import { Modals } from "../types";
import {
  pickerFrameRate,
  pickerQualityLabel,
  pickerThumbnail,
} from "./screenSharePicker";

export function ScreenSharePickerModal(
  props: DialogProps & Modals & { type: "screen_share_picker" },
) {
  const { voice } = useState();
  const { t } = useLingui();

  const group = createFormGroup({
    qualityName: createFormControl<ScreenShareQualityName>(
      voice.screenShareQuality || "low",
    ),
    frameRate: createFormControl(String(voice.screenShareFrameRate)),
    audio: createFormControl(voice.screenShareAudio),
    idx: createFormControl([props.sources[0]?.idx ?? 0], { required: true }),
  });

  async function onSubmit() {
    // the share's quality is applied after this dialog: it reads the frame
    // rate from the settings, as it does after the settings dialog
    voice.screenShareFrameRate = pickerFrameRate(
      group.controls.frameRate.value,
      voice.screenShareFrameRate,
    );

    props.callback(
      group.controls.idx.value[0],
      group.controls.qualityName.value,
      group.controls.audio.value,
    );
    props.onClose();
  }

  const submit = Form2.useSubmitHandler(group, onSubmit);

  return (
    <Dialog
      minWidth={420}
      show={props.show}
      onClose={() => {
        props.onCancel();
        props.onClose();
      }}
      title={t`Pick a Screen to Share`}
      actions={[
        { text: <Trans>Cancel</Trans> },
        {
          text: <Trans>Go</Trans>,
          onClick: () => {
            onSubmit();
            return false;
          },
        },
      ]}
    >
      <form onSubmit={submit}>
        <Column>
          <Grid role="radiogroup" aria-label={t`Pick a Screen to Share`}>
            <For each={props.sources}>
              {(source) => {
                const selected = () =>
                  group.controls.idx.value[0] === source.idx;

                return (
                  <Tile
                    type="button"
                    role="radio"
                    aria-checked={selected()}
                    selected={selected()}
                    title={source.name}
                    data-source-idx={source.idx}
                    onClick={() => group.controls.idx.setValue([source.idx])}
                    onDblClick={() => {
                      group.controls.idx.setValue([source.idx]);
                      onSubmit();
                    }}
                  >
                    <Ripple />
                    <Preview>
                      <Show
                        when={pickerThumbnail(source)}
                        fallback={
                          <Avatar
                            src={source.image}
                            fallback={source.name}
                            size={48}
                            shape="rounded-square"
                          />
                        }
                      >
                        {(thumbnail) => (
                          <Thumbnail
                            src={thumbnail()}
                            alt=""
                            draggable={false}
                          />
                        )}
                      </Show>
                    </Preview>
                    <Name>{source.name}</Name>
                  </Tile>
                );
              }}
            </For>
          </Grid>
          <Form2.ButtonGroup
            control={group.controls.qualityName}
            buttonDefinitions={props.qualities.map((quality) => {
              return {
                children: pickerQualityLabel(
                  quality,
                  group.controls.frameRate.value,
                ),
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
          <Form2.Checkbox control={group.controls.audio}>
            <Trans>Share audio</Trans>
          </Form2.Checkbox>
        </Column>
      </form>
    </Dialog>
  );
}

const Grid = styled("div", {
  base: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fill, minmax(168px, 1fr))",
    gap: "var(--gap-md)",
    maxHeight: "max(40vh, 240px)",
    overflowY: "auto",
    padding: "2px",
  },
});

const Tile = styled("button", {
  base: {
    position: "relative",
    display: "flex",
    flexDirection: "column",
    alignItems: "stretch",
    gap: "var(--gap-sm)",
    minWidth: 0,
    padding: "var(--gap-sm)",
    border: "none",
    font: "inherit",
    color: "inherit",
    textAlign: "center",
    cursor: "pointer",
    background: "transparent",
    borderRadius: "var(--borderRadius-sm)",
  },
  variants: {
    selected: {
      true: {
        color: "var(--md-sys-color-on-primary)",
        background: "var(--md-sys-color-primary)",
      },
    },
  },
});

const Preview = styled("div", {
  base: {
    width: "100%",
    aspectRatio: "16/9",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
    borderRadius: "var(--borderRadius-sm)",
    background: "var(--md-sys-color-surface-container-highest)",
  },
});

const Thumbnail = styled("img", {
  base: {
    width: "100%",
    height: "100%",
    objectFit: "contain",
  },
});

const Name = styled("span", {
  base: {
    overflow: "hidden",
    whiteSpace: "nowrap",
    textOverflow: "ellipsis",
  },
});
