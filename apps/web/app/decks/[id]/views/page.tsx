import { DeckViewsPage } from '@/components/app/DeckViewsPage';

export default async function ViewsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <DeckViewsPage deckId={id} />;
}
