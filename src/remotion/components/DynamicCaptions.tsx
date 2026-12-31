import React from "react";
import { interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import type { CaptionSegment } from "../types";

interface DynamicCaptionsProps {
  captions: CaptionSegment[];
}

export const DynamicCaptions: React.FC<DynamicCaptionsProps> = ({ captions }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const currentSec = frame / fps;

  const active = captions.find(
    (c) => currentSec >= c.startSec && currentSec < c.endSec
  );

  if (!active) {
    return null;
  }

  const localFrame = Math.max(0, Math.round((currentSec - active.startSec) * fps));
  const pop = spring({
    frame: localFrame,
    fps,
    config: { damping: 14, stiffness: 220, mass: 0.6 },
  });

  const scale = interpolate(pop, [0, 1], [0.9, 1]);
  const words = active.text.split(/\s+/);
  const highlightLower = active.highlightWord.toLocaleLowerCase("tr-TR");

  return (
    <div
      style={{
        position: "absolute",
        bottom: 240,
        left: 56,
        right: 56,
        display: "flex",
        justifyContent: "center",
        pointerEvents: "none",
      }}
    >
      <div
        style={{
          transform: `scale(${scale})`,
          backgroundColor: "rgba(10, 10, 18, 0.86)",
          border: "2px solid rgba(255, 255, 255, 0.16)",
          borderRadius: 26,
          padding: "22px 34px",
          textAlign: "center",
          boxShadow: "0 18px 40px rgba(0, 0, 0, 0.55)",
          maxWidth: "94%",
        }}
      >
        <p
          style={{
            margin: 0,
            fontSize: 54,
            fontWeight: 900,
            lineHeight: 1.22,
            letterSpacing: -0.4,
            color: "#FFFFFF",
            fontFamily: "'Inter', 'Segoe UI', system-ui, sans-serif",
          }}
        >
          {words.map((word, idx) => {
            const cleanWord = word
              .replace(/[.,!?;:"'()]/g, "")
              .toLocaleLowerCase("tr-TR");
            const isHighlighted =
              highlightLower.length > 0 && cleanWord === highlightLower;

            return (
              <span
                key={`${word}-${idx}`}
                style={{
                  color: isHighlighted ? "#FFD166" : "#FFFFFF",
                  backgroundColor: isHighlighted
                    ? "rgba(255, 95, 109, 0.28)"
                    : "transparent",
                  padding: isHighlighted ? "2px 10px" : "0",
                  borderRadius: isHighlighted ? 12 : 0,
                  marginRight: idx < words.length - 1 ? 12 : 0,
                  display: "inline-block",
                }}
              >
                {word}
              </span>
            );
          })}
        </p>
      </div>
    </div>
  );
};
