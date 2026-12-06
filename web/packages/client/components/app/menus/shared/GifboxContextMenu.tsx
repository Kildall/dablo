import { Trans } from "@lingui/solid/macro";

import { gifboxReportUrl, gifboxViewUrl } from "@revolt/common/lib/gifbox";
import { Symbol } from "@revolt/ui/components/utils/Symbol";

import { ContextMenuButton } from "../ContextMenu";

/**
 * Context menu entries for a Gifbox GIF
 */
export function GifboxContextMenuItems(props: { id: string }) {
  return (
    <>
      <ContextMenuButton
        icon={<Symbol size={16}>open_in_new</Symbol>}
        onClick={() =>
          window.open(gifboxViewUrl(props.id), "_blank", "noopener")
        }
      >
        <Trans>Open in Gifbox</Trans>
      </ContextMenuButton>
      <ContextMenuButton
        icon={<Symbol size={16}>link</Symbol>}
        onClick={() => navigator.clipboard.writeText(gifboxViewUrl(props.id))}
      >
        <Trans>Copy link to GIF</Trans>
      </ContextMenuButton>
      <ContextMenuButton
        icon={<Symbol size={16}>report</Symbol>}
        onClick={() =>
          window.open(gifboxReportUrl(props.id), "_blank", "noopener")
        }
        destructive
      >
        <Trans>Report GIF</Trans>
      </ContextMenuButton>
    </>
  );
}
