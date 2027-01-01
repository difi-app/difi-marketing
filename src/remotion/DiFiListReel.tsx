import React from "react";
import {
  AbsoluteFill,
  Audio,
  Img,
  interpolate,
  Sequence,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { AppViewport } from "./components/AppViewport";
import type { DiFiListReelProps, ListReelSlide } from "./types";

interface TimedSlide extends ListReelSlide {
  startFrame: number;
  durationFrames: number;
}

const GOLD = "#C9A66B";

export const DiFiListReel: React.FC<DiFiListReelProps> = ({
  topKicker,
  ctaLabel,
  appRecordingSrc,
  slides,
}) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();

  const timeline: TimedSlide[] = [];
  let cursor = 0;
  for (const s of slides) {
    const durationFrames = Math.max(20, Math.round((s.durationSec || 3.5) * fps));
    timeline.push({ ...s, startFrame: cursor, durationFrames });
    cursor += durationFrames;
  }

  const active =
    timeline.find((s) => frame >= s.startFrame && frame < s.startFrame + s.durationFrames) ??
    timeline[timeline.length - 1];

  if (!active) return null;

  const localFrame = Math.max(0, frame - active.startFrame);
  const enter = spring({
    frame: localFrame,
    fps,
    config: { damping: 15, stiffness: 180, mass: 0.75 },
  });

  const slowZoom = interpolate(localFrame, [0, active.durationFrames], [1.0, 1.08]);
  const progressPct = Math.min(
    100,
    Math.max(0, (frame / Math.max(1, durationInFrames - 1)) * 100)
  );

  const words = active.voiceText.trim().split(/\s+/).filter(Boolean);
  const speakRatio = Math.min(
    0.999,
    Math.max(0, localFrame / Math.max(1, active.durationFrames - Math.round(fps * 0.2)))
  );
  const activeWordIdx = Math.floor(speakRatio * words.length);

  const ctaStartFrame = timeline.find((s) => s.kind === "cta")?.startFrame ?? 0;

  return (
    <AbsoluteFill
      style={{
        backgroundColor: "#090A0E",
        fontFamily: "'Inter', 'Segoe UI', system-ui, sans-serif",
        overflow: "hidden",
      }}
    >
      {/* Subtle Ambient Background Layer */}
      {active.kind === "movie" && active.posterSrc ? (
        <AbsoluteFill style={{ opacity: 0.28, transform: `scale(${slowZoom * 1.12})` }}>
          <Img
            src={staticFile(active.posterSrc)}
            style={{
              width: "100%",
              height: "100%",
              objectFit: "cover",
              filter: "blur(32px) saturate(1.15)",
            }}
          />
        </AbsoluteFill>
      ) : null}

      <AbsoluteFill
        style={{
          background:
            "radial-gradient(circle at 50% 25%, rgba(201,166,107,0.12) 0%, rgba(9,10,14,0.88) 58%, rgba(7,8,11,0.98) 100%)",
        }}
      />

      {/* Royalty-free background groove + voiceover + SFX */}
      <Audio src={staticFile("sfx/bg-lofi-groove.mp3")} volume={0.16} loop />

      {timeline.map((slide, idx) => {
        const sfx =
          slide.kind === "cta"
            ? "sfx/sfx-ding.mp3"
            : idx > 0
            ? "sfx/sfx-whoosh.mp3"
            : null;
        return (
          <React.Fragment key={slide.id}>
            {slide.audioSrc ? (
              <Sequence from={slide.startFrame} durationInFrames={slide.durationFrames}>
                <Audio src={staticFile(slide.audioSrc)} volume={1} />
              </Sequence>
            ) : null}
            {sfx ? (
              <Sequence from={slide.startFrame} durationInFrames={Math.min(20, slide.durationFrames)}>
                <Audio src={staticFile(sfx)} volume={slide.kind === "cta" ? 0.3 : 0.32} />
              </Sequence>
            ) : null}
          </React.Fragment>
        );
      })}

      {/* TOP KICKER BAR */}
      <div
        style={{
          position: "absolute",
          top: 76,
          left: 56,
          right: 56,
          display: "flex",
          justifyContent: "center",
          zIndex: 20,
        }}
      >
        <div
          style={{
            backgroundColor: "rgba(18, 18, 22, 0.85)",
            border: `2px solid ${GOLD}66`,
            borderRadius: 999,
            padding: "12px 30px",
          }}
        >
          <span
            style={{
              color: GOLD,
              fontSize: 24,
              fontWeight: 800,
              letterSpacing: 2.2,
              textTransform: "uppercase",
            }}
          >
            {topKicker}
          </span>
        </div>
      </div>

      {/* HOOK SLIDE */}
      {active.kind === "hook" && (
        <div
          style={{
            position: "absolute",
            top: 280,
            left: 64,
            right: 64,
            bottom: 420,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            textAlign: "center",
            transform: `scale(${interpolate(enter, [0, 1], [0.9, 1])})`,
            opacity: interpolate(enter, [0, 1], [0.2, 1]),
          }}
        >
          {active.badge ? (
            <div
              style={{
                backgroundColor: GOLD,
                color: "#110E08",
                padding: "10px 28px",
                borderRadius: 12,
                fontSize: 28,
                fontWeight: 900,
                letterSpacing: 1.5,
                marginBottom: 34,
                textTransform: "uppercase",
              }}
            >
              {active.badge}
            </div>
          ) : null}

          <h1
            style={{
              color: "#F8F7F4",
              fontSize: 74,
              fontWeight: 900,
              lineHeight: 1.12,
              letterSpacing: -1,
              margin: 0,
              textShadow: "0 16px 40px rgba(0,0,0,0.65)",
            }}
          >
            {active.title}
          </h1>

          {active.subtitle ? (
            <p
              style={{
                color: "#CBD5E1",
                fontSize: 34,
                fontWeight: 600,
                marginTop: 28,
                lineHeight: 1.35,
              }}
            >
              {active.subtitle}
            </p>
          ) : null}
        </div>
      )}

      {/* MOVIE POSTER SLIDE (LARGE CINEMATIC POSTER) */}
      {active.kind === "movie" && (
        <div
          style={{
            position: "absolute",
            top: 168,
            left: 44,
            right: 44,
            bottom: 350,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            transform: `translateY(${interpolate(enter, [0, 1], [44, 0])}px)`,
            opacity: interpolate(enter, [0, 1], [0.25, 1]),
          }}
        >
          {/* Large Poster Card (780 x 1140) */}
          <div
            style={{
              position: "relative",
              width: 780,
              height: 1140,
              borderRadius: 36,
              overflow: "hidden",
              border: `3.5px solid ${GOLD}99`,
              boxShadow: "0 36px 96px rgba(0, 0, 0, 0.82)",
              backgroundColor: "#14151B",
            }}
          >
            {active.posterSrc ? (
              <Img
                src={staticFile(active.posterSrc)}
                style={{
                  width: "100%",
                  height: "100%",
                  objectFit: "cover",
                  transform: `scale(${slowZoom})`,
                }}
              />
            ) : (
              <div
                style={{
                  width: "100%",
                  height: "100%",
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  justifyContent: "center",
                  padding: 56,
                  textAlign: "center",
                  background:
                    "linear-gradient(145deg, #1A1B24 0%, #0D0E14 100%)",
                }}
              >
                <span style={{ color: GOLD, fontSize: 140, fontWeight: 900 }}>
                  {active.badge || "★"}
                </span>
                <span
                  style={{
                    color: "#F8F7F4",
                    fontSize: 58,
                    fontWeight: 900,
                    marginTop: 22,
                    lineHeight: 1.15,
                  }}
                >
                  {active.title}
                </span>
              </div>
            )}

            {/* Rank Number Badge */}
            {active.badge ? (
              <div
                style={{
                  position: "absolute",
                  top: 26,
                  left: 26,
                  backgroundColor: GOLD,
                  color: "#110E08",
                  width: 92,
                  height: 92,
                  borderRadius: 24,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontSize: 44,
                  fontWeight: 900,
                  boxShadow: "0 12px 30px rgba(0,0,0,0.55)",
                }}
              >
                {active.badge}
              </div>
            ) : null}

            {/* Rating Pill */}
            {active.ratingLabel ? (
              <div
                style={{
                  position: "absolute",
                  top: 30,
                  right: 26,
                  backgroundColor: "rgba(9, 10, 14, 0.88)",
                  border: `2px solid ${GOLD}AA`,
                  color: "#F8F7F4",
                  padding: "12px 24px",
                  borderRadius: 16,
                  fontSize: 30,
                  fontWeight: 800,
                }}
              >
                {active.ratingLabel}
              </div>
            ) : null}

            {/* Sleek Cinematic Title Gradient Overlay at Bottom of Poster */}
            <div
              style={{
                position: "absolute",
                left: 0,
                right: 0,
                bottom: 0,
                padding: "96px 34px 32px",
                background:
                  "linear-gradient(180deg, rgba(9,10,14,0) 0%, rgba(9,10,14,0.86) 52%, rgba(9,10,14,0.97) 100%)",
                textAlign: "center",
              }}
            >
              <div
                style={{
                  color: "#FFFFFF",
                  fontSize: 52,
                  fontWeight: 900,
                  letterSpacing: -0.6,
                  lineHeight: 1.12,
                  textShadow: "0 6px 24px rgba(0,0,0,0.8)",
                }}
              >
                {active.title}
              </div>
              {active.subtitle ? (
                <div
                  style={{
                    color: GOLD,
                    fontSize: 28,
                    fontWeight: 700,
                    marginTop: 10,
                  }}
                >
                  {active.subtitle}
                </div>
              ) : null}
            </div>
          </div>
        </div>
      )}

      {/* CTA + REAL DI-FI APP RECORDING SLIDE */}
      {active.kind === "cta" && (
        <div
          style={{
            position: "absolute",
            top: 190,
            left: 52,
            right: 52,
            bottom: 450,
            zIndex: 10,
          }}
        >
          <Sequence from={ctaStartFrame} layout="none">
            <AppViewport appRecordingSrc={appRecordingSrc} mode="fullscreen" />
          </Sequence>
        </div>
      )}

      {/* BOTTOM WORD-HIGHLIGHT CAPTION BOX */}
      <div
        style={{
          position: "absolute",
          left: 48,
          right: 48,
          bottom: active.kind === "cta" ? 185 : 82,
          zIndex: 30,
          transform: `translateY(${interpolate(enter, [0, 1], [16, 0])}px)`,
        }}
      >
        <div
          style={{
            backgroundColor: "rgba(12, 13, 18, 0.92)",
            border: `2.5px solid ${GOLD}88`,
            borderRadius: 26,
            padding: "26px 32px",
            textAlign: "center",
            boxShadow: "0 20px 50px rgba(0, 0, 0, 0.72)",
          }}
        >
          <p
            style={{
              margin: 0,
              fontSize: 38,
              fontWeight: 700,
              lineHeight: 1.32,
              color: "#F2F1ED",
            }}
          >
            {words.map((word, idx) => (
              <span
                key={idx}
                style={{
                  color: idx === activeWordIdx ? GOLD : idx < activeWordIdx ? "#FFFFFF" : "#A1A1AA",
                }}
              >
                {word}
                {idx < words.length - 1 ? " " : ""}
              </span>
            ))}
          </p>
        </div>
      </div>

      {/* FINAL CTA BANNER */}
      {active.kind === "cta" && (
        <div
          style={{
            position: "absolute",
            left: 48,
            right: 48,
            bottom: 64,
            zIndex: 35,
          }}
        >
          <div
            style={{
              backgroundColor: GOLD,
              borderRadius: 20,
              padding: "22px 28px",
              textAlign: "center",
              boxShadow: "0 14px 40px rgba(201,166,107,0.35)",
            }}
          >
            <span
              style={{
                color: "#110E08",
                fontSize: 32,
                fontWeight: 900,
                letterSpacing: 1.2,
                textTransform: "uppercase",
              }}
            >
              {ctaLabel}
            </span>
          </div>
        </div>
      )}

      {/* PROGRESS BAR */}
      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          bottom: 0,
          height: 10,
          backgroundColor: "rgba(255,255,255,0.1)",
          zIndex: 40,
        }}
      >
        <div
          style={{
            width: `${progressPct}%`,
            height: "100%",
            backgroundColor: GOLD,
          }}
        />
      </div>
    </AbsoluteFill>
  );
};
