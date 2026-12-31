import React from "react";
import {
  AbsoluteFill,
  interpolate,
  OffthreadVideo,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";

interface HookSceneProps {
  hookOverlayText: string;
  hookVideoSrc: string | null;
}

export const HookScene: React.FC<HookSceneProps> = ({
  hookOverlayText,
  hookVideoSrc,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const textPop = spring({
    frame,
    fps,
    config: { damping: 14, stiffness: 160, mass: 0.7 },
  });

  const textY = interpolate(textPop, [0, 1], [48, 0]);
  const minutesElapsed = 38 + Math.floor(frame / (fps * 1.2));
  const secondsElapsed = String((frame * 2) % 60).padStart(2, "0");

  return (
    <AbsoluteFill
      style={{
        backgroundColor: "#0B0B14",
        fontFamily: "'Inter', 'Segoe UI', system-ui, sans-serif",
      }}
    >
      {hookVideoSrc ? (
        <OffthreadVideo
          src={staticFile(hookVideoSrc)}
          style={{
            width: "100%",
            height: "100%",
            objectFit: "cover",
          }}
        />
      ) : (
        /* Animated fallback hook scene when Veo clip is not yet generated */
        <AbsoluteFill
          style={{
            background:
              "radial-gradient(circle at 50% 28%, #2B1848 0%, #110F1F 55%, #07070D 100%)",
            alignItems: "center",
            justifyContent: "center",
            padding: 64,
          }}
        >
          <div
            style={{
              padding: "18px 34px",
              borderRadius: 999,
              border: "2px solid rgba(255, 95, 109, 0.55)",
              backgroundColor: "rgba(255, 95, 109, 0.14)",
              color: "#FF8590",
              fontSize: 34,
              fontWeight: 700,
              letterSpacing: 1.5,
              marginBottom: 42,
            }}
          >
            GEÇEN SÜRE · {minutesElapsed}:{secondsElapsed}
          </div>

          <div
            style={{
              width: "86%",
              height: 460,
              borderRadius: 36,
              backgroundColor: "rgba(255,255,255,0.05)",
              border: "1px solid rgba(255,255,255,0.12)",
              padding: 36,
              display: "flex",
              flexDirection: "column",
              justifyContent: "space-between",
            }}
          >
            <div style={{ color: "rgba(255,255,255,0.65)", fontSize: 30, fontWeight: 600 }}>
              “Sen seç aşkım...”
            </div>
            <div style={{ display: "flex", gap: 20 }}>
              {["Bunu izledim", "Çok uzun", "Sıkıcı duruyor"].map((label, i) => (
                <div
                  key={label}
                  style={{
                    flex: 1,
                    height: 220,
                    borderRadius: 22,
                    background:
                      i === 1
                        ? "linear-gradient(160deg, #3A255E, #1D1530)"
                        : "linear-gradient(160deg, #23233A, #151525)",
                    border: "1px solid rgba(255,255,255,0.1)",
                    display: "flex",
                    alignItems: "flex-end",
                    padding: 20,
                    color: "rgba(255,255,255,0.8)",
                    fontSize: 24,
                    fontWeight: 700,
                  }}
                >
                  {label}
                </div>
              ))}
            </div>
            <div style={{ color: "#FFD166", fontSize: 28, fontWeight: 700, textAlign: "right" }}>
              Yemek soğudu bile...
            </div>
          </div>
        </AbsoluteFill>
      )}

      {/* Dark gradient scrim for crisp hook text readability */}
      <AbsoluteFill
        style={{
          background:
            "linear-gradient(180deg, rgba(8,8,16,0.72) 0%, rgba(8,8,16,0.15) 35%, rgba(8,8,16,0.2) 65%, rgba(8,8,16,0.82) 100%)",
        }}
      />

      {/* Bold hook overlay text in top-middle safe zone */}
      <div
        style={{
          position: "absolute",
          top: 230,
          left: 64,
          right: 64,
          transform: `translateY(${textY}px) scale(${interpolate(textPop, [0, 1], [0.92, 1])})`,
          opacity: textPop,
          textAlign: "center",
        }}
      >
        <div
          style={{
            display: "inline-block",
            backgroundColor: "rgba(11, 11, 20, 0.78)",
            border: "2px solid rgba(255, 209, 102, 0.7)",
            borderRadius: 28,
            padding: "28px 38px",
            boxShadow: "0 20px 50px rgba(0,0,0,0.5)",
          }}
        >
          <span
            style={{
              color: "#FFFFFF",
              fontSize: 56,
              fontWeight: 900,
              lineHeight: 1.2,
              letterSpacing: -0.5,
            }}
          >
            {hookOverlayText}
          </span>
        </div>
      </div>
    </AbsoluteFill>
  );
};
