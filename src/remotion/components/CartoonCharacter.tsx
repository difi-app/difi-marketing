import React from "react";
import { useCurrentFrame, useVideoConfig } from "remotion";
import type { CartoonExpression, CharacterAppearance } from "../types";

interface CartoonCharacterProps {
  style: CharacterAppearance;
  expression: CartoonExpression;
  isSpeaking: boolean;
  holdingPhone?: boolean;
  side?: "left" | "right";
  scale?: number;
}

const SKIN_PALETTES = {
  light: { base: "#FAD7C0", shadow: "#E5B99E" },
  warm: { base: "#F2BE99", shadow: "#DA9F78" },
  tan: { base: "#DDA177", shadow: "#C1845A" },
};

export const CartoonCharacter: React.FC<CartoonCharacterProps> = ({
  style,
  expression,
  isSpeaking,
  holdingPhone = false,
  side = "left",
  scale = 1,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const phase = side === "left" ? 0 : 1.7;
  const bobY = Math.sin((frame / fps) * 2.4 + phase) * 4;

  const blinkCycle = (frame + (side === "left" ? 0 : 42)) % 96;
  const isBlinking =
    blinkCycle >= 91 && expression !== "shocked" && expression !== "happy";

  const mouthOpen = isSpeaking
    ? Math.abs(Math.sin((frame / fps) * 16)) * 16 + 4
    : 0;

  const sweatOffsetY = expression === "shocked" ? (frame * 1.4) % 18 : 0;
  const angerScale =
    expression === "angry" ? 1 + Math.sin((frame / fps) * 14) * 0.14 : 1;

  const skin = SKIN_PALETTES[style.skinTone] ?? SKIN_PALETTES.warm;
  const hairColor = style.hairColor || "#1E1B2E";
  const outfitColor = style.outfitColor || "#D97706";
  const accentColor = style.accentColor || "#F59E0B";

  const hasLongBackHair =
    style.hairStyle === "long" || style.hairStyle === "bob" || style.hairStyle === "bun";

  return (
    <div
      style={{
        transform: `translateY(${bobY}px) scale(${scale})`,
        transformOrigin: "center bottom",
        filter: isSpeaking
          ? `drop-shadow(0 18px 34px ${accentColor}48)`
          : "drop-shadow(0 12px 24px rgba(0,0,0,0.45))",
        opacity: isSpeaking ? 1 : 0.88,
      }}
    >
      <svg
        width="340"
        height="420"
        viewBox="0 0 340 420"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        {/* Top Bun Back */}
        {style.hairStyle === "bun" && (
          <circle
            cx="170"
            cy="52"
            r="34"
            fill={hairColor}
            stroke="#0F172A"
            strokeWidth="5"
          />
        )}

        {/* Back Hair for Long / Bob */}
        {hasLongBackHair && style.hairStyle !== "bun" && (
          <path
            d={
              style.hairStyle === "long"
                ? "M78 140 C64 235, 66 318, 92 346 L248 346 C274 318, 276 235, 262 140 C252 68, 88 68, 78 140 Z"
                : "M84 140 C70 212, 74 276, 98 296 L242 296 C266 276, 270 212, 256 140 C248 72, 92 72, 84 140 Z"
            }
            fill={hairColor}
            stroke="#0F172A"
            strokeWidth="5"
          />
        )}

        {/* Torso / Outfit */}
        <path
          d="M72 415 C74 328, 108 292, 170 292 C232 292, 266 328, 268 415 Z"
          fill={outfitColor}
          stroke="#0F172A"
          strokeWidth="6"
        />

        {/* Outfit Style Details */}
        {style.outfitStyle === "hoodie" && (
          <>
            <path
              d="M126 298 Q170 338 214 298"
              stroke="rgba(15, 23, 42, 0.45)"
              strokeWidth="12"
              strokeLinecap="round"
              fill="none"
            />
            <line x1="150" y1="322" x2="150" y2="372" stroke="#F8FAFC" strokeWidth="4" strokeLinecap="round" opacity="0.75" />
            <line x1="190" y1="322" x2="190" y2="372" stroke="#F8FAFC" strokeWidth="4" strokeLinecap="round" opacity="0.75" />
          </>
        )}
        {style.outfitStyle === "jacket" && (
          <>
            <path d="M148 296 L170 415 L192 296 Z" fill="#F8FAFC" opacity="0.9" />
            <line x1="146" y1="296" x2="160" y2="415" stroke="#0F172A" strokeWidth="5" />
            <line x1="194" y1="296" x2="180" y2="415" stroke="#0F172A" strokeWidth="5" />
          </>
        )}
        {style.outfitStyle === "sweater" && (
          <path
            d="M132 296 Q170 320 208 296"
            stroke="#F8FAFC"
            strokeWidth="8"
            strokeLinecap="round"
            opacity="0.35"
            fill="none"
          />
        )}
        {style.outfitStyle === "tshirt" && (
          <path
            d="M136 296 Q170 318 204 296"
            stroke="#0F172A"
            strokeWidth="6"
            strokeLinecap="round"
            fill="none"
          />
        )}

        {/* Neck */}
        <rect x="148" y="252" width="44" height="52" rx="18" fill={skin.shadow} />

        {/* Ears */}
        <circle cx="94" cy="182" r="18" fill={skin.base} stroke="#0F172A" strokeWidth="5" />
        <circle cx="246" cy="182" r="18" fill={skin.base} stroke="#0F172A" strokeWidth="5" />

        {/* Earrings */}
        {style.accessory === "earrings" && (
          <>
            <circle cx="92" cy="204" r="7" fill="#FDE047" stroke="#0F172A" strokeWidth="2.5" />
            <circle cx="248" cy="204" r="7" fill="#FDE047" stroke="#0F172A" strokeWidth="2.5" />
          </>
        )}

        {/* Head */}
        <rect
          x="96"
          y="92"
          width="148"
          height="174"
          rx="72"
          fill={skin.base}
          stroke="#0F172A"
          strokeWidth="6"
        />

        {/* Hair Front Variants */}
        {style.hairStyle === "curly" ? (
          <g fill={hairColor} stroke="#0F172A" strokeWidth="4.5">
            <circle cx="114" cy="108" r="24" />
            <circle cx="144" cy="92" r="26" />
            <circle cx="176" cy="88" r="26" />
            <circle cx="208" cy="96" r="25" />
            <circle cx="230" cy="116" r="22" />
          </g>
        ) : style.hairStyle === "spiky" ? (
          <path
            d="M94 148 L108 86 L138 106 L168 66 L194 102 L226 78 L246 146 C224 120, 198 112, 170 116 C142 120, 114 128, 94 148 Z"
            fill={hairColor}
            stroke="#0F172A"
            strokeWidth="5"
            strokeLinejoin="round"
          />
        ) : (
          <path
            d="M92 154 C94 92, 134 68, 172 68 C212 68, 246 96, 248 154 C226 124, 198 112, 170 114 C142 116, 116 132, 92 154 Z"
            fill={hairColor}
            stroke="#0F172A"
            strokeWidth="5"
            strokeLinejoin="round"
          />
        )}

        {/* Headwear: Cap or Beanie */}
        {style.accessory === "cap" && (
          <g>
            <path
              d="M92 122 C96 70, 244 70, 248 122 Z"
              fill={accentColor}
              stroke="#0F172A"
              strokeWidth="5"
            />
            <path
              d={side === "left" ? "M90 120 L272 124 L264 138 L92 132 Z" : "M68 124 L250 120 L248 132 L76 138 Z"}
              fill="#0F172A"
            />
          </g>
        )}
        {style.accessory === "beanie" && (
          <g>
            <path
              d="M90 128 C94 64, 246 64, 250 128 Z"
              fill={accentColor}
              stroke="#0F172A"
              strokeWidth="5"
            />
            <rect
              x="86"
              y="112"
              width="168"
              height="26"
              rx="13"
              fill={outfitColor}
              stroke="#0F172A"
              strokeWidth="5"
            />
          </g>
        )}

        {/* Blush for happy */}
        {expression === "happy" && (
          <>
            <ellipse cx="128" cy="202" rx="14" ry="8" fill="#FB7185" opacity="0.45" />
            <ellipse cx="212" cy="202" rx="14" ry="8" fill="#FB7185" opacity="0.45" />
          </>
        )}

        {/* Eyebrows */}
        {expression === "angry" ? (
          <>
            <path d="M122 154 L156 168" stroke="#0F172A" strokeWidth="7" strokeLinecap="round" />
            <path d="M218 154 L184 168" stroke="#0F172A" strokeWidth="7" strokeLinecap="round" />
          </>
        ) : expression === "shocked" ? (
          <>
            <path d="M122 146 Q140 134 156 146" stroke="#0F172A" strokeWidth="6" strokeLinecap="round" fill="none" />
            <path d="M184 146 Q200 134 218 146" stroke="#0F172A" strokeWidth="6" strokeLinecap="round" fill="none" />
          </>
        ) : expression === "smug" ? (
          <>
            <path d="M122 156 Q140 148 156 156" stroke="#0F172A" strokeWidth="6" strokeLinecap="round" fill="none" />
            <path d="M184 150 Q202 140 220 152" stroke="#0F172A" strokeWidth="6" strokeLinecap="round" fill="none" />
          </>
        ) : (
          <>
            <path d="M124 154 Q140 148 156 154" stroke="#0F172A" strokeWidth="5.5" strokeLinecap="round" fill="none" />
            <path d="M184 154 Q200 148 216 154" stroke="#0F172A" strokeWidth="5.5" strokeLinecap="round" fill="none" />
          </>
        )}

        {/* Eyes */}
        {expression === "happy" ? (
          <>
            <path d="M126 184 Q140 168 154 184" stroke="#0F172A" strokeWidth="6" strokeLinecap="round" fill="none" />
            <path d="M186 184 Q200 168 214 184" stroke="#0F172A" strokeWidth="6" strokeLinecap="round" fill="none" />
          </>
        ) : expression === "shocked" ? (
          <>
            <circle cx="140" cy="180" r="16" fill="#FFFFFF" stroke="#0F172A" strokeWidth="5" />
            <circle cx="200" cy="180" r="16" fill="#FFFFFF" stroke="#0F172A" strokeWidth="5" />
            <circle cx="140" cy="180" r="5" fill="#0F172A" />
            <circle cx="200" cy="180" r="5" fill="#0F172A" />
          </>
        ) : isBlinking ? (
          <>
            <line x1="126" y1="182" x2="154" y2="182" stroke="#0F172A" strokeWidth="6" strokeLinecap="round" />
            <line x1="186" y1="182" x2="214" y2="182" stroke="#0F172A" strokeWidth="6" strokeLinecap="round" />
          </>
        ) : (
          <>
            <ellipse cx="140" cy="180" rx="11" ry="12" fill="#0F172A" />
            <ellipse cx="200" cy="180" rx="11" ry="12" fill="#0F172A" />
            <circle cx="144" cy="176" r="3.5" fill="#FFFFFF" />
            <circle cx="204" cy="176" r="3.5" fill="#FFFFFF" />
          </>
        )}

        {/* Glasses / Round Glasses */}
        {style.accessory === "glasses" && (
          <g stroke="#0F172A" strokeWidth="5" fill="rgba(255,255,255,0.14)">
            <rect x="114" y="164" width="48" height="34" rx="8" />
            <rect x="178" y="164" width="48" height="34" rx="8" />
            <line x1="162" y1="180" x2="178" y2="180" />
            <line x1="96" y1="176" x2="114" y2="176" />
            <line x1="226" y1="176" x2="244" y2="176" />
          </g>
        )}
        {style.accessory === "round_glasses" && (
          <g stroke="#F8FAFC" strokeWidth="4.5" fill="rgba(255,255,255,0.12)">
            <circle cx="138" cy="180" r="22" />
            <circle cx="202" cy="180" r="22" />
            <line x1="160" y1="180" x2="180" y2="180" />
          </g>
        )}

        {/* Nose */}
        <path
          d="M170 188 L166 202 L174 204"
          stroke={skin.shadow}
          strokeWidth="4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Mouth */}
        {isSpeaking ? (
          <ellipse
            cx="170"
            cy="228"
            rx={18}
            ry={Math.max(5, mouthOpen)}
            fill="#450A0A"
            stroke="#0F172A"
            strokeWidth="5"
          />
        ) : expression === "shocked" ? (
          <ellipse cx="170" cy="228" rx="14" ry="18" fill="#450A0A" stroke="#0F172A" strokeWidth="5" />
        ) : expression === "angry" ? (
          <path d="M148 234 Q170 218 192 234" stroke="#0F172A" strokeWidth="6" strokeLinecap="round" fill="none" />
        ) : expression === "smug" ? (
          <path d="M150 226 Q174 236 196 218" stroke="#0F172A" strokeWidth="6" strokeLinecap="round" fill="none" />
        ) : expression === "happy" ? (
          <path d="M146 220 Q170 246 194 220 Z" fill="#FFFFFF" stroke="#0F172A" strokeWidth="5" strokeLinejoin="round" />
        ) : (
          <path d="M154 226 Q170 234 186 226" stroke="#0F172A" strokeWidth="5.5" strokeLinecap="round" fill="none" />
        )}

        {/* Shocked Sweat Drop */}
        {expression === "shocked" && (
          <g transform={`translate(234, ${116 + sweatOffsetY})`}>
            <path
              d="M12 0 C12 0, 24 16, 24 24 C24 31, 18.6 36, 12 36 C5.4 36, 0 31, 0 24 C0 16, 12 0, 12 0 Z"
              fill="#38BDF8"
              stroke="#0F172A"
              strokeWidth="3.5"
            />
          </g>
        )}

        {/* Angry Comic Vein Mark */}
        {expression === "angry" && (
          <g transform={`translate(236, 114) scale(${angerScale})`}>
            <path d="M0 10 L10 10 L10 0" stroke="#EF4444" strokeWidth="6" strokeLinecap="round" fill="none" />
            <path d="M26 10 L16 10 L16 0" stroke="#EF4444" strokeWidth="6" strokeLinecap="round" fill="none" />
            <path d="M0 18 L10 18 L10 28" stroke="#EF4444" strokeWidth="6" strokeLinecap="round" fill="none" />
            <path d="M26 18 L16 18 L16 28" stroke="#EF4444" strokeWidth="6" strokeLinecap="round" fill="none" />
          </g>
        )}

        {/* Smartphone Prop */}
        {holdingPhone && (
          <g transform={side === "left" ? "translate(210, 286) rotate(12)" : "translate(62, 286) rotate(-12)"}>
            <rect x="0" y="0" width="62" height="104" rx="14" fill="#0F172A" stroke="#64748B" strokeWidth="4" />
            <rect x="7" y="10" width="48" height="80" rx="8" fill={accentColor} opacity="0.88" />
            <circle cx="31" cy="96" r="3" fill="#94A3B8" />
          </g>
        )}
      </svg>
    </div>
  );
};
