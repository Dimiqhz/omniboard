import { render, screen } from '@testing-library/react';
import { CardPicker } from './card-picker';

describe('CardPicker', () => {
  it('gives the search field a placeholder', () => {
    render(<CardPicker cards={[]} onPick={vi.fn()} onClose={vi.fn()} />);

    expect(screen.getByLabelText('Ключ или название карточки')).toHaveAttribute(
      'placeholder',
      'OMNI-142 или часть названия',
    );
  });
});
