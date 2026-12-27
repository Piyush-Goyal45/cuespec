import type { Graph } from '@cuespec/schema';
interface Where {
  canvas: string;
  section: string;
  graph: Graph;
}
type Tested = (node: { status?: string; specRef?: string }) => boolean;
export function flowsWithoutTests(graphs: Where[], isTested: Tested): { canvas: string; section: string; flow: string; steps: string[]; all: boolean }[];
export function linesNotPassedOn(graphs: Where[], isTested: Tested, text: string): { canvas: string; line: string; from: string }[];
