import {
  BOARD_NAME_MAX_LENGTH as CONTRACT_BOARD_NAME_MAX_LENGTH,
  CARD_LABEL_MAX_LENGTH as CONTRACT_CARD_LABEL_MAX_LENGTH,
  CARD_LABELS_MAX_COUNT as CONTRACT_CARD_LABELS_MAX_COUNT,
  CARD_TITLE_MAX_LENGTH as CONTRACT_CARD_TITLE_MAX_LENGTH,
  COLUMN_NAME_MAX_LENGTH as CONTRACT_COLUMN_NAME_MAX_LENGTH,
  WIP_LIMIT_MAX as CONTRACT_WIP_LIMIT_MAX,
  WIP_LIMIT_MIN as CONTRACT_WIP_LIMIT_MIN,
} from '@omniboard/contracts';
import { describe, expect, it } from 'vitest';
import { BOARD_NAME_MAX_LENGTH } from './board/board.js';
import { CARD_LABEL_MAX_LENGTH, CARD_LABELS_MAX_COUNT } from './card/card-labels.js';
import { CARD_TITLE_MAX_LENGTH } from './card/card.js';
import { COLUMN_NAME_MAX_LENGTH, WIP_LIMIT_MAX, WIP_LIMIT_MIN } from './column/column.js';

describe('domain limits', () => {
  it('equal the limits validated at the HTTP boundary', () => {
    expect({
      board: BOARD_NAME_MAX_LENGTH,
      column: COLUMN_NAME_MAX_LENGTH,
      card: CARD_TITLE_MAX_LENGTH,
      labelLength: CARD_LABEL_MAX_LENGTH,
      labelCount: CARD_LABELS_MAX_COUNT,
      wipMin: WIP_LIMIT_MIN,
      wipMax: WIP_LIMIT_MAX,
    }).toEqual({
      board: CONTRACT_BOARD_NAME_MAX_LENGTH,
      column: CONTRACT_COLUMN_NAME_MAX_LENGTH,
      card: CONTRACT_CARD_TITLE_MAX_LENGTH,
      labelLength: CONTRACT_CARD_LABEL_MAX_LENGTH,
      labelCount: CONTRACT_CARD_LABELS_MAX_COUNT,
      wipMin: CONTRACT_WIP_LIMIT_MIN,
      wipMax: CONTRACT_WIP_LIMIT_MAX,
    });
  });
});
