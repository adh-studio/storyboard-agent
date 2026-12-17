import { TransitionSeries, linearTiming, type TransitionPresentation } from "@remotion/transitions";
import { fade } from "@remotion/transitions/fade";
import { slide } from "@remotion/transitions/slide";
import { wipe } from "@remotion/transitions/wipe";
import React, { useState } from "react";
import { AbsoluteFill, Easing } from "remotion";
import type { Storyboard, TransitionType } from "../core/schema";
import { buildTimeline } from "../core/timeline";
import { ensureFonts } from "./fonts";
import { SceneView } from "./SceneView";

export interface StoryboardVideoProps {
  storyboard: Storyboard;
  [key: string]: unknown;
}

// The presentations take different props; the series only needs the common shape.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function presentation(type: TransitionType, index: number): TransitionPresentation<any> {
  switch (type) {
    case "slide":
      return slide({ direction: index % 2 ? "from-bottom" : "from-right" });
    case "wipe":
      return wipe({ direction: index % 2 ? "from-top-left" : "from-left" });
    default:
      return fade();
  }
}

/** Renders a storyboard: one sequence per scene, joined by the planned transitions. */
export const StoryboardVideo: React.FC<StoryboardVideoProps> = ({ storyboard: sb }) => {
  useState(() => ensureFonts(sb.style));
  const timeline = buildTimeline(sb);
  const items: React.ReactNode[] = [];
  sb.scenes.forEach((scene, i) => {
    const entry = timeline.entries[i]!;
    items.push(
      <TransitionSeries.Sequence key={scene.id} durationInFrames={entry.sequenceFrames} name={scene.id}>
        <SceneView sb={sb} scene={scene} entry={entry} startFrame={entry.cutIn - entry.transitionInFrames / 2} />
      </TransitionSeries.Sequence>,
    );
    if (entry.transitionOutFrames > 0) {
      items.push(
        <TransitionSeries.Transition
          key={`${scene.id}-t`}
          presentation={presentation(scene.transitionOut.type, i)}
          timing={linearTiming({ durationInFrames: entry.transitionOutFrames, easing: Easing.bezier(0.65, 0, 0.35, 1) })}
        />,
      );
    }
  });
  return (
    <AbsoluteFill style={{ background: sb.palette.background }}>
      <TransitionSeries>{items}</TransitionSeries>
    </AbsoluteFill>
  );
};
