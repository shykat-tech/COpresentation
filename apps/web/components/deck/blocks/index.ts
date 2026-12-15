import type { ComponentType } from 'react';
import type { BlockType } from '@pm-deck/shared';
import { About, Awards, BrandHero, Clientele, Contents, Cover, Divider, Services } from './intro';
import { Brief, Feature, Features, Tone, WhatWeBuild } from './approach';
import { References } from './references';
import { CaseGallery, CaseStudy } from './works';
import { Budget, Contact, Sitemap, TechStack, Terms, Workflow } from './delivery';
import { Blank } from './blank';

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
  caseGallery: CaseGallery,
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
  blank: Blank,
};
