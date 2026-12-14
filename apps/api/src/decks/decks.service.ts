import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { promises as fs } from 'fs';
import * as path from 'path';
import { Deck, normalizeDeck, sampleDeck } from '@pm-deck/shared';

/**
 * File-backed deck store for milestone 1. Swap this class for a Supabase
 * implementation later; the controller only depends on these four methods.
 */
@Injectable()
export class DecksService {
  private readonly dir = path.resolve(process.cwd(), 'data', 'decks');

  private file(id: string) {
    if (!/^[a-z0-9-]+$/i.test(id)) throw new BadRequestException('Invalid deck id');
    return path.join(this.dir, `${id}.json`);
  }

  async list(): Promise<Pick<Deck, 'id' | 'title' | 'client' | 'createdBy' | 'createdVia' | 'updatedAt'>[]> {
    await this.ensureSeed();
    const names = (await fs.readdir(this.dir)).filter((n) => n.endsWith('.json'));
    const decks = await Promise.all(names.map((n) => this.get(n.replace(/\.json$/, ''))));
    return decks
      .map(({ id, title, client, createdBy, createdVia, updatedAt }) => ({
        id,
        title,
        client,
        createdBy,
        createdVia,
        updatedAt,
      }))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  async get(id: string): Promise<Deck> {
    await this.ensureSeed();
    try {
      return normalizeDeck(JSON.parse(await fs.readFile(this.file(id), 'utf8')) as Deck);
    } catch {
      throw new NotFoundException(`Deck ${id} not found`);
    }
  }

  async save(id: string, deck: Deck): Promise<Deck> {
    if (!deck || deck.id !== id || !Array.isArray(deck.slides)) {
      throw new BadRequestException('Body must be a deck with a matching id');
    }
    const next: Deck = { ...normalizeDeck(deck), updatedAt: new Date().toISOString() };
    await fs.mkdir(this.dir, { recursive: true });
    await fs.writeFile(this.file(id), JSON.stringify(next, null, 2));
    return next;
  }

  async reset(id: string): Promise<Deck> {
    if (id !== sampleDeck.id) throw new NotFoundException('Only the sample deck can be reset');
    return this.save(id, sampleDeck);
  }

  private async ensureSeed() {
    await fs.mkdir(this.dir, { recursive: true });
    const seed = this.file(sampleDeck.id);
    try {
      await fs.access(seed);
    } catch {
      await fs.writeFile(seed, JSON.stringify(sampleDeck, null, 2));
    }
  }
}
