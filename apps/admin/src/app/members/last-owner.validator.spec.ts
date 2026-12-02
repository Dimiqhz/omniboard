import { FormControl, FormGroup } from '@angular/forms';
import type { MembershipRole } from '@omniboard/contracts';
import { lastOwnerValidator, type LastOwnerContext } from './last-owner.validator';

function groupWith(role: MembershipRole, context: LastOwnerContext): FormGroup {
  return new FormGroup(
    { role: new FormControl<MembershipRole>(role) },
    { validators: lastOwnerValidator(() => context) },
  );
}

describe('lastOwnerValidator', () => {
  it('последнего владельца нельзя сменить на другую роль', () => {
    const form = groupWith('admin', { currentRole: 'owner', ownerCount: 1 });

    expect(form.errors).toEqual({ lastOwnerRequired: true });
  });

  it('последний владелец остаётся владельцем — ошибки нет', () => {
    const form = groupWith('owner', { currentRole: 'owner', ownerCount: 1 });

    expect(form.errors).toBeNull();
  });

  it('владельцев двое — одного можно понизить', () => {
    const form = groupWith('member', { currentRole: 'owner', ownerCount: 2 });

    expect(form.errors).toBeNull();
  });

  it('не владельца правило не касается', () => {
    const form = groupWith('viewer', { currentRole: 'member', ownerCount: 1 });

    expect(form.errors).toBeNull();
  });

  it('число владельцев неизвестно — решает сервер, форма не блокирует', () => {
    const form = groupWith('member', { currentRole: 'owner', ownerCount: null });

    expect(form.errors).toBeNull();
  });

  it('читает контекст при каждой проверке: число владельцев обновилось — ошибка снялась', () => {
    let context: LastOwnerContext = { currentRole: 'owner', ownerCount: 1 };
    const form = new FormGroup(
      { role: new FormControl<MembershipRole>('admin') },
      { validators: lastOwnerValidator(() => context) },
    );
    expect(form.errors).toEqual({ lastOwnerRequired: true });

    context = { currentRole: 'owner', ownerCount: 2 };
    form.updateValueAndValidity();

    expect(form.errors).toBeNull();
  });
});
