/**
 * Deck builder: client research and generation jobs. Shared by the web wizard and the API.
 */
import type { DeckClient, Relationship, ServiceLine } from './deck';

export type ResearchDepth = 'quick' | 'focused' | 'deep';

export interface ResearchSource {
  title: string;
  url: string;
}

export interface ClientResearch {
  depth: ResearchDepth;
  /** What the company is and does, 2–4 sentences. */
  summary: string;
  businessLines: string[];
  audiences: string[];
  competitors: { name: string; website?: string; note: string }[];
  /** What works and what doesn't on the client's current website. */
  websiteStrengths: string[];
  websiteIssues: string[];
  opportunities: string[];
  keyFacts: string[];
  sources: ResearchSource[];
  createdAt: string;
}

export interface SiteInspection {
  title: string;
  description: string;
  brandColor?: string;
  logoUrl?: string;
}

export interface BuilderInput {
  client: DeckClient;
  relationship: Relationship;
  services: ServiceLine[];
  brandColor?: string;
  /** The client's own words: email, RFP or requirements. */
  brief: string;
  /** PM notes: deadline, budget range, anything else. */
  notes: string;
}

export type JobStepStatus = 'waiting' | 'running' | 'done' | 'failed' | 'skipped';

export interface JobStep {
  key: string;
  label: string;
  status: JobStepStatus;
  detail?: string;
}

export interface BuildJob {
  id: string;
  kind: 'research' | 'generate';
  status: 'running' | 'done' | 'failed';
  steps: JobStep[];
  error?: string;
  research?: ClientResearch;
  deckId?: string;
  startedAt: string;
}

/** AI-suggested budget rows for the Timeline & budget slide; the PM reviews and edits them. */
export interface BudgetSuggestion {
  rows: { item: string; days: number; cost: number }[];
  /** One or two sentences on the assumptions behind the numbers. */
  note: string;
}
