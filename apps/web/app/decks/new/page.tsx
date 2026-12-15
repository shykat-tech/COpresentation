import { SideNav } from '@/components/app/SideNav';
import { Wizard } from '@/components/builder/Wizard';
import { RequireRole } from '@/components/app/RequireRole';

export const metadata = { title: 'New deck · COpresentation' };

export default function NewDeckPage() {
  return (
    <div className="app">
      <SideNav />
      <main className="page">
        <header className="page-head">
          <div>
            <h1>New deck</h1>
            <p>Tell us about the client, research them, add the brief, and Claude writes the first draft.</p>
          </div>
        </header>
        <RequireRole min="pm">
          <Wizard />
        </RequireRole>
      </main>
    </div>
  );
}
