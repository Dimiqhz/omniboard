import { buildPermissionMatrix } from './permission-matrix';
import {
  permissionDependenciesValidator,
  type PermissionDependenciesError,
} from './permission-dependencies.validator';

function matrixWith(
  permissions: Parameters<typeof buildPermissionMatrix>[0],
): ReturnType<typeof buildPermissionMatrix> {
  const matrix = buildPermissionMatrix(permissions);
  matrix.addValidators(permissionDependenciesValidator);
  matrix.updateValueAndValidity();
  return matrix;
}

describe('permissionDependenciesValidator', () => {
  it('пустая матрица и матрица с просмотром проходят', () => {
    expect(matrixWith([]).errors).toBeNull();
    expect(matrixWith(['canvas:view', 'canvas:update', 'board:view']).errors).toBeNull();
  });

  it('изменение без просмотра раздела — нарушение с указанием требуемого права', () => {
    const matrix = matrixWith(['canvas:update']);

    const error = matrix.errors?.['permissionDependencies'] as PermissionDependenciesError;

    expect(error.violations).toEqual([{ permission: 'canvas:update', requires: 'canvas:view' }]);
  });

  it('несколько разделов — по нарушению на каждое право', () => {
    const matrix = matrixWith(['canvas:update', 'chat:delete', 'chat:create']);

    const error = matrix.errors?.['permissionDependencies'] as PermissionDependenciesError;

    expect(error.violations).toEqual([
      { permission: 'canvas:update', requires: 'canvas:view' },
      { permission: 'chat:create', requires: 'chat:view' },
      { permission: 'chat:delete', requires: 'chat:view' },
    ]);
  });

  it('включили просмотр — ошибка снимается', () => {
    const matrix = matrixWith(['canvas:update']);
    expect(matrix.invalid).toBe(true);

    matrix.controls.canvas.controls.view.setValue(true);

    expect(matrix.valid).toBe(true);
  });
});
