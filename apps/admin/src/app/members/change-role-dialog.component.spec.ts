import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import type { Member, Role } from '@omniboard/contracts';
import {
  ChangeRoleDialogComponent,
  type ChangeRoleDialogData,
} from './change-role-dialog.component';

const member = (overrides: Partial<Member> = {}): Member => ({
  userId: '0b5d2f7e-3c1a-4f55-9a52-6c2f3b6f9a10',
  email: 'anna.sokolova@example.com',
  displayName: 'Анна Соколова',
  role: 'member',
  customRole: null,
  joinedAt: '2026-11-01T10:00:00.000Z',
  ...overrides,
});

const teamLead: Role = {
  id: '8f0d2a14-6c3b-4e57-9a21-5b7c8d9e0f13',
  name: 'Тимлид',
  permissions: ['board:view'],
  memberCount: 2,
  createdAt: '2026-11-01T10:00:00.000Z',
};

describe('ChangeRoleDialogComponent', () => {
  const close = vi.fn();

  function open(data: ChangeRoleDialogData) {
    close.mockReset();
    TestBed.configureTestingModule({
      imports: [ChangeRoleDialogComponent],
      providers: [
        { provide: MAT_DIALOG_DATA, useValue: data },
        { provide: MatDialogRef, useValue: { close } },
      ],
    });
    const fixture = TestBed.createComponent(ChangeRoleDialogComponent);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    const buttons = () => [
      ...element.querySelectorAll<HTMLButtonElement>('mat-dialog-actions button'),
    ];
    const button = (label: string) =>
      buttons().find((candidate) => candidate.textContent.trim() === label);
    return { fixture, element, button };
  }

  it('показывает, чью роль меняем, и предупреждает, что она действует сразу', () => {
    const { element } = open({ member: member(), ownerCount: 1, customRoles: [] });

    expect(element.textContent).toContain('Анна Соколова');
    expect(element.textContent).toContain('«Участник»');
    expect(element.textContent).toContain('начнёт действовать сразу');
  });

  it('пока роль не изменена, подтвердить нельзя', () => {
    const { button } = open({ member: member(), ownerCount: 1, customRoles: [] });

    expect(button('Сменить роль')?.disabled).toBe(true);
  });

  it('«Отмена» закрывает диалог без результата', () => {
    const { fixture, button } = open({ member: member(), ownerCount: 2, customRoles: [] });
    fixture.componentInstance.form.controls.role.setValue('admin');
    fixture.detectChanges();

    button('Отмена')?.click();

    expect(close).toHaveBeenCalledTimes(1);
    expect(close).toHaveBeenCalledWith();
  });

  it('подтверждение возвращает запрос и оптимистичное значение', () => {
    const { fixture, button } = open({ member: member(), ownerCount: 2, customRoles: [] });
    fixture.componentInstance.form.controls.role.setValue('admin');
    fixture.detectChanges();

    button('Сменить роль')?.click();

    expect(close).toHaveBeenCalledWith({
      change: { role: 'admin' },
      optimistic: { role: 'admin', customRole: null },
    });
  });

  it('роль member с пользовательской ролью: id уходит в запрос, имя — в оптимистичное значение', () => {
    const { fixture, button } = open({
      member: member({ role: 'viewer' }),
      ownerCount: 2,
      customRoles: [teamLead],
    });
    fixture.componentInstance.form.setValue({ role: 'member', customRoleId: teamLead.id });
    fixture.detectChanges();

    button('Сменить роль')?.click();

    expect(close).toHaveBeenCalledWith({
      change: { role: 'member', customRoleId: teamLead.id },
      optimistic: { role: 'member', customRole: { id: teamLead.id, name: teamLead.name } },
    });
  });

  it('последнего владельца понизить нельзя: сообщение и заблокированная кнопка', () => {
    const { fixture, element, button } = open({
      member: member({ role: 'owner' }),
      ownerCount: 1,
      customRoles: [],
    });

    fixture.componentInstance.form.controls.role.setValue('member');
    fixture.detectChanges();
    button('Сменить роль')?.click();

    expect(element.querySelector('[role="alert"]')?.textContent).toContain(
      'Нельзя снять последнего владельца',
    );
    expect(button('Сменить роль')?.disabled).toBe(true);
    expect(close).not.toHaveBeenCalled();
  });

  it('владельцев двое: одного понизить можно', () => {
    const { fixture, element, button } = open({
      member: member({ role: 'owner' }),
      ownerCount: 2,
      customRoles: [],
    });

    fixture.componentInstance.form.controls.role.setValue('member');
    fixture.detectChanges();
    button('Сменить роль')?.click();

    expect(element.querySelector('[role="alert"]')).toBeNull();
    expect(close).toHaveBeenCalledWith({
      change: { role: 'member' },
      optimistic: { role: 'member', customRole: null },
    });
  });
});
