export type PuzzleKind = 'routing' | 'logic' | 'memory' | 'power' | 'neural' | 'signal' | 'code';
export type Level = 0 | 1 | 2;
export interface PuzzleRequest { kind: PuzzleKind; level: Level; seed: number; title: string; brief: string; items?: string[] }
