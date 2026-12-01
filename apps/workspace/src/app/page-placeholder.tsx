import type { ReactNode } from 'react';
import './page-placeholder.css';

export interface PagePlaceholderProps {
  readonly title: string;
  readonly children: ReactNode;
}

/** Empty state of a section: a heading and one line about its future content. */
export function PagePlaceholder({ title, children }: PagePlaceholderProps) {
  return (
    <section className="ob-page-placeholder" aria-labelledby="ob-page-title">
      <h1 id="ob-page-title" className="ob-page-placeholder__title">
        {title}
      </h1>
      <p className="ob-page-placeholder__text">{children}</p>
    </section>
  );
}
