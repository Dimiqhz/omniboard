import { PERMISSIONS } from '@omniboard/contracts';
import { buildPermissionMatrix, permissionsOf } from './permission-matrix';

describe('матрица прав', () => {
  it('7 разделов по 4 действия', () => {
    const matrix = buildPermissionMatrix([]);

    expect(Object.keys(matrix.controls)).toHaveLength(7);
    for (const row of Object.values(matrix.controls)) {
      expect(Object.keys(row.controls)).toEqual(['view', 'create', 'update', 'delete']);
    }
  });

  it('исходные права отмечены, остальные нет', () => {
    const matrix = buildPermissionMatrix(['board:view', 'board:update']);

    expect(matrix.controls.board.getRawValue()).toEqual({
      view: true,
      create: false,
      update: true,
      delete: false,
    });
    expect(matrix.controls.chat.controls.view.value).toBe(false);
  });

  it('permissionsOf возвращает права в порядке PERMISSIONS и обратимо', () => {
    const matrix = buildPermissionMatrix(['ci:view', 'projects:delete', 'projects:view']);

    expect(permissionsOf(matrix.getRawValue())).toEqual([
      'projects:view',
      'projects:delete',
      'ci:view',
    ]);
  });

  it('полный набор даёт все 28 прав', () => {
    expect(permissionsOf(buildPermissionMatrix(PERMISSIONS).getRawValue())).toEqual([
      ...PERMISSIONS,
    ]);
  });
});
