import type { ComponentType } from 'react';
import type { BlockType } from '@pm-deck/shared';
import { About, Awards, BrandHero, CaseStudy, Clientele, Contents, Cover, Divider, Services } from './intro';
import { Brief, Feature, Features, References, Tone, WhatWeBuild } from './approach';
import { Budget, Contact, Sitemap, TechStack, Terms, Workflow } from './delivery';

export const BLOCKS: Record<BlockType, ComponentType> = {
  cover: Cover,
  brandHero: BrandHero,
  contents: Contents,
  divider: Divider,
  about: About,
  clientele: Clientele,
  services: Services,
  awards: Awards,
  caseStudy: CaseStudy,
  brief: Brief,
  tone: Tone,
  whatWeBuild: WhatWeBuild,
  features: Features,
  feature: Feature,
  references: References,
  sitemap: Sitemap,
  workflow: Workflow,
  techStack: TechStack,
  budget: Budget,
  terms: Terms,
  contact: Contact,
};
