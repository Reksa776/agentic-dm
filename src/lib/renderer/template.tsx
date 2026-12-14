/**
 * Satori markup for one 1080×1350 (4:5) campaign slide.
 *
 * Inline styles only: Satori has no stylesheet cascade. Every container that
 * holds more than one child declares `display: flex`.
 */
import type { ReactElement } from "react";

export type SlideTemplateProps = {
  headline: string;
  bodyText: string;
  primaryColor: string;
  secondaryColor: string;
  backgroundDataUri: string | null;
  slideNumber: number;
  totalSlides: number;
  clientName: string;
  headlineSize: number;
  bodySize: number;
};

function normalizeHex(value: string, fallback: string): string {
  return /^#[0-9a-fA-F]{6}$/.test(value) ? value : fallback;
}

export function readableTextColor(hex: string): string {
  const value = normalizeHex(hex, "#111111").replace("#", "");
  const r = Number.parseInt(value.slice(0, 2), 16);
  const g = Number.parseInt(value.slice(2, 4), 16);
  const b = Number.parseInt(value.slice(4, 6), 16);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.62 ? "#0b0e0c" : "#ffffff";
}

export function buildSlideTemplate(
  props: SlideTemplateProps,
): ReactElement {
  const primaryColor = normalizeHex(props.primaryColor, "#111111");
  const secondaryColor = normalizeHex(props.secondaryColor, "#F5F5F5");
  const textColor = readableTextColor(primaryColor);
  const badgeTextColor = readableTextColor(secondaryColor);
  const slideLabel = String(props.slideNumber).padStart(2, "0");
  const totalLabel = String(props.totalSlides).padStart(2, "0");

  return (
    <div
      style={{
        width: "1080px",
        height: "1350px",
        display: "flex",
        position: "relative",
        overflow: "hidden",
        backgroundColor: primaryColor,
        fontFamily: '"DejaVu Sans", sans-serif',
      }}
    >
      {props.backgroundDataUri ? (
        // eslint-disable-next-line @next/next/no-img-element -- Satori renders this tree, not the DOM.
        <img
          src={props.backgroundDataUri}
          alt=""
          width={1080}
          height={1350}
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            width: "1080px",
            height: "1350px",
            objectFit: "cover",
          }}
        />
      ) : (
        <div
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            width: "1080px",
            height: "1350px",
            display: "flex",
            backgroundImage: `linear-gradient(155deg, ${secondaryColor} 0%, ${primaryColor} 46%, ${primaryColor} 100%)`,
          }}
        />
      )}

      {/* Legibility scrim: darkens the bottom where the copy lives. */}
      <div
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          width: "1080px",
          height: "1350px",
          display: "flex",
          backgroundImage: `linear-gradient(180deg, rgba(0,0,0,0.10) 0%, rgba(0,0,0,0.18) 40%, ${primaryColor}DD 78%, ${primaryColor} 100%)`,
        }}
      />

              <div
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            width: "1080px",
            height: "1350px",
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            boxSizing: "border-box",
            padding: "68px",
          }}
        >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            width: "944px",
          }}
        >
          <div style={{ display: "flex", alignItems: "center" }}>
            <div
              style={{
                display: "flex",
                padding: "12px 20px",
                borderRadius: "10px",
                backgroundColor: secondaryColor,
                color: badgeTextColor,
                fontSize: "22px",
                fontWeight: 700,
                letterSpacing: "2px",
              }}
            >
              {`SLIDE ${slideLabel}`}
            </div>
            <div
              style={{
                display: "flex",
                marginLeft: "20px",
                fontSize: "22px",
                fontWeight: 700,
                letterSpacing: "1.5px",
                textTransform: "uppercase",
                color: textColor,
                opacity: 0.78,
              }}
            >
              {props.clientName}
            </div>
          </div>
          <div
            style={{
              display: "flex",
              fontSize: "22px",
              letterSpacing: "2px",
              color: textColor,
              opacity: 0.6,
            }}
          >
            {`${slideLabel} / ${totalLabel}`}
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column" }}>
          <div
            style={{
              display: "flex",
              width: "104px",
              height: "10px",
              borderRadius: "999px",
              marginBottom: "34px",
              backgroundColor: secondaryColor,
            }}
          />

          <div
            style={{
              display: "flex",
              fontSize: `${props.headlineSize}px`,
              fontWeight: 700,
              lineHeight: 1.1,
              letterSpacing: "-1px",
              color: textColor,
            }}
          >
            {props.headline}
          </div>

          <div
            style={{
              display: "flex",
              marginTop: "24px",
              fontSize: `${props.bodySize}px`,
              lineHeight: 1.45,
              color: textColor,
              opacity: 0.86,
            }}
          >
            {props.bodyText}
          </div>

          <div
            style={{
              display: "flex",
              alignItems: "center",
              marginTop: "36px",
              fontSize: "20px",
              letterSpacing: "1.5px",
              textTransform: "uppercase",
              color: secondaryColor,
              opacity: 0.9,
            }}
          >
            {`${props.clientName} · SIAP TAYANG`}
          </div>
        </div>
      </div>
    </div>
  );
}

/** Shrink type for long copy so it never overflows the canvas. */
export function fitHeadlineSize(headline: string): number {
  const length = headline.trim().length;
  if (length <= 34) return 88;
  if (length <= 56) return 74;
  if (length <= 80) return 62;
  return 52;
}

export function fitBodySize(bodyText: string): number {
  const length = bodyText.trim().length;
  if (length <= 140) return 34;
  if (length <= 260) return 30;
  return 26;
}
