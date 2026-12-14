import { DeckEditor } from '@/components/deck/DeckEditor';

export default async function DeckPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <DeckEditor deckId={id} />;
}
