import { render, screen } from '@testing-library/react';
import { App } from './app';

describe('App', () => {
  it('показывает заголовок рабочего пространства', () => {
    render(<App />);

    expect(
      screen.getByRole('heading', { level: 1, name: 'OmniBoard — рабочее пространство' }),
    ).toBeInTheDocument();
  });

  it('оборачивает содержимое в основную область страницы', () => {
    render(<App />);

    expect(screen.getByRole('main')).toContainElement(screen.getByRole('heading', { level: 1 }));
  });
});
