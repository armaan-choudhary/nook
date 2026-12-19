import { ImageResponse } from "next/og";

export const dynamic = "force-static";
export const size = {
  width: 1200,
  height: 630,
};

export const contentType = "image/png";
export const alt = "Nook winter tree postcard inviting friends to hang a sealed wish";

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          background: "#1b123c",
          padding: 24,
          fontFamily: "system-ui, sans-serif",
        }}
      >
        <div
          style={{
            width: "100%",
            height: "100%",
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            padding: 50,
            border: "4px solid #ffc04c",
            borderRadius: 12,
            background:
              "linear-gradient(180deg, #1b123c 0%, #3a2264 56%, #7d4575 82%, #32285a 100%)",
            color: "#fff4d8",
            position: "relative",
            overflow: "hidden",
          }}
        >
          <div
            style={{
              position: "absolute",
              left: 0,
              bottom: -24,
              width: 1144,
              height: 118,
              borderTopLeftRadius: 520,
              borderTopRightRadius: 520,
              background: "linear-gradient(180deg, #b8b6df 0%, #7d79b0 100%)",
              display: "flex",
            }}
          />
          <svg
            width="1144"
            height="574"
            viewBox="0 0 1144 574"
            style={{ position: "absolute", left: 0, top: 0 }}
          >
            <circle cx="320" cy="64" r="2" fill="#ffe49e" opacity="0.7" />
            <circle cx="510" cy="76" r="3" fill="#fff6dc" opacity="0.85" />
            <circle cx="650" cy="128" r="2" fill="#fff6dc" opacity="0.65" />
            <circle cx="770" cy="58" r="2.5" fill="#ffe49e" opacity="0.75" />
            <circle cx="1028" cy="92" r="3" fill="#fff6dc" opacity="0.8" />
            <circle cx="1064" cy="192" r="2" fill="#ffe49e" opacity="0.65" />
            <circle cx="732" cy="206" r="2" fill="#fff6dc" opacity="0.55" />

            <circle cx="972" cy="108" r="54" fill="#ffd97a" opacity="0.16" />
            <circle cx="972" cy="108" r="34" fill="#ffe49e" />
            <circle cx="985" cy="100" r="30" fill="#2c1950" />

            <ellipse cx="904" cy="512" rx="108" ry="18" fill="#241848" opacity="0.45" />
            <rect x="884" y="446" width="40" height="66" rx="4" fill="#6b3d2e" />
            <polygon points="904,158 829,264 979,264" fill="#266353" />
            <polygon points="904,226 804,354 1004,354" fill="#1e5648" />
            <polygon points="904,300 776,452 1032,452" fill="#194a3f" />
            <polygon
              points="904,130 912,151 934,152 916,166 922,188 904,174 886,188 892,166 874,152 896,151"
              fill="#ffcf54"
            />
            <circle cx="876" cy="250" r="10" fill="#c73a47" />
            <circle cx="936" cy="294" r="9" fill="#ffc04c" />
            <circle cx="852" cy="346" r="11" fill="#ffc04c" />
            <circle cx="928" cy="380" r="12" fill="#c73a47" />
            <circle cx="874" cy="418" r="10" fill="#f6efe2" />
            <circle cx="966" cy="426" r="10" fill="#ffc04c" />
            <rect x="814" y="472" width="46" height="40" rx="4" fill="#b8323f" />
            <rect x="833" y="472" width="8" height="40" fill="#ffcf54" />
            <rect x="814" y="488" width="46" height="8" fill="#ffcf54" />
          </svg>

          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 12,
              fontSize: 32,
              fontWeight: 700,
              letterSpacing: 7,
              color: "#ffe29a",
              zIndex: 2,
            }}
          >
            <span>NOOK</span>
            <svg width="26" height="26" viewBox="0 0 24 24">
              <path d="M12 1L14.8 9.2L23 12L14.8 14.8L12 23L9.2 14.8L1 12L9.2 9.2Z" fill="#ffc04c" />
            </svg>
          </div>

          <div
            style={{
              display: "flex",
              flexDirection: "column",
              gap: 20,
              maxWidth: 660,
              zIndex: 2,
              marginBottom: 82,
            }}
          >
            <div
              style={{
                fontSize: 64,
                fontWeight: 800,
                lineHeight: 1.08,
                color: "#fff8eb",
              }}
            >
              Hang a sealed wish on this tree
            </div>
            <div
              style={{
                fontSize: 27,
                fontWeight: 500,
                lineHeight: 1.38,
                color: "#e6dcf6",
              }}
            >
              Pick an ornament, write a note, and keep it wrapped until reveal day.
            </div>
          </div>
        </div>
      </div>
    ),
    { ...size }
  );
}
