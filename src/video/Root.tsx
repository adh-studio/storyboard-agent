import React from "react";
import { Composition, type CalculateMetadataFunction } from "remotion";
import { parseBrief } from "../core/brief";
import { FORMAT_SPECS } from "../core/formats";
import { buildTimeline } from "../core/timeline";
import { planDeterministic } from "../providers/deterministic";
import { StoryboardVideo, type StoryboardVideoProps } from "./StoryboardVideo";

export const COMPOSITION_ID = "Storyboard";

const defaultStoryboard = planDeterministic(parseBrief("20s product teaser for a coffee app, playful, 9:16"));

/** Size and length come from the storyboard itself. */
export const calculateMetadata: CalculateMetadataFunction<StoryboardVideoProps> = ({ props }) => {
  const sb = props.storyboard;
  const spec = FORMAT_SPECS[sb.format];
  return {
    width: spec.width,
    height: spec.height,
    fps: sb.fps,
    durationInFrames: buildTimeline(sb).totalFrames,
  };
};

export const Root: React.FC = () => (
  <Composition
    id={COMPOSITION_ID}
    component={StoryboardVideo}
    width={1080}
    height={1920}
    fps={30}
    durationInFrames={600}
    defaultProps={{ storyboard: defaultStoryboard }}
    calculateMetadata={calculateMetadata}
  />
);
