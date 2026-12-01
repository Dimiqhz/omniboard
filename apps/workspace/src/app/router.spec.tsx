import { act, fireEvent, render, screen } from '@testing-library/react';
import { Link } from './link';
import { navigate, usePathname } from './router';

function CurrentPath() {
  return <output>{usePathname()}</output>;
}

describe('router', () => {
  beforeEach(() => {
    window.history.replaceState(null, '', '/start');
  });

  it('usePathname отдаёт текущий путь', () => {
    render(<CurrentPath />);

    expect(screen.getByRole('status')).toHaveTextContent('/start');
  });

  it('navigate добавляет запись в историю и обновляет подписчиков', () => {
    render(<CurrentPath />);
    const entriesBefore = window.history.length;

    act(() => {
      navigate('/chat');
    });

    expect(screen.getByRole('status')).toHaveTextContent('/chat');
    expect(window.location.pathname).toBe('/chat');
    expect(window.history.length).toBe(entriesBefore + 1);
  });

  it('navigate с replace не добавляет запись', () => {
    render(<CurrentPath />);
    const entriesBefore = window.history.length;

    act(() => {
      navigate('/board', { replace: true });
    });

    expect(screen.getByRole('status')).toHaveTextContent('/board');
    expect(window.history.length).toBe(entriesBefore);
  });

  it('переход на текущий путь ничего не меняет', () => {
    render(<CurrentPath />);
    const entriesBefore = window.history.length;

    act(() => {
      navigate('/start');
    });

    expect(window.history.length).toBe(entriesBefore);
  });

  it('реагирует на popstate (кнопки «назад» и «вперёд»)', () => {
    render(<CurrentPath />);
    act(() => {
      navigate('/chat');
    });

    act(() => {
      window.history.replaceState(null, '', '/board');
      window.dispatchEvent(new PopStateEvent('popstate'));
    });

    expect(screen.getByRole('status')).toHaveTextContent('/board');
  });

  it('после размонтирования не держит подписку', () => {
    const { unmount } = render(<CurrentPath />);
    unmount();

    expect(() => {
      navigate('/chat');
    }).not.toThrow();
  });
});

describe('Link', () => {
  beforeEach(() => {
    window.history.replaceState(null, '', '/start');
  });

  it('обычный клик переходит без перезагрузки страницы', () => {
    render(
      <>
        <Link to="/chat">Чат</Link>
        <CurrentPath />
      </>,
    );

    const notPrevented = fireEvent.click(screen.getByRole('link', { name: 'Чат' }));

    expect(notPrevented).toBe(false);
    expect(screen.getByRole('status')).toHaveTextContent('/chat');
  });

  it.each([
    ['Ctrl', { ctrlKey: true }],
    ['Meta', { metaKey: true }],
    ['Shift', { shiftKey: true }],
    ['средняя кнопка', { button: 1 }],
  ])('клик с модификатором «%s» оставляет браузеру', (_name, init) => {
    render(<Link to="/chat">Чат</Link>);

    const notPrevented = fireEvent.click(screen.getByRole('link', { name: 'Чат' }), init);

    expect(notPrevented).toBe(true);
    expect(window.location.pathname).toBe('/start');
  });

  it('вызывает onClick вызывающего кода', () => {
    const onClick = vi.fn();
    render(
      <Link to="/chat" onClick={onClick}>
        Чат
      </Link>,
    );

    fireEvent.click(screen.getByRole('link', { name: 'Чат' }));

    expect(onClick).toHaveBeenCalledTimes(1);
  });
});
