import React from "react";
import {
  AbsoluteFill,
  Audio,
  interpolate,
  Sequence,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import {
  DEFAULT_CHAR1_STYLE,
  DEFAULT_CHAR2_STYLE,
  type CartoonDialogueLine,
  type DiFiCartoonReelProps,
} from "./types";
import { CartoonCharacter } from "./components/CartoonCharacter";
import { AppViewport } from "./components/AppViewport";
import { SceneBackground } from "./components/SceneBackground";

interface TimedLine extends CartoonDialogueLine {
  startFrame: number;
  durationFrames: number;
}

export const DiFiCartoonReel: React.FC<DiFiCartoonReelProps> = ({
  hookTitle,
  character1Name,
  character2Name,
  character1Style = DEFAULT_CHAR1_STYLE,
  character2Style = DEFAULT_CHAR2_STYLE,
  backgroundScene = "living_room",
  ctaLabel,
  appRecordingSrc,
  lines,
}) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();

  const timeline: TimedLine[] = [];
  let cursor = 0;
  for (const line of lines) {
    const durationFrames = Math.max(15, Math.round((line.durationSec || 3.5) * fps));
    timeline.push({
      ...line,
      startFrame: cursor,
      durationFrames,
    });
    cursor += durationFrames;
  }

  const activeLine =
    timeline.find((l) => frame >= l.startFrame && frame < l.startFrame + l.durationFrames) ??
    timeline[timeline.length - 1];

  if (!activeLine) {
    return null;
  }

  const localFrame = Math.max(0, frame - activeLine.startFrame);
  const lineEnter = spring({
    frame: localFrame,
    fps,
    config: { damping: 16, stiffness: 190, mass: 0.7 },
  });

  const isChar1Speaking =
    activeLine.speaker === "char1" || activeLine.speaker === "mert";
  const speakerName = isChar1Speaking ? character1Name : character2Name;
  const activeStyle = isChar1Speaking ? character1Style : character2Style;
  const speakerAccent = activeStyle.accentColor;

  const char1Expression = isChar1Speaking
    ? activeLine.expression
    : activeLine.otherExpression;
  const char2Expression = isChar1Speaking
    ? activeLine.otherExpression
    : activeLine.expression;

  const targetPanX = isChar1Speaking ? 85 : -85;
  const cameraPanX = interpolate(lineEnter, [0, 1], [0, targetPanX]);
  const cameraZoom = interpolate(lineEnter, [0, 1], [1.0, 1.07]);

  const firstAppSceneStartFrame =
    timeline.find((l) => l.sceneType === "split" || l.sceneType === "fullscreen")
      ?.startFrame ?? 0;

  const progressPct = Math.min(
    100,
    Math.max(0, (frame / Math.max(1, durationInFrames - 1)) * 100)
  );

  // Active word highlight index inside current spoken dialogue (zero layout shift)
  const words = activeLine.text.trim().split(/\s+/).filter(Boolean);
  const speakRatio = Math.min(
    0.999,
    Math.max(0, localFrame / Math.max(1, activeLine.durationFrames - Math.round(fps * 0.25)))
  );
  const activeWordIdx = Math.floor(speakRatio * words.length);

  return (
    <AbsoluteFill
      style={{
        fontFamily: "'Inter', 'Segoe UI', system-ui, sans-serif",
        overflow: "hidden",
      }}
    >
      {/* Dynamic Environment Background */}
      <SceneBackground scene={backgroundScene} />

      {/* Subtle Royalty-Free Background Bed (ducked low beneath dialogue) */}
      <Audio src={staticFile("sfx/bg-lofi-groove.mp3")} volume={0.14} loop />

      {/* Synced Dialogue Audio + Scene Transition SFX */}
      {timeline.map((item, idx) => {
        const sfxFile =
          item.sceneType === "split"
            ? "sfx/sfx-whoosh.mp3"
            : item.sceneType === "fullscreen" || item.sceneType === "outro"
            ? "sfx/sfx-ding.mp3"
            : idx > 0
            ? "sfx/sfx-pop.mp3"
            : null;
        const sfxVol =
          item.sceneType === "split" ? 0.3 : item.sceneType === "fullscreen" ? 0.26 : 0.2;

        return (
          <React.Fragment key={item.id}>
            {item.audioSrc ? (
              <Sequence from={item.startFrame} durationInFrames={item.durationFrames}>
                <Audio src={staticFile(item.audioSrc)} volume={1} />
              </Sequence>
            ) : null}
            {sfxFile ? (
              <Sequence from={item.startFrame} durationInFrames={Math.min(20, item.durationFrames)}>
                <Audio src={staticFile(sfxFile)} volume={sfxVol} />
              </Sequence>
            ) : null}
          </React.Fragment>
        );
      })}

      {/* TOP SAFE-AREA HEADER */}
      <div
        style={{
          position: "absolute",
          top: 56,
          left: 48,
          right: 48,
          height: 170,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          textAlign: "center",
          zIndex: 20,
        }}
      >
        <div
          style={{
            backgroundColor: "rgba(7, 11, 25, 0.78)",
            border: "2px solid rgba(255, 255, 255, 0.14)",
            borderRadius: 24,
            padding: "18px 34px",
            boxShadow: "0 12px 32px rgba(0, 0, 0, 0.4)",
          }}
        >
          <span
            style={{
              color: "#FFFFFF",
              fontSize: activeLine.sceneType === "fullscreen" ? 40 : 48,
              fontWeight: 900,
              letterSpacing: 1.2,
              lineHeight: 1.15,
              textTransform: "uppercase",
            }}
          >
            {hookTitle}
          </span>
        </div>
      </div>

      {/* STAGE 1 & STAGE 4: DIALOGUE / OUTRO */}
      {(activeLine.sceneType === "dialogue" || activeLine.sceneType === "outro") && (
        <div
          style={{
            position: "absolute",
            top: 260,
            left: 0,
            right: 0,
            bottom: activeLine.sceneType === "outro" ? 500 : 390,
            display: "flex",
            alignItems: "flex-end",
            justifyContent: "center",
            gap: 44,
            transform: `translateX(${cameraPanX}px) scale(${cameraZoom})`,
            transformOrigin: "center 70%",
          }}
        >
          <CartoonCharacter
            style={character1Style}
            expression={char1Expression}
            isSpeaking={isChar1Speaking}
            holdingPhone={activeLine.sceneType === "dialogue"}
            side="left"
            scale={isChar1Speaking ? 1.14 : 0.98}
          />
          <CartoonCharacter
            style={character2Style}
            expression={char2Expression}
            isSpeaking={!isChar1Speaking}
            holdingPhone={activeLine.sceneType === "dialogue"}
            side="right"
            scale={!isChar1Speaking ? 1.14 : 0.98}
          />
        </div>
      )}

      {/* STAGE 2: SPLIT-SCREEN */}
      {activeLine.sceneType === "split" && (
        <>
          <div
            style={{
              position: "absolute",
              top: 244,
              left: 56,
              right: 56,
              height: 760,
              zIndex: 10,
            }}
          >
            <Sequence from={firstAppSceneStartFrame} layout="none">
              <AppViewport appRecordingSrc={appRecordingSrc} mode="split" />
            </Sequence>
          </div>

          <div
            style={{
              position: "absolute",
              top: 1020,
              left: 0,
              right: 0,
              bottom: 380,
              display: "flex",
              alignItems: "flex-end",
              justifyContent: "center",
            }}
          >
            <CartoonCharacter
              style={activeStyle}
              expression={activeLine.expression}
              isSpeaking={true}
              holdingPhone={false}
              side={isChar1Speaking ? "left" : "right"}
              scale={1.08}
            />
          </div>
        </>
      )}

      {/* STAGE 3: FULLSCREEN APP DEMO */}
      {activeLine.sceneType === "fullscreen" && (
        <div
          style={{
            position: "absolute",
            top: 244,
            left: 44,
            right: 44,
            bottom: 390,
            zIndex: 10,
          }}
        >
          <Sequence from={firstAppSceneStartFrame} layout="none">
            <AppViewport appRecordingSrc={appRecordingSrc} mode="fullscreen" />
          </Sequence>
        </div>
      )}

      {/* BOTTOM DIALOGUE BOX */}
      <div
        style={{
          position: "absolute",
          left: 48,
          right: 48,
          bottom: activeLine.sceneType === "outro" ? 190 : 88,
          zIndex: 30,
          transform: `translateY(${interpolate(lineEnter, [0, 1], [18, 0])}px)`,
          opacity: interpolate(lineEnter, [0, 1], [0.65, 1]),
        }}
      >
        <div
          style={{
            backgroundColor: "rgba(9, 13, 28, 0.92)",
            border: `3.5px solid ${speakerAccent}`,
            borderRadius: 28,
            padding: "28px 34px 30px 34px",
            boxShadow: `0 18px 46px rgba(0, 0, 0, 0.65), 0 0 28px ${speakerAccent}44`,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 14, marginBottom: 14 }}>
            <span
              style={{
                backgroundColor: speakerAccent,
                color: "#070B19",
                padding: "6px 20px",
                borderRadius: 999,
                fontSize: 26,
                fontWeight: 900,
                letterSpacing: 0.6,
                textTransform: "uppercase",
              }}
            >
              {speakerName}
            </span>
          </div>

          <p
            style={{
              margin: 0,
              color: "#F8FAFC",
              fontSize: 40,
              fontWeight: 700,
              lineHeight: 1.3,
              letterSpacing: -0.2,
            }}
          >
            {words.map((word, idx) => (
              <span
                key={idx}
                style={{
                  color: idx === activeWordIdx ? speakerAccent : idx < activeWordIdx ? "#FFFFFF" : "#CBD5E1",
                }}
              >
                {word}
                {idx < words.length - 1 ? " " : ""}
              </span>
            ))}
          </p>
        </div>
      </div>

      {/* STAGE 4 OUTRO CTA BOX */}
      {activeLine.sceneType === "outro" && (
        <div
          style={{
            position: "absolute",
            left: 48,
            right: 48,
            bottom: 68,
            zIndex: 35,
            display: "flex",
            justifyContent: "center",
          }}
        >
          <div
            style={{
              width: "100%",
              background: `linear-gradient(90deg, ${character1Style.accentColor} 0%, #FB7185 50%, ${character2Style.accentColor} 100%)`,
              padding: 3.5,
              borderRadius: 22,
              boxShadow: `0 14px 40px ${character1Style.accentColor}48`,
            }}
          >
            <div
              style={{
                backgroundColor: "#090D1C",
                borderRadius: 19,
                padding: "20px 28px",
                textAlign: "center",
              }}
            >
              <span
                style={{
                  color: "#FFFFFF",
                  fontSize: 32,
                  fontWeight: 900,
                  letterSpacing: 1.4,
                  textTransform: "uppercase",
                }}
              >
                {ctaLabel}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* SLEEK BOTTOM PROGRESS BAR */}
      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          bottom: 0,
          height: 12,
          backgroundColor: "rgba(255, 255, 255, 0.12)",
          zIndex: 40,
        }}
      >
        <div
          style={{
            width: `${progressPct}%`,
            height: "100%",
            background: `linear-gradient(90deg, ${character1Style.accentColor} 0%, ${speakerAccent} 100%)`,
          }}
        />
      </div>
    </AbsoluteFill>
  );
};
