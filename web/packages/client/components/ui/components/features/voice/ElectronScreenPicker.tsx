import { For, Show, createEffect, createSignal } from "solid-js";

import { Trans, useLingui } from "@lingui-solid/solid/macro";
import { styled } from "styled-system/jsx";

import {
  type ScreenShareFrameRate,
  type ScreenShareResolution,
  getAvailableResolutions,
} from "@revolt/rtc";
import { Button, Dialog } from "@revolt/ui/components/design";
import { Row } from "../../layout";

interface ScreenSource {
  id: string;
  name: string;
  thumbnail: string;
  appIcon: string | null;
  display_id: string;
}

interface ElectronScreenPickerProps {
  show: boolean;
  onClose: () => void;
  onSelect: (
    sourceId: string,
    options: {
      audio: boolean;
      resolution: ScreenShareResolution;
      frameRate: ScreenShareFrameRate;
    },
  ) => void;
  defaultResolution: ScreenShareResolution;
  defaultFrameRate: ScreenShareFrameRate;
}

export function ElectronScreenPicker(props: ElectronScreenPickerProps) {
  const { t } = useLingui();
  const [sources, setSources] = createSignal<ScreenSource[]>([]);
  const [selectedId, setSelectedId] = createSignal<string | null>(null);
  const [shareAudio, setShareAudio] = createSignal(false);
  const [loading, setLoading] = createSignal(true);

  const availableResolutions = getAvailableResolutions(window.screen.height);

  const [resolution, setResolution] = createSignal<ScreenShareResolution>(
    availableResolutions.includes(props.defaultResolution)
      ? props.defaultResolution
      : "source",
  );
  const [frameRate, setFrameRate] = createSignal<ScreenShareFrameRate>(
    props.defaultFrameRate,
  );

  createEffect(() => {
    if (props.show) {
      setLoading(true);
      (window as any).native.getScreenSources().then((srcs: ScreenSource[]) => {
        setSources(srcs);
        setLoading(false);
        if (srcs.length > 0) setSelectedId(srcs[0].id);
      });
    }
  });

  createEffect(() => {
    if (props.show) {
      setResolution(
        availableResolutions.includes(props.defaultResolution)
          ? props.defaultResolution
          : "source",
      );
      setFrameRate(props.defaultFrameRate);
    }
  });

  const handleConfirm = () => {
    const id = selectedId();
    if (id) {
      props.onSelect(id, {
        audio: shareAudio(),
        resolution: resolution(),
        frameRate: frameRate(),
      });
    }
  };

  return (
    <Dialog
      show={props.show}
      onClose={props.onClose}
      title={<Trans>Choose what to share</Trans>}
      minWidth={640}
      actions={[
        { text: <Trans>Cancel</Trans>, onClick: props.onClose },
        {
          text: <Trans>Share</Trans>,
          onClick: handleConfirm,
          isDisabled: !selectedId(),
        },
      ]}
    >
      <Show when={loading()}>
        <p>
          <Trans>Loading sources...</Trans>
        </p>
      </Show>

      <Show when={!loading()}>
        <SourceGrid role="listbox" aria-label={t`Screen sources`}>
          <For each={sources()}>
            {(source) => (
              <SourceCard
                selected={selectedId() === source.id}
                onClick={() => setSelectedId(source.id)}
                onKeyDown={(e: KeyboardEvent) => {
                  if (e.key === "Enter") handleConfirm();
                }}
                tabIndex={0}
                role="option"
                aria-selected={selectedId() === source.id}
              >
                <SourceThumbnail
                  src={source.thumbnail}
                  alt={source.name}
                  draggable={false}
                />
                <SourceName>{source.name}</SourceName>
              </SourceCard>
            )}
          </For>
        </SourceGrid>

        <label
          style={{
            display: "flex",
            "align-items": "center",
            gap: "8px",
            "margin-top": "12px",
          }}
        >
          <input
            type="checkbox"
            checked={shareAudio()}
            onChange={(e) => setShareAudio(e.currentTarget.checked)}
          />
          <Trans>Share system audio</Trans>
        </label>

        <label
          style={{
            display: "block",
            "font-size": "0.85em",
            "margin-top": "12px",
            "margin-bottom": "4px",
            opacity: 0.7,
          }}
        >
          <Trans>Resolution</Trans>
        </label>
        <Row justify="stretch" gap="none">
          <For each={availableResolutions}>
            {(res, i) => (
              <Button
                size="xs"
                group={
                  i() === 0
                    ? "connected-start"
                    : i() === availableResolutions.length - 1
                      ? "connected-end"
                      : "connected"
                }
                groupActive={resolution() === res}
                onPress={() => setResolution(res)}
              >
                {res === "source" ? t`Source` : res === "4k" ? "4K" : res}
              </Button>
            )}
          </For>
        </Row>

        <label
          style={{
            display: "block",
            "font-size": "0.85em",
            "margin-bottom": "4px",
            "margin-top": "12px",
            opacity: 0.7,
          }}
        >
          <Trans>Frame Rate</Trans>
        </label>
        <Row justify="stretch" gap="none">
          <Button
            size="xs"
            group="connected-start"
            groupActive={frameRate() === 5}
            onPress={() => setFrameRate(5)}
          >
            {t`${5} fps`}
          </Button>
          <Button
            size="xs"
            group="connected"
            groupActive={frameRate() === 15}
            onPress={() => setFrameRate(15)}
          >
            {t`${15} fps`}
          </Button>
          <Button
            size="xs"
            group="connected"
            groupActive={frameRate() === 30}
            onPress={() => setFrameRate(30)}
          >
            {t`${30} fps`}
          </Button>
          <Button
            size="xs"
            group="connected-end"
            groupActive={frameRate() === 60}
            onPress={() => setFrameRate(60)}
          >
            {t`${60} fps`}
          </Button>
        </Row>

        <p
          style={{
            "font-size": "0.8em",
            "margin-top": "8px",
            opacity: 0.6,
          }}
        >
          <Trans>Higher settings use more bandwidth</Trans>
        </p>
      </Show>
    </Dialog>
  );
}

const SourceGrid = styled("div", {
  base: {
    display: "grid",
    gridTemplateColumns: "repeat(3, 1fr)",
    gap: "8px",
    maxHeight: "400px",
    overflowY: "auto",
  },
});

const SourceCard = styled("div", {
  base: {
    cursor: "pointer",
    borderRadius: "8px",
    border: "2px solid transparent",
    overflow: "hidden",
    transition: "var(--transitions-fast) all",

    _hover: {
      background: "var(--md-sys-color-surface-container-high)",
    },

    _focus: {
      outline: "2px solid var(--md-sys-color-primary)",
      outlineOffset: "-2px",
    },
  },
  variants: {
    selected: {
      true: {
        borderColor: "var(--md-sys-color-primary)",
      },
    },
  },
});

const SourceThumbnail = styled("img", {
  base: {
    width: "100%",
    aspectRatio: "16/9",
    objectFit: "cover",
    display: "block",
  },
});

const SourceName = styled("div", {
  base: {
    padding: "4px 8px",
    fontSize: "0.8em",
    overflow: "hidden",
    whiteSpace: "nowrap",
    textOverflow: "ellipsis",
  },
});
