import React from "react";
import {
  AbsoluteFill,
  Audio,
  interpolate,
  OffthreadVideo,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import type { CaptionSegment } from "../types";
import { DynamicCaptions } from "./DynamicCaptions";

interface AppDemoSceneProps {
  appRecordingSrc: string | null;
  voiceoverSrc: string | null;
  captions: CaptionSegment[];
}

export const AppDemoScene: React.FC<AppDemoSceneProps> = ({
  appRecordingSrc,
  voiceoverSrc,
  captions,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const badgeIn = spring({
    frame,
    fps,
    config: { damping: 16, stiffness: 160 },
  });

  const matchReveal = spring({
    frame: Math.max(0, frame - Math.round(fps * 3.5)),
    fps,
    config: { damping: 12, stiffness: 150 },
  });

  return (
    <AbsoluteFill
      style={{
        backgroundColor: "#0B0B14",
        fontFamily: "'Inter', 'Segoe UI', system-ui, sans-serif",
      }}
    >
      {voiceoverSrc && <Audio src={staticFile(voiceoverSrc)} />}

      {appRecordingSrc ? (
        <OffthreadVideo
          src={staticFile(appRecordingSrc)}
          muted
          style={{
            width: "100%",
            height: "100%",
            objectFit: "cover",
          }}
        />
      ) : (
        /* Built-in animated Di-Fi İki Kişilik Mod preview when assets/app-recordings/ is empty */
        <AbsoluteFill
          style={{
            background:
              "radial-gradient(circle at 50% 25%, #1E1740 0%, #0D0D19 60%, #080810 100%)",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <div
            style={{
              width: 680,
              height: 1260,
              borderRadius: 62,
              backgroundColor: "#141426",
              border: "8px solid #2A2A44",
              boxShadow: "0 30px 90px rgba(0, 0, 0, 0.65)",
              padding: 44,
              display: "flex",
              flexDirection: "column",
              justifyContent: "space-between",
              position: "relative",
              overflow: "hidden",
            }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
              }}
            >
              <span style={{ color: "#FFFFFF", fontSize: 38, fontWeight: 900 }}>
                Di-Fi
              </span>
              <span
                style={{
                  backgroundColor: "rgba(255, 95, 109, 0.2)",
                  color: "#FF7582",
                  border: "1px solid rgba(255, 95, 109, 0.5)",
                  borderRadius: 999,
                  padding: "10px 22px",
                  fontSize: 24,
                  fontWeight: 800,
                }}
              >
                İki Kişilik Mod
              </span>
            </div>

            <div
              style={{
                flex: 1,
                marginTop: 34,
                marginBottom: 34,
                borderRadius: 36,
                background: "linear-gradient(155deg, #2F1D52 0%, #191730 100%)",
                border: "2px solid rgba(255,255,255,0.12)",
                padding: 38,
                display: "flex",
                flexDirection: "column",
                justifyContent: "flex-end",
                position: "relative",
              }}
            >
              <div
                style={{
                  position: "absolute",
                  top: 34,
                  right: 34,
                  transform: `scale(${interpolate(matchReveal, [0, 1], [0.5, 1])})`,
                  opacity: matchReveal,
                  backgroundColor: "#2EC4B6",
                  color: "#061A18",
                  padding: "14px 28px",
                  borderRadius: 999,
                  fontSize: 28,
                  fontWeight: 900,
                }}
              >
                ✓ EŞLEŞTİ!
              </div>

              <div style={{ color: "#FFD166", fontSize: 26, fontWeight: 700, marginBottom: 12 }}>
                İKİNİZ DE BEĞENDİNİZ · IMDb 8.4
              </div>
              <div style={{ color: "#FFFFFF", fontSize: 48, fontWeight: 900, lineHeight: 1.15 }}>
                Bu Akşamın Ortak Filmi Hazır
              </div>
              <div style={{ color: "rgba(255,255,255,0.72)", fontSize: 26, marginTop: 14 }}>
                Bilimkurgu · Gerilim · 1s 54dk
              </div>
            </div>

            <div style={{ display: "flex", justifyContent: "space-around", paddingBottom: 10 }}>
              <div
                style={{
                  width: 112,
                  height: 112,
                  borderRadius: 999,
                  backgroundColor: "rgba(255, 95, 109, 0.16)",
                  border: "2px solid #FF5F6D",
                  color: "#FF5F6D",
                  fontSize: 44,
                  fontWeight: 900,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                ✕
              </div>
              <div
                style={{
                  width: 112,
                  height: 112,
                  borderRadius: 999,
                  backgroundColor: "rgba(46, 196, 182, 0.2)",
                  border: "2px solid #2EC4B6",
                  color: "#2EC4B6",
                  fontSize: 44,
                  fontWeight: 900,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                ♥
              </div>
            </div>
          </div>
        </AbsoluteFill>
      )}

      {/* Top Di-Fi feature badge */}
      <div
        style={{
          position: "absolute",
          top: 110,
          left: 0,
          right: 0,
          display: "flex",
          justifyContent: "center",
          transform: `translateY(${interpolate(badgeIn, [0, 1], [-30, 0])}px)`,
          opacity: badgeIn,
        }}
      >
        <div
          style={{
            backgroundColor: "rgba(11, 11, 20, 0.8)",
            border: "2px solid rgba(255, 95, 109, 0.7)",
            borderRadius: 999,
            padding: "14px 32px",
            color: "#FFFFFF",
            fontSize: 30,
            fontWeight: 800,
            letterSpacing: 0.4,
            boxShadow: "0 12px 30px rgba(0,0,0,0.4)",
          }}
        >
          Di-Fi · <span style={{ color: "#FFD166" }}>İki Kişilik Mod</span>
        </div>
      </div>

      {/* Dynamic Turkish captions synced to TTS */}
      <DynamicCaptions captions={captions} />
    </AbsoluteFill>
  );
};
