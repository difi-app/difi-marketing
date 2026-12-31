import React from "react";
import {
  interpolate,
  OffthreadVideo,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";

interface AppViewportProps {
  appRecordingSrc: string | null;
  mode: "split" | "fullscreen";
  startFromFrames?: number;
}

export const AppViewport: React.FC<AppViewportProps> = ({
  appRecordingSrc,
  mode,
  startFromFrames = 0,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const matchPop = spring({
    frame: Math.max(0, frame - Math.round(fps * 1.2)),
    fps,
    config: { damping: 12, stiffness: 150 },
  });

  if (appRecordingSrc) {
    return (
      <div
        style={{
          width: "100%",
          height: "100%",
          borderRadius: mode === "split" ? 34 : 28,
          overflow: "hidden",
          border: "3px solid rgba(255, 255, 255, 0.18)",
          backgroundColor: "#060812",
          boxShadow: "0 24px 60px rgba(0, 0, 0, 0.55)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <OffthreadVideo
          src={staticFile(appRecordingSrc)}
          startFrom={startFromFrames}
          muted
          style={{
            width: "100%",
            height: "100%",
            objectFit: "contain",
          }}
        />
      </div>
    );
  }

  /* Built-in animated Di-Fi İki Kişilik Mod preview when assets/app-recordings/ is empty */
  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        borderRadius: mode === "split" ? 34 : 28,
        overflow: "hidden",
        border: "3px solid rgba(56, 189, 248, 0.45)",
        background: "linear-gradient(155deg, #171535 0%, #0B0E1D 100%)",
        boxShadow: "0 24px 60px rgba(0, 0, 0, 0.6)",
        padding: mode === "split" ? 36 : 48,
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        fontFamily: "'Inter', 'Segoe UI', system-ui, sans-serif",
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <span style={{ color: "#FFFFFF", fontSize: 38, fontWeight: 900, letterSpacing: -0.6 }}>
          Di-Fi
        </span>
        <span
          style={{
            backgroundColor: "rgba(245, 158, 11, 0.2)",
            border: "1.5px solid #F59E0B",
            color: "#FCD34D",
            padding: "8px 22px",
            borderRadius: 999,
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
          marginTop: 26,
          marginBottom: 26,
          borderRadius: 28,
          background: "linear-gradient(160deg, #2D1F5E 0%, #161830 100%)",
          border: "1.5px solid rgba(255,255,255,0.14)",
          padding: 34,
          display: "flex",
          flexDirection: "column",
          justifyContent: "flex-end",
          position: "relative",
        }}
      >
        <div
          style={{
            position: "absolute",
            top: 26,
            right: 26,
            transform: `scale(${interpolate(matchPop, [0, 1], [0.55, 1])})`,
            opacity: matchPop,
            backgroundColor: "#10B981",
            color: "#022C22",
            padding: "12px 26px",
            borderRadius: 999,
            fontSize: 26,
            fontWeight: 900,
          }}
        >
          ✓ EŞLEŞTİ!
        </div>

        <div style={{ color: "#FCD34D", fontSize: 24, fontWeight: 700, marginBottom: 10 }}>
          İKİNİZ DE SAĞA KAYDIRDINIZ · IMDb 8.5
        </div>
        <div style={{ color: "#FFFFFF", fontSize: mode === "split" ? 42 : 52, fontWeight: 900, lineHeight: 1.15 }}>
          Bu Akşamın Ortak Filmi Hazır
        </div>
        <div style={{ color: "rgba(255,255,255,0.72)", fontSize: 24, marginTop: 12 }}>
          Bilimkurgu · Gerilim · 1s 58dk
        </div>
      </div>

      <div style={{ display: "flex", justifyContent: "center", gap: 48 }}>
        <div
          style={{
            width: 82,
            height: 82,
            borderRadius: 999,
            border: "2px solid #F43F5E",
            backgroundColor: "rgba(244, 63, 94, 0.16)",
            color: "#FB7185",
            fontSize: 34,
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
            width: 82,
            height: 82,
            borderRadius: 999,
            border: "2px solid #10B981",
            backgroundColor: "rgba(16, 185, 129, 0.18)",
            color: "#34D399",
            fontSize: 34,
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
  );
};
