import React, { useEffect, useRef } from "react";
import {
  AbsoluteFill,
  continueRender,
  delayRender,
  getRemotionEnvironment,
  interpolate,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { mix, withAlpha } from "../core/color";
import { sceneColors } from "../core/guardrails";
import { formatStat, sceneLayout, TYPOGRAPHY } from "../core/layout";
import { LAYOUT_LOG_PREFIX, type LayoutMeasurement } from "../core/probe";
import { hashString } from "../core/random";
import type { Scene, Storyboard } from "../core/schema";
import type { TimelineEntry } from "../core/timeline";
import { settleFrame } from "../core/timeline";
import { MOTION, beatPulse, enterProgress, EASE_OUT } from "./motion";
import { BackgroundVisual, Bars, Phone } from "./visuals";

interface Props {
  sb: Storyboard;
  scene: Scene;
  entry: TimelineEntry;
  /** Frame of the whole video at which this sequence starts. */
  startFrame: number;
}

/**
 * During a render, measures the laid-out text block once (at the frame where
 * entrance animations have settled) and logs it. The QA step reads these
 * logs through Remotion's onBrowserLog. Offsets are layout boxes, so CSS
 * transforms from the animations do not affect the measurement.
 */
function useLayoutProbe(ref: React.RefObject<HTMLDivElement | null>, sceneId: string, measureAt: number) {
  const frame = useCurrentFrame();
  const env = getRemotionEnvironment();
  useEffect(() => {
    if (!env.isRendering || frame !== measureAt || !ref.current) return;
    const handle = delayRender(`measure ${sceneId}`);
    const root = ref.current;
    document.fonts.ready.then(() => {
      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      root.querySelectorAll<HTMLElement>("[data-measure]").forEach((el) => {
        let x = 0;
        let y = 0;
        let node: HTMLElement | null = el;
        while (node && node !== root) {
          x += node.offsetLeft;
          y += node.offsetTop;
          node = node.offsetParent as HTMLElement | null;
        }
        minX = Math.min(minX, x);
        minY = Math.min(minY, y);
        maxX = Math.max(maxX, x + el.offsetWidth);
        maxY = Math.max(maxY, y + el.offsetHeight);
      });
      const box = { width: root.clientWidth, height: root.clientHeight };
      const content = { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
      const ratio = Math.max(content.width / box.width, content.height / box.height);
      const tol = 2;
      const overflow = minX < -tol || minY < -tol || maxX > box.width + tol || maxY > box.height + tol;
      const m: LayoutMeasurement = { sceneId, frame, box, content, ratio, overflow, fontsReady: document.fonts.status === "loaded" };
      console.log(LAYOUT_LOG_PREFIX + JSON.stringify(m));
      continueRender(handle);
    });
  }, [env.isRendering, frame, measureAt, ref, sceneId]);
}

export const SceneView: React.FC<Props> = ({ sb, scene, entry, startFrame }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const style = sb.style;
  const typo = TYPOGRAPHY[style];
  const motion = MOTION[style];
  const L = sceneLayout(sb.format, style, scene);
  const colors = sceneColors(sb.palette, scene);
  const textRef = useRef<HTMLDivElement>(null);
  useLayoutProbe(textRef, scene.id, settleFrame(entry, fps));

  const globalFrame = startFrame + frame;
  const t0 = Math.round(entry.transitionInFrames * 0.5);
  const unit = L.frame.width / 1080;
  const pulse = sb.audio.enabled ? beatPulse(globalFrame, fps, sb.audio.bpm) : 0;
  const headline = typo.uppercase ? scene.headline.toUpperCase() : scene.headline;
  const words = headline.split(/\s+/).filter(Boolean);
  const center = L.align === "center";
  const sceneNo = `${String(entry.index + 1).padStart(2, "0")} / ${String(sb.scenes.length).padStart(2, "0")}`;
  const p = (delay: number) => enterProgress(frame, fps, style, t0 + delay);
  const wordsDone = words.length * motion.stagger;

  // Slow push-in over the whole scene for a bit of life.
  const drift = interpolate(frame, [0, entry.sequenceFrames], [1, 1.035], { easing: EASE_OUT });

  const eyebrowSize = Math.round(L.sublineSize * 0.62);
  const eyebrow = (
    <div
      data-measure
      style={{
        fontFamily: typo.body,
        fontWeight: 600,
        fontSize: eyebrowSize,
        letterSpacing: "0.16em",
        textTransform: "uppercase",
        color: colors.subtle,
        marginBottom: L.gap * 0.9,
        opacity: p(0),
        display: "flex",
        alignItems: "center",
        gap: eyebrowSize * 0.7,
        justifyContent: center ? "center" : "flex-start",
      }}
    >
      <span
        style={{
          display: "inline-block",
          width: eyebrowSize * 0.75,
          height: eyebrowSize * 0.75,
          borderRadius: style === "tech" ? 2 : "50%",
          background: scene.background === "primary" ? colors.text : sb.palette.accent,
          scale: 1 + 0.35 * pulse,
        }}
      />
      {scene.kind === "hook" || scene.kind === "cta" ? sb.brand.name : `${sb.brand.name}  ${sceneNo}`}
    </div>
  );

  const statProgress = interpolate(frame - t0, [4, fps * 0.95], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: EASE_OUT,
  });
  const statText = scene.stat
    ? `${scene.stat.prefix ?? ""}${formatStat(statProgress >= 1 ? scene.stat.value : Math.round(scene.stat.value * statProgress))}${scene.stat.suffix ?? ""}`
    : "";

  return (
    <AbsoluteFill style={{ background: colors.bg, overflow: "hidden" }}>
      {scene.background === "primary" ? (
        <AbsoluteFill
          style={{
            background: `linear-gradient(150deg, ${withAlpha("#ffffff", 0.16)} 0%, ${withAlpha("#ffffff", 0)} 45%, ${withAlpha("#000000", 0.14)} 100%)`,
          }}
        />
      ) : null}
      <AbsoluteFill style={{ scale: drift }}>
        <BackgroundVisual
          visual={scene.visual}
          palette={sb.palette}
          bg={colors.bg}
          style={style}
          globalFrame={globalFrame}
          bpm={sb.audio.bpm}
          pulse={sb.audio.enabled}
          seed={hashString(scene.id)}
          kind={scene.kind}
          brand={sb.brand.name}
          typo={typo}
        />
      </AbsoluteFill>

      {scene.visual === "phone" && L.visualBox ? (
        <Phone variant={sb.scenes.filter((s, i) => s.visual === "phone" && i < entry.index).length} box={L.visualBox} palette={sb.palette} style={style} typo={typo} brand={sb.brand.name} rows={sb.mockupRows} format={sb.format} />
      ) : null}
      {scene.visual === "bars" && L.visualBox ? <Bars box={L.visualBox} palette={sb.palette} style={style} bg={colors.bg} /> : null}

      <div
        ref={textRef}
        style={{
          position: "absolute",
          left: L.textBox.x,
          top: L.textBox.y,
          width: L.textBox.width,
          height: L.textBox.height,
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          alignItems: center ? "center" : "flex-start",
          textAlign: center ? "center" : "left",
          color: colors.text,
        }}
      >
        {scene.kind === "cta" ? (
          <div
            data-measure
            style={{
              width: L.headlineSize * 1.25,
              height: L.headlineSize * 1.25,
              borderRadius: style === "tech" ? L.headlineSize * 0.22 : L.headlineSize * 0.34,
              background: colors.text,
              color: colors.bg,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontFamily: typo.display,
              fontWeight: typo.displayWeight,
              fontSize: L.headlineSize * 0.7,
              marginBottom: L.gap * 1.2,
              scale: 0.6 + 0.4 * p(0) + 0.05 * pulse,
              opacity: p(0),
              rotate: `${(1 - p(0)) * -12}deg`,
            }}
          >
            {sb.brand.name.charAt(0).toUpperCase()}
          </div>
        ) : (
          eyebrow
        )}

        {scene.kind === "stat" ? (
          <div
            data-measure
            style={{
              fontFamily: typo.display,
              fontWeight: typo.displayWeight,
              fontSize: L.statSize,
              lineHeight: 0.95,
              letterSpacing: "-0.04em",
              fontVariantNumeric: "tabular-nums",
              color: colors.text,
              opacity: p(2),
              translate: `0px ${(1 - p(2)) * motion.rise * unit}px`,
              marginBottom: L.gap * 0.5,
            }}
          >
            {statText}
          </div>
        ) : null}

        <div
          style={{
            fontFamily: typo.display,
            fontWeight: typo.displayWeight,
            fontSize: L.headlineSize,
            lineHeight: typo.lineHeight,
            letterSpacing: `${typo.letterSpacingEm}em`,
            maxWidth: "100%",
            textWrap: "balance",
          }}
        >
          {words.map((w, i) => {
            const wp = p(3 + i * motion.stagger);
            const last = i === words.length - 1 && scene.kind === "hook";
            return (
              <React.Fragment key={`${w}-${i}`}>
                <span
                  data-measure
                  style={{
                    display: "inline-block",
                    overflow: motion.mask ? "hidden" : "visible",
                    verticalAlign: "top",
                    paddingBottom: "0.08em",
                    marginBottom: "-0.08em",
                  }}
                >
                  <span
                    style={{
                      display: "inline-block",
                      opacity: motion.mask ? 1 : wp,
                      translate: `0px ${(1 - wp) * (motion.mask ? L.headlineSize * 1.1 : motion.rise * unit)}px`,
                      rotate: `${(1 - wp) * motion.rotate * (i % 2 ? -1 : 1)}deg`,
                      backgroundImage: last
                        ? `linear-gradient(${withAlpha(sb.palette.accent, 0.55)}, ${withAlpha(sb.palette.accent, 0.55)})`
                        : undefined,
                      backgroundRepeat: "no-repeat",
                      backgroundPosition: "0 88%",
                      backgroundSize: last
                        ? `${interpolate(frame - t0, [wordsDone + 6, wordsDone + 22], [0, 100], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: EASE_OUT })}% 0.22em`
                        : undefined,
                    }}
                  >
                    {w}
                  </span>
                </span>
                {i < words.length - 1 ? " " : null}
              </React.Fragment>
            );
          })}
        </div>

        {scene.subline ? (
          <div
            data-measure
            style={{
              fontFamily: typo.body,
              fontWeight: typo.bodyWeight,
              fontSize: L.sublineSize,
              lineHeight: 1.35,
              color: colors.subtle,
              marginTop: L.gap,
              maxWidth: "100%",
              textWrap: "pretty",
              opacity: p(6 + wordsDone),
              translate: `0px ${(1 - p(6 + wordsDone)) * 30 * unit}px`,
            }}
          >
            {scene.subline}
          </div>
        ) : null}

        {scene.items?.length ? (
          <div style={{ display: "flex", flexDirection: "column", gap: L.gap * 0.6, marginTop: L.gap, alignItems: center ? "center" : "flex-start" }}>
            {scene.items.map((item, i) => {
              const ip = p(8 + wordsDone + i * 6);
              return (
                <div
                  key={item}
                  data-measure
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: L.itemSize * 0.5,
                    padding: `${L.itemSize * 0.35}px ${L.itemSize * 0.7}px ${L.itemSize * 0.35}px ${L.itemSize * 0.4}px`,
                    borderRadius: L.itemSize,
                    background: mix(colors.bg, colors.text, 0.07),
                    fontFamily: typo.body,
                    fontWeight: 600,
                    fontSize: L.itemSize,
                    color: colors.text,
                    opacity: ip,
                    translate: `${(1 - ip) * -40 * unit}px 0px`,
                  }}
                >
                  <span
                    style={{
                      width: L.itemSize * 1.1,
                      height: L.itemSize * 1.1,
                      borderRadius: "50%",
                      background: sb.palette.primary,
                      color: sb.palette.onPrimary,
                      display: "inline-flex",
                      alignItems: "center",
                      justifyContent: "center",
                      fontSize: L.itemSize * 0.6,
                      flexShrink: 0,
                      scale: 0.5 + 0.5 * ip,
                    }}
                  >
                    {"\u2713"}
                  </span>
                  {item}
                </div>
              );
            })}
          </div>
        ) : null}
      </div>
    </AbsoluteFill>
  );
};
