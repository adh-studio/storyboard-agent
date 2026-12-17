/** Contract between the in-browser layout probe and the QA step. */
export const LAYOUT_LOG_PREFIX = "[storyboard-layout]";

export interface LayoutMeasurement {
  sceneId: string;
  frame: number;
  /** Size of the text box the layout reserved. */
  box: { width: number; height: number };
  /** Union of all measured text elements, relative to the box. */
  content: { x: number; y: number; width: number; height: number };
  /** max(content / box) on either axis; above 1 means it does not fit. */
  ratio: number;
  overflow: boolean;
  fontsReady: boolean;
}
