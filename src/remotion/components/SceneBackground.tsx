import React from "react";
import { AbsoluteFill } from "remotion";
import type { BackgroundSceneId } from "../types";

interface SceneBackgroundProps {
  scene: BackgroundSceneId;
}

const GRADIENTS: Record<BackgroundSceneId, string> = {
  living_room: "linear-gradient(180deg, #070B19 0%, #0D142B 48%, #050711 100%)",
  cafe: "linear-gradient(180deg, #160D0B 0%, #261614 48%, #0D0706 100%)",
  bedroom_night: "linear-gradient(180deg, #0D0820 0%, #1B123A 50%, #070512 100%)",
  cinema_lobby: "linear-gradient(180deg, #19080E 0%, #270F1C 48%, #09050A 100%)",
  balcony_evening: "linear-gradient(180deg, #06141F 0%, #0E2538 50%, #040B12 100%)",
};

export const SceneBackground: React.FC<SceneBackgroundProps> = ({ scene }) => {
  return (
    <AbsoluteFill
      style={{
        background: GRADIENTS[scene] ?? GRADIENTS.living_room,
        pointerEvents: "none",
      }}
    >
      {scene === "living_room" && (
        <svg width="1080" height="1920" viewBox="0 0 1080 1920" fill="none" style={{ opacity: 0.44 }}>
          <ellipse cx="540" cy="640" rx="420" ry="240" fill="url(#tvGlow)" />
          <rect x="240" y="470" width="600" height="330" rx="18" fill="#0B1120" stroke="#1E293B" strokeWidth="6" />
          <rect x="260" y="490" width="560" height="290" rx="10" fill="#111C33" />
          <rect x="290" y="540" width="110" height="150" rx="8" fill="#1E293B" />
          <rect x="420" y="540" width="110" height="150" rx="8" fill="#27354F" />
          <rect x="550" y="540" width="110" height="150" rx="8" fill="#1E293B" />
          <rect x="680" y="540" width="110" height="150" rx="8" fill="#1E293B" />
          <rect x="190" y="835" width="700" height="44" rx="10" fill="#0B1120" />
          <line x1="120" y1="540" x2="120" y2="1280" stroke="#172033" strokeWidth="10" />
          <path d="M72 540 L168 540 L146 470 L94 470 Z" fill="#1E293B" />
          <rect x="90" y="1140" width="900" height="260" rx="46" fill="#090D1A" />
          <defs>
            <radialGradient id="tvGlow" cx="0" cy="0" r="1" gradientUnits="userSpaceOnUse" gradientTransform="translate(540 640) rotate(90) scale(240 420)">
              <stop stopColor="#38BDF8" stopOpacity="0.28" />
              <stop offset="1" stopColor="#050814" stopOpacity="0" />
            </radialGradient>
          </defs>
        </svg>
      )}

      {scene === "cafe" && (
        <svg width="1080" height="1920" viewBox="0 0 1080 1920" fill="none" style={{ opacity: 0.48 }}>
          {/* Warm pendant lamps */}
          <line x1="270" y1="0" x2="270" y2="390" stroke="#4A2C24" strokeWidth="6" />
          <path d="M210 440 Q270 370 330 440 Z" fill="#5C362C" />
          <ellipse cx="270" cy="520" rx="190" ry="150" fill="url(#cafeGlow)" />

          <line x1="810" y1="0" x2="810" y2="390" stroke="#4A2C24" strokeWidth="6" />
          <path d="M750 440 Q810 370 870 440 Z" fill="#5C362C" />
          <ellipse cx="810" cy="520" rx="190" ry="150" fill="url(#cafeGlow)" />

          {/* Arched cafe window */}
          <path d="M350 940 L350 560 A190 190 0 0 1 730 560 L730 940 Z" fill="#1D110F" stroke="#3D241E" strokeWidth="8" />
          <line x1="540" y1="370" x2="540" y2="940" stroke="#3D241E" strokeWidth="6" />
          <line x1="350" y1="680" x2="730" y2="680" stroke="#3D241E" strokeWidth="6" />

          {/* Cafe table & steaming cups silhouette */}
          <rect x="110" y="1210" width="860" height="40" rx="16" fill="#2A1713" />
          <rect x="480" y="1145" width="54" height="65" rx="10" fill="#4A2C24" />
          <rect x="560" y="1155" width="50" height="55" rx="10" fill="#4A2C24" />
          <defs>
            <radialGradient id="cafeGlow" cx="0" cy="0" r="1" gradientUnits="userSpaceOnUse" gradientTransform="translate(270 520) rotate(90) scale(150 190)">
              <stop stopColor="#F59E0B" stopOpacity="0.32" />
              <stop offset="1" stopColor="#160D0B" stopOpacity="0" />
            </radialGradient>
          </defs>
        </svg>
      )}

      {scene === "bedroom_night" && (
        <svg width="1080" height="1920" viewBox="0 0 1080 1920" fill="none" style={{ opacity: 0.5 }}>
          {/* Night window with stars & moon */}
          <rect x="260" y="380" width="560" height="440" rx="22" fill="#0B071C" stroke="#2D225A" strokeWidth="8" />
          <circle cx="710" cy="480" r="40" fill="#FDE68A" opacity="0.7" />
          <circle cx="728" cy="468" r="36" fill="#0B071C" />
          <circle cx="340" cy="460" r="4" fill="#E2E8F0" />
          <circle cx="430" cy="520" r="3" fill="#E2E8F0" />
          <circle cx="520" cy="440" r="4.5" fill="#E2E8F0" />
          <circle cx="610" cy="560" r="3" fill="#E2E8F0" />
          <circle cx="380" cy="610" r="3.5" fill="#E2E8F0" />
          {/* Fairy string lights */}
          <path d="M100 350 Q540 430 980 350" stroke="#6D28D9" strokeWidth="4" fill="none" />
          {[200, 320, 440, 560, 680, 800, 900].map((cx, idx) => (
            <circle key={cx} cx={cx} cy={368 + Math.sin(idx) * 18} r="10" fill="#C084FC" opacity="0.85" />
          ))}
          {/* Ambient LED purple strip */}
          <rect x="120" y="920" width="840" height="10" rx="5" fill="#A855F7" opacity="0.6" />
          <ellipse cx="540" cy="930" rx="440" ry="110" fill="url(#bedGlow)" />
          <defs>
            <radialGradient id="bedGlow" cx="0" cy="0" r="1" gradientUnits="userSpaceOnUse" gradientTransform="translate(540 930) rotate(90) scale(110 440)">
              <stop stopColor="#A855F7" stopOpacity="0.3" />
              <stop offset="1" stopColor="#0D0820" stopOpacity="0" />
            </radialGradient>
          </defs>
        </svg>
      )}

      {scene === "cinema_lobby" && (
        <svg width="1080" height="1920" viewBox="0 0 1080 1920" fill="none" style={{ opacity: 0.48 }}>
          {/* Cinema screen & curtains */}
          <rect x="190" y="420" width="700" height="390" rx="14" fill="#170B14" stroke="#4C1D3D" strokeWidth="6" />
          <ellipse cx="540" cy="615" rx="410" ry="230" fill="url(#cinemaGlow)" />
          {/* Poster frames */}
          <rect x="70" y="470" width="90" height="240" rx="8" fill="#2A1120" stroke="#581C3A" strokeWidth="4" />
          <rect x="920" y="470" width="90" height="240" rx="8" fill="#2A1120" stroke="#581C3A" strokeWidth="4" />
          {/* Cinema seats silhouette */}
          {[140, 300, 460, 620, 780].map((x) => (
            <rect key={x} x={x} y="1160" width="135" height="210" rx="28" fill="#280D1B" />
          ))}
          <defs>
            <radialGradient id="cinemaGlow" cx="0" cy="0" r="1" gradientUnits="userSpaceOnUse" gradientTransform="translate(540 615) rotate(90) scale(230 410)">
              <stop stopColor="#FB7185" stopOpacity="0.28" />
              <stop offset="1" stopColor="#19080E" stopOpacity="0" />
            </radialGradient>
          </defs>
        </svg>
      )}

      {scene === "balcony_evening" && (
        <svg width="1080" height="1920" viewBox="0 0 1080 1920" fill="none" style={{ opacity: 0.5 }}>
          {/* Moon */}
          <circle cx="840" cy="430" r="52" fill="#BAE6FD" opacity="0.65" />
          <circle cx="862" cy="416" r="46" fill="#091C2B" />
          {/* Distant city skyline */}
          <rect x="40" y="720" width="130" height="500" fill="#0B1F30" />
          <rect x="190" y="610" width="150" height="610" fill="#0E273D" />
          <rect x="370" y="690" width="120" height="530" fill="#0B1F30" />
          <rect x="520" y="560" width="170" height="660" fill="#102C45" />
          <rect x="720" y="660" width="140" height="560" fill="#0D2438" />
          <rect x="890" y="620" width="150" height="600" fill="#0B1F30" />
          {/* Warm city window lights */}
          {[
            [225, 650], [275, 650], [225, 710], [560, 610], [620, 610],
            [560, 670], [620, 730], [760, 710], [930, 680], [980, 740],
          ].map(([x, y], i) => (
            <rect key={i} x={x} y={y} width="22" height="28" rx="3" fill="#FDE68A" opacity="0.55" />
          ))}
          {/* Balcony railing */}
          <line x1="0" y1="1080" x2="1080" y2="1080" stroke="#1E3A5F" strokeWidth="14" />
          {[90, 210, 330, 450, 570, 690, 810, 930].map((x) => (
            <line key={x} x1={x} y1="1080" x2={x} y2="1360" stroke="#162E4D" strokeWidth="8" />
          ))}
        </svg>
      )}
    </AbsoluteFill>
  );
};
