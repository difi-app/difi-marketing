import React from "react";
import { Composition } from "remotion";
import { DiFiVerticalReel } from "./DiFiVerticalReel";
import { DiFiCartoonReel } from "./DiFiCartoonReel";
import { DiFiListReel } from "./DiFiListReel";
import {
  defaultDiFiCartoonReelProps,
  defaultDiFiListReelProps,
  defaultDiFiReelProps,
  FPS,
  HEIGHT,
  WIDTH,
} from "./types";

export const RemotionRoot: React.FC = () => {
  return (
    <>
      <Composition
        id="DiFiCartoonReel"
        component={DiFiCartoonReel}
        fps={FPS}
        width={WIDTH}
        height={HEIGHT}
        defaultProps={defaultDiFiCartoonReelProps}
        calculateMetadata={({ props }) => {
          const totalSec = (props.lines ?? []).reduce(
            (sum, line) => sum + (line.durationSec || 3.5),
            0
          );
          return {
            durationInFrames: Math.max(30, Math.round(totalSec * FPS)),
          };
        }}
      />

      <Composition
        id="DiFiListReel"
        component={DiFiListReel}
        fps={FPS}
        width={WIDTH}
        height={HEIGHT}
        defaultProps={defaultDiFiListReelProps}
        calculateMetadata={({ props }) => {
          const totalSec = (props.slides ?? []).reduce(
            (sum, slide) => sum + (slide.durationSec || 3.5),
            0
          );
          return {
            durationInFrames: Math.max(30, Math.round(totalSec * FPS)),
          };
        }}
      />

      <Composition
        id="DiFiVerticalReel"
        component={DiFiVerticalReel}
        fps={FPS}
        width={WIDTH}
        height={HEIGHT}
        defaultProps={defaultDiFiReelProps}
        calculateMetadata={({ props }) => {
          const totalSec =
            (props.hookDurationSec || 5) +
            (props.demoDurationSec || 10) +
            (props.ctaDurationSec || 3);
          return {
            durationInFrames: Math.max(30, Math.round(totalSec * FPS)),
          };
        }}
      />
    </>
  );
};
