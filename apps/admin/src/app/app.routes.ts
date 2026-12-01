import type { Routes } from '@angular/router';
import { ADMIN_SECTIONS, DEFAULT_SECTION_PATH } from './sections/admin-sections';
import { NotFoundComponent } from './sections/not-found.component';
import { SectionPageComponent } from './sections/section-page.component';

const TITLE_SUFFIX = 'OmniBoard — администрирование';

export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: DEFAULT_SECTION_PATH },
  ...ADMIN_SECTIONS.map(({ path, label, emptyText }) => ({
    path,
    title: `${label} — ${TITLE_SUFFIX}`,
    component: SectionPageComponent,
    data: { label, emptyText },
  })),
  { path: '**', title: `Страница не найдена — ${TITLE_SUFFIX}`, component: NotFoundComponent },
];
