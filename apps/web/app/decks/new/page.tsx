import { SideNav } from '@/components/app/SideNav';
import { Wizard } from '@/components/builder/Wizard';
import { RequireRole } from '@/components/app/RequireRole';

export const metadata = { title: 'New deck · COpresentation' };

export default function NewDeckPage() {
  return (
    <div className="app">
      <SideNav />
      <main className="page">
        <RequireRole min="pm">
          <Wizard />
        </RequireRole>
      </main>
    </div>
  );
}
