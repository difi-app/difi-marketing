import React from "react";
import { Series, useVideoConfig } from "remotion";
import type { DiFiReelProps } from "./types";
import { HookScene } from "./components/HookScene";
import { AppDemoScene } from "./components/AppDemoScene";
import { CtaScene } from "./components/CtaScene";

export const DiFiVerticalReel: React.FC<DiFiReelProps> = ({
  hookDurationSec,
  demoDurationSec,
  ctaDurationSec,
  hookOverlayText,
  hookVideoSrc,
  appRecordingSrc,
  voiceoverSrc,
  captions,
  ctaTitle,
  ctaSubtitle,
}) => {
  const { fps } = useVideoConfig();

  const hookFrames = Math.max(1, Math.round(hookDurationSec * fps));
  const demoFrames = Math.max(1, Math.round(demoDurationSec * fps));
  const ctaFrames = Math.max(1, Math.round(ctaDurationSec * fps));

  return (
    <Series>
      <Series.Sequence durationInFrames={hookFrames}>
        <HookScene
          hookOverlayText={hookOverlayText}
          hookVideoSrc={hookVideoSrc}
        />
      </Series.Sequence>

      <Series.Sequence durationInFrames={demoFrames}>
        <AppDemoScene
          appRecordingSrc={appRecordingSrc}
          voiceoverSrc={voiceoverSrc}
          captions={captions}
        />
      </Series.Sequence>

      <Series.Sequence durationInFrames={ctaFrames}>
        <CtaScene ctaTitle={ctaTitle} ctaSubtitle={ctaSubtitle} />
      </Series.Sequence>
    </Series>
  );
};
