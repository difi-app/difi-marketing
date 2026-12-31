import React from "react";
import {
  AbsoluteFill,
  interpolate,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";

interface CtaSceneProps {
  ctaTitle: string;
  ctaSubtitle: string;
}

export const CtaScene: React.FC<CtaSceneProps> = ({ ctaTitle, ctaSubtitle }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const logoPop = spring({
    frame,
    fps,
    config: { damping: 12, stiffness: 150 },
  });

  const textPop = spring({
    frame: Math.max(0, frame - 8),
    fps,
    config: { damping: 14, stiffness: 160 },
  });

  return (
    <AbsoluteFill
      style={{
        background:
          "radial-gradient(circle at 50% 38%, #341956 0%, #141028 55%, #080810 100%)",
        alignItems: "center",
        justifyContent: "center",
        padding: 72,
        fontFamily: "'Inter', 'Segoe UI', system-ui, sans-serif",
      }}
    >
      {/* Di-Fi Dual-Card Logo Emblem */}
      <div
        style={{
          transform: `scale(${interpolate(logoPop, [0, 1], [0.65, 1])})`,
          opacity: logoPop,
          marginBottom: 48,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
        }}
      >
        <div
          style={{
            width: 210,
            height: 210,
            borderRadius: 54,
            background: "linear-gradient(135deg, #FF5F6D 0%, #FFC371 100%)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            boxShadow: "0 24px 70px rgba(255, 95, 109, 0.42)",
          }}
        >
          <span
            style={{
              color: "#0B0B14",
              fontSize: 78,
              fontWeight: 950,
              letterSpacing: -2,
            }}
          >
            Di-Fi
          </span>
        </div>
      </div>

      {/* CTA Headline & Subtitle */}
      <div
        style={{
          transform: `translateY(${interpolate(textPop, [0, 1], [32, 0])}px)`,
          opacity: textPop,
          textAlign: "center",
          maxWidth: 880,
        }}
      >
        <h1
          style={{
            margin: 0,
            color: "#FFFFFF",
            fontSize: 64,
            fontWeight: 900,
            lineHeight: 1.15,
            letterSpacing: -0.8,
          }}
        >
          {ctaTitle}
        </h1>

        <p
          style={{
            marginTop: 24,
            marginBottom: 56,
            color: "rgba(255, 255, 255, 0.78)",
            fontSize: 36,
            fontWeight: 500,
            lineHeight: 1.35,
          }}
        >
          {ctaSubtitle}
        </p>

        {/* Store Badges */}
        <div
          style={{
            display: "flex",
            gap: 24,
            justifyContent: "center",
          }}
        >
          {["App Store", "Google Play"].map((store) => (
            <div
              key={store}
              style={{
                backgroundColor: "#FFFFFF",
                color: "#0B0B14",
                padding: "22px 42px",
                borderRadius: 999,
                fontSize: 32,
                fontWeight: 800,
                boxShadow: "0 14px 36px rgba(0,0,0,0.35)",
              }}
            >
              {store}
            </div>
          ))}
        </div>
      </div>
    </AbsoluteFill>
  );
};
