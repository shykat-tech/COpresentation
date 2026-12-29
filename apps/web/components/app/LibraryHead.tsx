import type { ReactNode } from 'react';

/** The top of a library page (Works, References, Logos, Mockups): its name, what it is for, its one main action. */
export function LibraryHead({ title, about, action }: { title: string; about: string; action?: ReactNode }) {
  return (
    <header className="page-head">
      <div>
        <h1>{title}</h1>
        <p>{about}</p>
      </div>
      {action}
    </header>
  );
}
