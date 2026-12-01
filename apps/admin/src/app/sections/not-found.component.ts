import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { DEFAULT_SECTION_PATH } from './admin-sections';

@Component({
  selector: 'app-not-found',
  imports: [RouterLink],
  templateUrl: './not-found.component.html',
  styleUrl: './section-page.component.scss',
})
export class NotFoundComponent {
  protected readonly defaultPath = `/${DEFAULT_SECTION_PATH}`;
}
