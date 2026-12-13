export type BacklogRow = { rank: number; title: string; size: string; area: string; issue: number; why: string };
export type TrackingItem = { done: boolean; issue: number | null; refs: number[]; name: string; stage: string; stageNo: number };
export type IssueInfo = { number: number; title: string; state: string; closedAt?: string | null; url?: string };
export type PageData = {
  rows: BacklogRow[];
  tracking: { number?: number; title?: string; state?: string; items: TrackingItem[] };
  issues: IssueInfo[];
  builtAt: string;
  commit: string;
  branch?: string;
};
export function parseBacklog(markdown: string): BacklogRow[];
export function parseTracking(body: string): TrackingItem[];
export function escapeHtml(s: unknown): string;
export function buildPage(data: PageData): string;
export function main(): void;
