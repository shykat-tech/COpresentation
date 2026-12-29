import type {
  AgentConnection,
  AgentRequest,
  MockupDevice,
  BriefFile,
  BudgetSuggestion,
  ActivityItem,
  BuilderInput,
  BuildJob,
  ClientResearch,
  ResearchDepth,
  RegeneratePrefs,
  UploadedSite,
  SiteInspection,
  Deck,
  DeckSummary,
  DeckElement,
  DeckVersion,
  NewReferenceInput,
  ReferenceItem,
  ReferencePatch,
  Role,
  UserProfile,
  SectionBox,
  WorkInput,
  WorkItem,
  LogoInput,
  LogoItem,
  FieldOptions,
  TemplateDesign,
  WidgetLook,
  MockupInput,
  MockupItem,
  BrandKit,
  BrandKitInput,
  CommentInput,
  DeckComment,
  LinkStats,
  ClientRead,
  DeckStage,
  DeckViews,
  ShareLink,
  TemplateSummary,
  DeckOutlineSlide,
  DeckPlan,
  ScenePreset,
  Slide,
} from '@pm-deck/shared';
import { accessToken, SESSION_ENDED } from './session';

export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api';

/** The server couldn't be reached at all (no connection, or it is restarting), as opposed to an answer that says no. */
export class Unreachable extends Error {
  constructor() {
    super('Couldn’t reach the server. Check your connection and try again in a moment.');
  }
}

/** What to tell the person: the API's own message, or plain words for the ones only a developer would understand. */
function errorText(status: number, said: unknown): string {
  const message = Array.isArray(said) ? said.join(', ') : typeof said === 'string' ? said : '';
  if (status === 413) return 'That file is too large. Use a smaller one.';
  // A route the API doesn't have: this tab is older (or newer) than the server.
  if (/^Cannot (GET|POST|PUT|PATCH|DELETE) /.test(message)) return 'COpresentation was updated. Reload the page and try again.';
  if (message && !/^(internal server error|not found|bad request|forbidden|unauthorized)$/i.test(message)) return message;
  if (status === 404) return 'That doesn’t exist any more. It may have been deleted.';
  if (status === 401 || status === 403) return 'You don’t have access to this. Ask an admin.';
  return 'Something went wrong on our side. Try again; if it keeps happening, tell an admin.';
}

/** Waits before asking again; a deploy restarts the API in a few seconds. */
const RETRY_MS = [500, 1500, 3000];

/** Reading is safe to repeat, so a short interruption goes unnoticed. Anything else is sent once: it may have arrived. */
async function send(path: string, init: RequestInit): Promise<Response> {
  const waits = !init.method || init.method === 'GET' ? RETRY_MS : [];
  for (let i = 0; ; i++) {
    const res = await fetch(`${API_URL}${path}`, init).catch(() => null);
    // The proxy's own error page: the API behind it is down. The API's own 503s are JSON and explain themselves.
    const down = !res || ([502, 503, 504].includes(res.status) && !res.headers.get('content-type')?.includes('json'));
    if (!down) return res;
    if (i >= waits.length) throw new Unreachable();
    await new Promise((r) => setTimeout(r, waits[i]));
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const token = await accessToken();
  const res = await send(path, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      // The signed-in person; the API checks it (and their role) on every request.
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(init?.headers ?? {}),
    },
    cache: 'no-store',
  });
  if (res.status === 401 && token) window.dispatchEvent(new Event(SESSION_ENDED));
  if (!res.ok) {
    const body = await res.json().catch(() => null); // not JSON: a proxy's own page
    throw Object.assign(new Error(errorText(res.status, body?.message)), { status: res.status });
  }
  return res.json() as Promise<T>;
}

const qs = (params: Record<string, string | number | undefined>) => {
  const s = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== '') s.set(k, String(v));
  const str = s.toString();
  return str ? `?${str}` : '';
};

export type { DeckSummary };

export interface StockPhoto {
  id: string;
  thumb: string;
  src: string;
  width: number;
  height: number;
  alt: string;
  author: string;
  authorUrl: string;
  download: string;
  color?: string;
}

export interface AiSettings {
  provider: string;
  providerName: string;
  model: string;
  connected: boolean;
  locked: boolean;
  lockedReason: string;
}

export interface ReferenceFilters {
  q?: string;
  siteType?: string;
  section?: string;
  service?: string;
  industry?: string;
  minRating?: number;
}

export interface ReferenceFacets {
  siteTypes: string[];
  sections: string[];
  industries: string[];
}

export const api = {
  me: () => request<UserProfile>('/me'),
  users: () => request<UserProfile[]>('/users'),
  setRole: (id: string, role: Role) =>
    request<UserProfile>(`/users/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify({ role }) }),

  listDecks: () => request<DeckSummary[]>('/decks'),
  getDeck: (id: string) => request<Deck>(`/decks/${id}`),
  saveDeck: (deck: Deck) => request<Deck>(`/decks/${deck.id}`, { method: 'PUT', body: JSON.stringify(deck) }),
  setStage: (id: string, stage: DeckStage) => request<{ stage: DeckStage }>(`/decks/${id}/stage`, { method: 'PUT', body: JSON.stringify({ stage }) }),
  duplicateDeck: (id: string) => request<Deck>(`/decks/${id}/duplicate`, { method: 'POST' }),
  resetDeck: (id: string) => request<Deck>(`/decks/${id}/reset`, { method: 'POST' }),
  /** Templates: listed and made here; opened, saved and deleted as decks (/decks/:id). */
  /** Delete for good: called by deleteLater() (lib/deleteLater.ts) once its 10-second undo has passed. */
  remove: (path: string) => request<{ ok: true }>(path, { method: 'DELETE' }),
  listTemplates: () => request<TemplateSummary[]>('/templates'),
  /** Starter templates taken off the list (admins). */
  removedTemplates: () => request<TemplateSummary[]>('/templates/removed'),
  restoreTemplate: (id: string) => request<{ ok: true }>(`/templates/${encodeURIComponent(id)}/restore`, { method: 'POST' }),
  getTemplate: (id: string) => request<Deck>(`/templates/${encodeURIComponent(id)}`),
  createTemplate: (body: { from?: string; title?: string; description?: string }) =>
    request<Deck>('/templates', { method: 'POST', body: JSON.stringify(body) }),
  /** A new template whose look Claude designs from the description (on a copy of `from`). */
  aiTemplate: (body: { prompt: string; from?: string; title?: string }) =>
    request<Deck>('/templates/ai', { method: 'POST', body: JSON.stringify(body) }),
  /** A look from a description, to apply in the browser (Restyle with AI). */
  templateDesign: (body: { prompt: string; current?: string }) =>
    request<TemplateDesign>('/ai/template-design', { method: 'POST', body: JSON.stringify(body) }),
  setTemplateOfficial: (id: string, official: boolean) =>
    request<Deck>(`/templates/${encodeURIComponent(id)}/official`, { method: 'POST', body: JSON.stringify({ official }) }),
  listVersions: (id: string) => request<DeckVersion[]>(`/decks/${id}/versions`),
  getVersion: (id: string, versionId: string) =>
    request<{ version: DeckVersion; deck: Deck }>(`/decks/${id}/versions/${versionId}`),
  saveVersion: (id: string, name: string) =>
    request<DeckVersion>(`/decks/${id}/versions`, { method: 'POST', body: JSON.stringify({ name }) }),
  restoreVersion: (id: string, versionId: string) =>
    request<Deck>(`/decks/${id}/versions/${versionId}/restore`, { method: 'POST' }),
  editElement: (body: { element: DeckElement; instruction: string; context?: Record<string, string | undefined> }) =>
    request<{ element: DeckElement }>('/ai/edit-element', { method: 'POST', body: JSON.stringify(body) }),
  editSlide: (body: {
    elements: Record<string, DeckElement>;
    instruction: string;
    context?: Record<string, string | undefined>;
    layout?: Record<string, { x: number; y: number; w: number; h: number }>;
    look?: WidgetLook;
    /** The slide's settings now (page, style, accent, scene, transition). */
    slide?: Record<string, unknown>;
  }) =>
    request<{
      elements: Record<string, DeckElement>;
      /** Interactive elements to build for the slide (`aiWidget` each; free elements, box in %). */
      build?: { prompt: string; box: { x: number; y: number; w: number; h: number } }[];
      /** Interactive elements on the slide to change, by path. */
      rebuild?: { path: string; prompt: string }[];
      /** Elements the new ones replace: switched off once they are in. */
      hidden?: string[];
      /** Free elements moved or resized (new place in % of the slide). */
      move?: Record<string, { x: number; y: number; w?: number; h?: number }>;
      /** Slide settings that change. */
      slide?: Partial<Slide> & { scenePreset?: ScenePreset };
      note?: string;
    }>('/ai/edit-slide', { method: 'POST', body: JSON.stringify(body) }),
  /** One instruction for the whole deck, or the slides in `scope`: a plan for the editor to carry out. */
  editDeck: (body: { slides: DeckOutlineSlide[]; scope?: string[]; instruction: string; context?: Record<string, string | undefined> }) =>
    request<DeckPlan>('/ai/edit-deck', { method: 'POST', body: JSON.stringify(body) }),
  /** Mockup library: Claude finds every screen in a photo whose screens aren't see-through (largest first). */
  findScreen: (body: { image: string; width: number; height: number }) =>
    request<{ found: boolean; screens: { device: MockupDevice; quad: [number, number][] }[]; note?: string }>('/ai/find-screen', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  aiScene: (body: { prompt: string; html?: string; colors?: { colorA?: string; colorB?: string; background?: string } }) =>
    request<{ html: string; name: string }>('/ai/scene', { method: 'POST', body: JSON.stringify(body) }),
  aiWidget: (body: { prompt: string; html?: string; look?: WidgetLook; size?: { w: number; h: number } }) =>
    request<{ html: string; name: string }>('/ai/widget', { method: 'POST', body: JSON.stringify(body) }),
  aiLineArt: (body: { prompt: string; svg?: string }) =>
    request<{ svg: string; name: string }>('/ai/lineart', { method: 'POST', body: JSON.stringify(body) }),
  aiSettings: () => request<AiSettings>('/settings/ai'),
  storageSettings: () => request<{ supabase: boolean; store: 'supabase' | 'files' }>('/settings/storage'),

  uploadImage: (dataUrl: string) =>
    request<{ url: string }>('/assets', { method: 'POST', body: JSON.stringify({ dataUrl }) }),

  /** An HTML design (a .zip, or one .html file) for a page element: stored and served sandboxed by the API. */
  uploadSite: (file: File) =>
    request<UploadedSite & { files: number; bytes: number }>('/sites', {
      method: 'POST',
      body: file,
      headers: { 'Content-Type': 'application/octet-stream', 'X-File-Name': encodeURIComponent(file.name) },
    }),
  /** A still picture of a page, Figma prototype or uploaded design at a device's size (the slide's preview). */
  pageStill: (body: { url?: string; site?: UploadedSite; width: number; height: number; settle?: number }) =>
    request<{ url: string }>('/sites/still', { method: 'POST', body: JSON.stringify(body) }),

  /** A deck made elsewhere (.html, .pdf, or a .zip): a job that makes it a deck of ours (`job.deckId`), or with `save`
   *  off only reads it (`job.deck`), to replace the open deck with. */
  importDeck: (file: File, save = true) =>
    request<BuildJob>(save ? '/imports' : '/imports?save=no', {
      method: 'POST',
      body: file,
      headers: { 'Content-Type': 'application/octet-stream', 'X-File-Name': encodeURIComponent(file.name) },
    }),

  suggestBudget: (deckId: string, opts: { dayRate?: number; note?: string } = {}) =>
    request<BudgetSuggestion>('/builder/budget', { method: 'POST', body: JSON.stringify({ deckId, ...opts }) }),
  inspectSite: (website: string) =>
    request<SiteInspection>('/builder/inspect', { method: 'POST', body: JSON.stringify({ website }) }),
  startResearch: (client: BuilderInput['client'], depth: ResearchDepth, context?: string) =>
    request<BuildJob>('/builder/research', { method: 'POST', body: JSON.stringify({ client, depth, context }) }),
  /** One file from the client (Brief step): Claude reads it and answers what it says. */
  readBriefFile: (file: File) =>
    request<BriefFile>('/builder/files', {
      method: 'POST',
      body: file,
      headers: { 'Content-Type': 'application/octet-stream', 'X-File-Name': encodeURIComponent(file.name) },
    }),
  startGenerate: (input: BuilderInput, research: ClientResearch | null) =>
    request<BuildJob>('/builder/generate', { method: 'POST', body: JSON.stringify({ input, research }) }),
  regenerate: (deckId: string, prefs: RegeneratePrefs) =>
    request<BuildJob>('/builder/regenerate', { method: 'POST', body: JSON.stringify({ deckId, prefs }) }),
  job: (id: string) => request<BuildJob>(`/builder/jobs/${id}`),

  activity: (limit = 20, before?: string) => request<ActivityItem[]>(`/activity${qs({ limit, before })}`),

  listReferences: (f: ReferenceFilters = {}) => request<ReferenceItem[]>(`/references${qs({ ...f })}`),
  referenceFacets: () => request<ReferenceFacets>('/references/facets'),
  getReference: (id: string) => request<ReferenceItem>(`/references/${id}`),
  addReference: (body: NewReferenceInput) =>
    request<ReferenceItem>('/references', { method: 'POST', body: JSON.stringify(body) }),
  updateReference: (id: string, patch: ReferencePatch) =>
    request<ReferenceItem>(`/references/${id}`, { method: 'PATCH', body: JSON.stringify(patch) }),
  setReferenceSection: (id: string, body: { index?: number; box?: SectionBox }) =>
    request<ReferenceItem>(`/references/${id}/section`, { method: 'PUT', body: JSON.stringify(body) }),
  /** Use an uploaded picture (data URL) instead of the screenshot crop. */
  setReferenceImage: (id: string, dataUrl: string) =>
    request<ReferenceItem>(`/references/${id}/image`, { method: 'PUT', body: JSON.stringify({ dataUrl }) }),
  /** Back to the automatic picture. */
  resetReferenceImage: (id: string) => request<ReferenceItem>(`/references/${id}/image`, { method: 'DELETE' }),
  recaptureReference: (id: string) => request<ReferenceItem>(`/references/${id}/recapture`, { method: 'POST' }),

  listMockups: () => request<MockupItem[]>('/mockups'),
  createMockup: (body: MockupInput) => request<MockupItem>('/mockups', { method: 'POST', body: JSON.stringify(body) }),
  updateMockup: (id: string, patch: MockupInput) =>
    request<MockupItem>(`/mockups/${id}`, { method: 'PATCH', body: JSON.stringify(patch) }),

  // Team: names for @mentions and reviewers.
  team: () => request<{ id: string; name: string; role: Role }[]>('/team'),

  // Brand kits
  listBrandKits: () => request<BrandKit[]>('/brand-kits'),
  createBrandKit: (input: BrandKitInput) => request<BrandKit>('/brand-kits', { method: 'POST', body: JSON.stringify(input) }),
  updateBrandKit: (id: string, input: BrandKitInput) =>
    request<BrandKit>(`/brand-kits/${id}`, { method: 'PATCH', body: JSON.stringify(input) }),

  // Comments
  listComments: (deckId: string) => request<DeckComment[]>(`/decks/${encodeURIComponent(deckId)}/comments`),
  addComment: (deckId: string, input: CommentInput) =>
    request<DeckComment>(`/decks/${encodeURIComponent(deckId)}/comments`, { method: 'POST', body: JSON.stringify(input) }),
  updateComment: (deckId: string, id: string, patch: { resolved?: boolean; body?: string }) =>
    request<DeckComment>(`/decks/${encodeURIComponent(deckId)}/comments/${id}`, { method: 'PATCH', body: JSON.stringify(patch) }),

  // Share links + viewer analytics
  listLinks: (deckId: string) => request<ShareLink[]>(`/decks/${encodeURIComponent(deckId)}/links`),
  createLink: (deckId: string, label: string) =>
    request<ShareLink>(`/decks/${encodeURIComponent(deckId)}/links`, { method: 'POST', body: JSON.stringify({ label }) }),
  updateLink: (deckId: string, id: string, patch: { active?: boolean; label?: string }) =>
    request<ShareLink>(`/decks/${encodeURIComponent(deckId)}/links/${id}`, { method: 'PATCH', body: JSON.stringify(patch) }),
  linkStats: (deckId: string, id: string) => request<LinkStats>(`/decks/${encodeURIComponent(deckId)}/links/${id}/stats`),
  /** Everyone who read one deck / the decks clients read last. */
  deckViews: (deckId: string) => request<DeckViews>(`/decks/${encodeURIComponent(deckId)}/views`),
  clientReads: () => request<ClientRead[]>('/client-reads'),
  openShare: (token: string) => request<{ deck: Deck; linkId: string }>(`/share/${encodeURIComponent(token)}`),

  // Connected agents (MCP)
  agents: () => request<{ url: string; mine: AgentConnection[] }>('/agents'),
  otherAgents: () => request<AgentConnection[]>('/agents/others'),
  /** The key is only in this answer. */
  createAgentKey: (name: string) => request<{ key: string }>('/agents/keys', { method: 'POST', body: JSON.stringify({ name }) }),
  agentRequest: (q: Record<string, string>) => request<AgentRequest>(`/oauth/request?${new URLSearchParams(q)}`),
  answerAgent: (q: Record<string, string>, allow: boolean) =>
    request<{ redirect: string }>('/oauth/answer', { method: 'POST', body: JSON.stringify({ request: q, allow }) }),

  // Stock photos (Unsplash, through the API)
  stockStatus: () => request<{ unsplash: boolean }>('/stock/status'),
  stockSearch: (q: string, page = 1, orientation?: string) =>
    request<{ total: number; results: StockPhoto[] }>(`/stock/search${qs({ q, page, orientation })}`),
  stockUse: (download: string) => request<{ ok: true }>('/stock/use', { method: 'POST', body: JSON.stringify({ download }) }),
  listWorks: () => request<WorkItem[]>('/works'),
  addWork: (body: WorkInput) => request<WorkItem>('/works', { method: 'POST', body: JSON.stringify(body) }),
  updateWork: (id: string, patch: WorkInput) =>
    request<WorkItem>(`/works/${id}`, { method: 'PATCH', body: JSON.stringify(patch) }),
  /** Values for the "type or pick" fields (industry, site type, section, service). */
  fieldOptions: () => request<FieldOptions>('/options'),
  listLogos: () => request<LogoItem[]>('/logos'),
  addLogo: (body: LogoInput) => request<LogoItem>('/logos', { method: 'POST', body: JSON.stringify(body) }),
  updateLogo: (id: string, patch: LogoInput) =>
    request<LogoItem>(`/logos/${id}`, { method: 'PATCH', body: JSON.stringify(patch) }),
};
