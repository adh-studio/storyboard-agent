import React from "react";
import { AbsoluteFill, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import { mix, withAlpha } from "../core/color";
import type { Rect } from "../core/formats";
import type { Typography } from "../core/layout";
import type { MotionStyle, Palette } from "../core/schema";
import { EASE_OUT, beatPulse, enterProgress } from "./motion";

interface BgProps {
  palette: Palette;
  bg: string;
  style: MotionStyle;
  globalFrame: number;
  bpm: number;
  pulse: boolean;
  seed: number;
}

/** Soft color fields drifting slowly; pure CSS gradients (cheap to render, compress well). */
export const Orbs: React.FC<BgProps> = ({ palette, bg, globalFrame, bpm, pulse, seed }) => {
  const { width, height, fps } = useVideoConfig();
  const t = globalFrame / fps;
  const p = pulse ? beatPulse(globalFrame, fps, bpm, 6) : 0;
  const onPrimary = bg.toLowerCase() === palette.primary.toLowerCase();
  const c1 = onPrimary ? palette.accent : palette.primary;
  const c2 = onPrimary ? mix(palette.primary, "#ffffff", 0.35) : palette.accent;
  const big = Math.max(width, height);
  const orb = (cx: number, cy: number, r: number, color: string, alpha: number) =>
    `radial-gradient(circle at ${cx}px ${cy}px, ${withAlpha(color, alpha)} 0%, ${withAlpha(color, alpha * 0.45)} ${r * 0.45}px, ${withAlpha(color, 0)} ${r}px)`;
  const s = seed % 7;
  return (
    <AbsoluteFill
      style={{
        background: [
          orb(width * (0.85 + 0.06 * Math.sin(t * 0.5 + s)), height * (0.12 + 0.04 * Math.cos(t * 0.4)), big * (0.42 + 0.02 * p), c1, 0.34),
          orb(width * (0.1 + 0.05 * Math.cos(t * 0.35 + s)), height * (0.86 + 0.03 * Math.sin(t * 0.45)), big * 0.48, c2, 0.3),
          orb(width * 0.5, height * 0.5, big * 0.7, mix(bg, "#ffffff", 0.5), 0.12),
        ].join(", "),
      }}
    />
  );
};

/** Thin concentric rings, slowly rotating dashed arcs. */
export const Rings: React.FC<BgProps> = ({ palette, bg, globalFrame, style }) => {
  const { width, height, fps } = useVideoConfig();
  const frame = useCurrentFrame();
  const appear = enterProgress(frame, fps, style, 0);
  const stroke = mix(bg, palette.text, 0.16);
  const accent = palette.accent;
  const cx = width * 0.78;
  const cy = height * 0.3;
  const base = Math.min(width, height) * 0.22;
  const rot = (globalFrame / fps) * 6;
  return (
    <AbsoluteFill style={{ opacity: appear }}>
      <svg width={width} height={height}>
        {[1, 1.55, 2.2, 3.0].map((k, i) => (
          <circle
            key={k}
            cx={cx}
            cy={cy}
            r={base * k}
            fill="none"
            stroke={i === 1 ? accent : stroke}
            strokeWidth={i === 1 ? 3 : 2}
            strokeDasharray={i === 1 ? `${base * 1.2} ${base * 8}` : undefined}
            style={{ transformOrigin: `${cx}px ${cy}px`, rotate: `${rot * (i % 2 ? -1 : 1) + i * 40}deg` }}
          />
        ))}
        <circle cx={cx} cy={cy} r={base * 0.18} fill={accent} opacity={0.9} />
      </svg>
    </AbsoluteFill>
  );
};

/** Dot grid with a scanning glow line (tech). */
export const Grid: React.FC<BgProps> = ({ palette, bg, globalFrame, bpm, pulse }) => {
  const { width, height, fps } = useVideoConfig();
  const gap = Math.round(width / 18);
  const dot = mix(bg, palette.text, 0.22);
  const t = globalFrame / fps;
  const p = pulse ? beatPulse(globalFrame, fps, bpm, 8) : 0;
  return (
    <AbsoluteFill>
      <AbsoluteFill
        style={{
          backgroundImage: `radial-gradient(${dot} 1.6px, transparent 1.8px)`,
          backgroundSize: `${gap}px ${gap}px`,
          backgroundPosition: `${gap / 2}px ${gap / 2}px`,
          maskImage: "radial-gradient(ellipse at 70% 40%, black 0%, transparent 75%)",
          WebkitMaskImage: "radial-gradient(ellipse at 70% 40%, black 0%, transparent 75%)",
        }}
      />
      <AbsoluteFill
        style={{
          background: `radial-gradient(circle at ${85 + 5 * Math.sin(t * 0.4)}% ${15 + 4 * Math.cos(t * 0.3)}%, ${withAlpha(palette.primary, 0.24 + 0.08 * p)} 0%, transparent 45%), radial-gradient(circle at ${10 + 4 * Math.cos(t * 0.35)}% 95%, ${withAlpha(palette.accent, 0.16)} 0%, transparent 40%)`,
        }}
      />
    </AbsoluteFill>
  );
};

/** Bold flat shapes parked in the corners (playful hook and CTA). Kept clear of the centered text. */
export const Shapes: React.FC<BgProps> = ({ palette, bg, globalFrame, bpm, pulse, style }) => {
  const { width, height, fps } = useVideoConfig();
  const frame = useCurrentFrame();
  const t = globalFrame / fps;
  const p = pulse ? beatPulse(globalFrame, fps, bpm, 7) : 0;
  const onPrimary = bg.toLowerCase() === palette.primary.toLowerCase();
  const a = onPrimary ? mix(palette.primary, "#ffffff", 0.22) : palette.primary;
  const b = palette.accent;
  const W = width;
  const shape = (delay: number) => enterProgress(frame, fps, style, delay);
  const items: { key: string; el: React.CSSProperties }[] = [
    {
      key: "sun",
      el: {
        left: W * 0.98 - W * 0.27,
        top: -W * 0.27,
        width: W * 0.54,
        height: W * 0.54,
        borderRadius: "50%",
        background: a,
        scale: shape(0) * (1 + 0.03 * p),
        translate: `0px ${Math.sin(t * 1.1) * W * 0.01}px`,
      },
    },
    {
      key: "pill",
      el: {
        left: -W * 0.12,
        top: height - W * 0.3,
        width: W * 0.56,
        height: W * 0.17,
        borderRadius: W,
        background: b,
        rotate: `${-18 + Math.sin(t * 0.8) * 3}deg`,
        scale: shape(4),
      },
    },
    {
      key: "ring",
      el: {
        left: W * 0.08,
        top: height * 0.1,
        width: W * 0.13,
        height: W * 0.13,
        borderRadius: "50%",
        border: `${W * 0.022}px solid ${b}`,
        boxSizing: "border-box",
        scale: shape(8) * (1 + 0.08 * p),
      },
    },
    {
      key: "dot",
      el: {
        left: W * 0.8,
        top: height * 0.84,
        width: W * 0.07,
        height: W * 0.07,
        borderRadius: "50%",
        background: a,
        scale: shape(10),
        translate: `0px ${Math.cos(t * 1.4) * W * 0.012}px`,
      },
    },
  ];
  return (
    <AbsoluteFill>
      {items.map((i) => (
        <div key={i.key} style={{ position: "absolute", ...i.el }} />
      ))}
    </AbsoluteFill>
  );
};

/** Glowing orbit with satellites (tech hook and CTA). */
export const Orbit: React.FC<BgProps> = ({ palette, bg, globalFrame, bpm, pulse, style }) => {
  const { width, height, fps } = useVideoConfig();
  const frame = useCurrentFrame();
  const appear = enterProgress(frame, fps, style, 0);
  const t = globalFrame / fps;
  const p = pulse ? beatPulse(globalFrame, fps, bpm, 8) : 0;
  const onPrimary = bg.toLowerCase() === palette.primary.toLowerCase();
  const line = onPrimary ? withAlpha(palette.onPrimary === "#ffffff" ? "#ffffff" : palette.onPrimary, 0.28) : withAlpha(palette.primary, 0.55);
  const glow = onPrimary ? palette.accent : palette.primary;
  const cx = width * 0.5;
  const cy = height > width ? height * 0.84 : height * 0.92;
  const r = Math.max(width, height) * 0.36;
  const sats = [0, 1, 2].map((i) => {
    const a = t * (0.35 + i * 0.12) + i * 2.1;
    return { x: cx + Math.cos(a) * r * (1 + i * 0.22), y: cy + Math.sin(a) * r * (1 + i * 0.22) * 0.38, i };
  });
  return (
    <AbsoluteFill style={{ opacity: appear }}>
      <AbsoluteFill style={{ background: `radial-gradient(ellipse at 50% ${(cy / height) * 100}%, ${withAlpha(glow, 0.32 + 0.1 * p)} 0%, transparent 55%)` }} />
      <svg width={width} height={height}>
        {[1, 1.22, 1.44].map((k, i) => (
          <ellipse key={k} cx={cx} cy={cy} rx={r * k} ry={r * k * 0.38} fill="none" stroke={line} strokeWidth={i === 0 ? 3 : 1.5} strokeDasharray={i === 2 ? "6 14" : undefined} />
        ))}
        {sats.map((s) => (
          <circle key={s.i} cx={s.x} cy={s.y} r={width * (0.012 + 0.004 * s.i) * (1 + 0.25 * p)} fill={s.i === 1 ? palette.accent : onPrimary ? palette.onPrimary : palette.text} />
        ))}
      </svg>
    </AbsoluteFill>
  );
};

/** Giant outlined words drifting sideways behind the text (bold hook and CTA). */
export const Marquee: React.FC<BgProps & { word: string; typo: Typography }> = ({ palette, bg, globalFrame, word, typo }) => {
  const { width, height, fps } = useVideoConfig();
  const size = Math.round(Math.min(width, height) * 0.36);
  const stroke = mix(bg, palette.text, 0.16);
  const rows = Math.ceil(height / (size * 0.95)) + 1;
  const text = `${word.toUpperCase()} \u00b7 `.repeat(6);
  return (
    <AbsoluteFill style={{ overflow: "hidden" }}>
      {Array.from({ length: rows }).map((_, r) => (
        <div
          key={r}
          style={{
            position: "absolute",
            top: r * size * 0.95 - size * 0.3,
            left: 0,
            whiteSpace: "nowrap",
            fontFamily: typo.display,
            fontWeight: typo.displayWeight,
            fontSize: size,
            lineHeight: 1,
            color: "transparent",
            WebkitTextStroke: `3px ${stroke}`,
            translate: `${((globalFrame / fps) * (r % 2 ? 60 : -60) - (r % 2 ? width : 0)) % width}px 0px`,
          }}
        >
          {text}
        </div>
      ))}
      <AbsoluteFill style={{ background: `radial-gradient(ellipse at 50% 50%, ${withAlpha(bg, 0.85)} 20%, ${withAlpha(bg, 0)} 70%)` }} />
    </AbsoluteFill>
  );
};

export const BackgroundVisual: React.FC<BgProps & { visual: string; kind: string; brand: string; typo: Typography }> = ({
  visual,
  kind,
  brand,
  typo,
  ...props
}) => {
  if (visual === "none") return null;
  const hero = kind === "hook" || kind === "cta";
  if (props.style === "tech" || visual === "grid") {
    return (
      <>
        <Grid {...props} />
        {hero ? <Orbit {...props} /> : null}
      </>
    );
  }
  if (props.style === "minimal" || visual === "rings") {
    return (
      <>
        <Orbs {...props} />
        {hero || visual === "rings" ? <Rings {...props} /> : null}
      </>
    );
  }
  if (props.style === "bold" && hero) {
    return (
      <>
        <Orbs {...props} />
        <Marquee {...props} word={brand} typo={typo} />
      </>
    );
  }
  return (
    <>
      <Orbs {...props} />
      {props.style === "playful" && hero ? <Shapes {...props} /> : null}
    </>
  );
};

interface PhoneProps {
  /** Which screen variant to show (rotates the rows so two phone scenes differ). */
  variant: number;
  box: Rect;
  palette: Palette;
  style: MotionStyle;
  typo: Typography;
  brand: string;
  rows: string[];
  format: string;
}

/** A generic app screen in a phone frame, assembled from the palette. */
export const Phone: React.FC<PhoneProps> = ({ variant, box, palette, style, typo, brand, rows: allRows, format }) => {
  const rows = allRows.length ? [...allRows.slice(variant % allRows.length), ...allRows.slice(0, variant % allRows.length)] : [];
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const ratio = 2.05;
  const h = Math.min(box.height, box.width * ratio) * 0.98;
  const w = h / ratio;
  const x = box.x + (box.width - w) / 2;
  const y = box.y + (box.height - h) / 2;
  const appear = enterProgress(frame, fps, style, 4);
  const float = Math.sin((frame / fps) * 1.4) * h * 0.008;
  const u = w / 100; // design unit
  const ink = palette.text;
  const card = palette.surface;
  const screen = mix(palette.background, palette.surface, 0.5);
  const row = (i: number) => enterProgress(frame, fps, style, 14 + i * 5);
  const tap = interpolate(frame, [fps * 1.5, fps * 2.1], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: EASE_OUT });
  const tilt = format === "16:9" ? 8 : 0;
  return (
    <div
      style={{
        position: "absolute",
        left: x,
        top: y,
        width: w,
        height: h,
        borderRadius: u * 14,
        background: mix(ink, "#000000", 0.35),
        padding: u * 2.6,
        boxShadow: `0 ${u * 10}px ${u * 24}px ${withAlpha("#000000", 0.28)}, 0 ${u * 2}px ${u * 4}px ${withAlpha("#000000", 0.18)}`,
        opacity: appear,
        translate: `0px ${(1 - appear) * h * 0.18 + float}px`,
        rotate: `${(1 - appear) * (style === "playful" ? 8 : 2) + tilt * 0.25}deg`,
        scale: 0.94 + 0.06 * appear,
      }}
    >
      <div style={{ width: "100%", height: "100%", borderRadius: u * 11.5, background: screen, overflow: "hidden", padding: `${u * 9}px ${u * 6}px`, boxSizing: "border-box", display: "flex", flexDirection: "column", gap: u * 4 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ fontFamily: typo.display, fontWeight: typo.displayWeight, fontSize: u * 7, color: ink, letterSpacing: "-0.02em" }}>{brand}</div>
          <div style={{ width: u * 9, height: u * 9, borderRadius: "50%", background: palette.accent }} />
        </div>
        <div
          style={{
            borderRadius: u * 6,
            height: u * 52,
            flexShrink: 0,
            background: `linear-gradient(140deg, ${mix(palette.primary, "#ffffff", 0.12)}, ${mix(palette.primary, "#000000", 0.12)})`,
            padding: u * 6,
            boxSizing: "border-box",
            display: "flex",
            flexDirection: "column",
            justifyContent: "flex-end",
            scale: 0.9 + 0.1 * row(0),
            opacity: row(0),
          }}
        >
          <div style={{ width: u * 30, height: u * 3, borderRadius: u, background: withAlpha(palette.onPrimary, 0.55), marginBottom: u * 3 }} />
          <div style={{ fontFamily: typo.display, fontWeight: typo.displayWeight, fontSize: u * 7.6, letterSpacing: "-0.02em", color: palette.onPrimary, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{rows[0] ?? brand}</div>
        </div>
        {rows.slice(1, 4).map((r, i) => (
          <div
            key={r}
            style={{
              display: "flex",
              alignItems: "center",
              gap: u * 4,
              background: card,
              borderRadius: u * 5,
              padding: `${u * 4.5}px ${u * 4.5}px`,
              flexShrink: 0,
              opacity: row(i + 1),
              translate: `${(1 - row(i + 1)) * u * 18}px 0px`,
            }}
          >
            <div style={{ width: u * 10, height: u * 10, borderRadius: u * 3, background: i % 2 ? palette.accent : mix(palette.primary, card, 0.35), flexShrink: 0 }} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontFamily: typo.body, fontWeight: 600, fontSize: u * 5.4, color: ink, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{r}</div>
              <div style={{ marginTop: u * 1.6, width: `${55 - i * 12}%`, height: u * 2.4, borderRadius: u, background: mix(card, ink, 0.14) }} />
            </div>
          </div>
        ))}
        <div
          style={{
            position: "relative",
            flexShrink: 0,
            marginTop: u * 2,
            height: u * 14,
            borderRadius: u * 7,
            background: palette.primary,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            fontFamily: typo.body,
            fontWeight: 700,
            fontSize: u * 5.6,
            color: palette.onPrimary,
            overflow: "hidden",
            scale: 1 - 0.04 * Math.sin(Math.PI * tap),
          }}
        >
          Continue
          <div
            style={{
              position: "absolute",
              left: "50%",
              top: "50%",
              width: u * 60 * tap,
              height: u * 60 * tap,
              marginLeft: -u * 30 * tap,
              marginTop: -u * 30 * tap,
              borderRadius: "50%",
              background: withAlpha(palette.onPrimary, 0.25 * (1 - tap)),
            }}
          />
        </div>
        <div style={{ display: "flex", justifyContent: "space-around", marginTop: u * 4, opacity: 0.6 }}>
          {[0, 1, 2, 3].map((i) => (
            <div key={i} style={{ width: u * 7, height: u * 7, borderRadius: u * 2, background: i === 0 ? palette.primary : mix(card, ink, 0.2) }} />
          ))}
        </div>
      </div>
    </div>
  );
};

interface BarsProps {
  box: Rect;
  palette: Palette;
  style: MotionStyle;
  bg: string;
}

/** Rising bar chart; the last bar is the highlighted "result". */
export const Bars: React.FC<BarsProps> = ({ box, palette, style, bg }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const values = [0.28, 0.38, 0.34, 0.52, 0.61, 0.74, 1];
  const n = values.length;
  const gap = box.width * 0.035;
  const bw = (box.width - gap * (n - 1)) / n;
  const maxH = box.height * 0.92;
  const base = mix(palette.primary, bg, 0.72);
  return (
    <div style={{ position: "absolute", left: box.x, top: box.y, width: box.width, height: box.height }}>
      <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 3, background: mix(bg, palette.text, 0.2) }} />
      {values.map((v, i) => {
        const p = enterProgress(frame, fps, style, 6 + i * 3);
        const last = i === n - 1;
        return (
          <div
            key={i}
            style={{
              position: "absolute",
              left: i * (bw + gap),
              bottom: 0,
              width: bw,
              height: maxH * v * p,
              borderRadius: `${bw * 0.22}px ${bw * 0.22}px 4px 4px`,
              background: last ? `linear-gradient(180deg, ${palette.accent}, ${palette.primary})` : base,
              boxShadow: last ? `0 0 ${bw * 0.6}px ${withAlpha(palette.accent, 0.35)}` : undefined,
            }}
          />
        );
      })}
    </div>
  );
};
