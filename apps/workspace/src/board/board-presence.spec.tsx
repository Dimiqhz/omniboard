import { render, screen } from '@testing-library/react';
import { createObservableValue } from '../realtime/observable-value';
import { BoardPresence, peopleLabel } from './board-presence';
import type { BoardRealtime } from './board-realtime';

describe('peopleLabel', () => {
  it.each([
    [1, '1 человек'],
    [2, '2 человека'],
    [4, '4 человека'],
    [5, '5 человек'],
    [11, '11 человек'],
    [12, '12 человек'],
    [14, '14 человек'],
    [21, '21 человек'],
    [22, '22 человека'],
    [111, '111 человек'],
    [112, '112 человек'],
  ])('%i → %s', (count, label) => {
    expect(peopleLabel(count)).toBe(label);
  });
});

function realtimeWithPeople(names: readonly string[]): BoardRealtime {
  const presence = createObservableValue(
    names.map((name, index) => ({ id: `u${String(index)}`, name })),
  );
  return {
    presence,
    cursors: createObservableValue([]),
    moveCursor: () => undefined,
    start: () => undefined,
    dispose: () => undefined,
  };
}

describe('BoardPresence', () => {
  it('shows a named group of avatars when someone else is on the board', () => {
    render(<BoardPresence realtime={realtimeWithPeople(['Игорь Волков', 'Анна Соколова'])} />);
    expect(screen.getByRole('group', { name: 'Сейчас на доске: 2 человека' })).toBeInTheDocument();
  });

  it('shows nothing when you are the only one', () => {
    render(<BoardPresence realtime={realtimeWithPeople(['Игорь Волков'])} />);
    expect(screen.queryByRole('group')).not.toBeInTheDocument();
  });

  it('collapses a crowd into a counter', () => {
    const names = Array.from({ length: 7 }, (_, index) => `Участник ${String(index + 1)}`);
    render(<BoardPresence realtime={realtimeWithPeople(names)} />);
    expect(screen.getByRole('group', { name: 'Сейчас на доске: 7 человек' })).toHaveTextContent(
      '+3',
    );
  });
});
