import { For, Show, createEffect, createSignal } from "solid-js";

import { Trans, useLingui } from "@lingui-solid/solid/macro";
import { styled } from "styled-system/jsx";

import { Dialog } from "@revolt/ui/components/design";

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
  onSelect: (sourceId: string, options: { audio: boolean }) => void;
}

export function ElectronScreenPicker(props: ElectronScreenPickerProps) {
  const { t } = useLingui();
  const [sources, setSources] = createSignal<ScreenSource[]>([]);
  const [selectedId, setSelectedId] = createSignal<string | null>(null);
  const [shareAudio, setShareAudio] = createSignal(false);
  const [loading, setLoading] = createSignal(true);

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

  const handleConfirm = () => {
    const id = selectedId();
    if (id) {
      props.onSelect(id, { audio: shareAudio() });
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
