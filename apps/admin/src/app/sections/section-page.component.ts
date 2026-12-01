import { Component, input } from '@angular/core';

/**
 * Empty state of a section: a heading and one line about its future content. Inputs come from the
 * route `data`.
 */
@Component({
  selector: 'app-section-page',
  templateUrl: './section-page.component.html',
  styleUrl: './section-page.component.scss',
})
export class SectionPageComponent {
  readonly label = input.required<string>();
  readonly emptyText = input.required<string>();
}
