import { TestBed } from '@angular/core/testing';
import { AppComponent } from './app.component';

describe('AppComponent', () => {
  async function render(): Promise<HTMLElement> {
    await TestBed.configureTestingModule({ imports: [AppComponent] }).compileComponents();
    const fixture = TestBed.createComponent(AppComponent);
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  it('renders the admin title inside mat-toolbar', async () => {
    const element = await render();

    const title = element.querySelector('mat-toolbar h1');
    expect(title?.textContent).toBe('OmniBoard — администрирование');
  });

  it('renders a short Russian note under the toolbar', async () => {
    const element = await render();

    expect(element.querySelector('main p')?.textContent).toContain('Пользователи, роли');
  });
});
