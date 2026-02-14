import { Trans } from "@lingui-solid/solid/macro";

import { useVoice } from "@revolt/rtc";
import { useState } from "@revolt/state";
import { CategoryButton, Checkbox, Column, Text } from "@revolt/ui";

/**
 * Voice processing options
 */
export function VoiceProcessingOptions() {
  const state = useState();
  const voice = useVoice();

  return (
    <Column>
      <Text class="title">
        <Trans>Voice Processing</Trans>
      </Text>
      <CategoryButton.Group>
        <CategoryButton
          icon="blank"
          action={<Checkbox checked={state.voice.noiseSupression} />}
          onClick={() =>
            (state.voice.noiseSupression = !state.voice.noiseSupression)
          }
        >
          <Trans>Browser Noise Supression</Trans>
        </CategoryButton>
        <CategoryButton
          icon="blank"
          action={<Checkbox checked={state.voice.echoCancellation} />}
          onClick={() =>
            (state.voice.echoCancellation = !state.voice.echoCancellation)
          }
        >
          <Trans>Browser Echo Cancellation</Trans>
        </CategoryButton>
        <CategoryButton
          icon="blank"
          description={
            <Trans>
              ML-powered noise filter that removes background sounds like
              keyboard typing, fans, and ambient noise
            </Trans>
          }
          action={<Checkbox checked={state.voice.rnnoiseEnabled} />}
          onClick={() => {
            state.voice.rnnoiseEnabled = !state.voice.rnnoiseEnabled;
            voice.toggleRNNoise();
          }}
        >
          <Trans>Advanced Noise Suppression (RNNoise)</Trans>
        </CategoryButton>
      </CategoryButton.Group>
    </Column>
  );
}
