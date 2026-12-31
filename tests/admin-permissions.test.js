import test from 'node:test';
import assert from 'node:assert/strict';
import { canRolePerform, canRoleUpdateClientField } from '../apps/admin/src/permissions.js';

test('collection permissions match role-specific RLS operations', () => {
  assert.equal(canRolePerform('project_manager', 'create', 'projects'), true);
  assert.equal(canRolePerform('project_manager', 'delete', 'projects'), false);
  assert.equal(canRolePerform('accountant', 'create', 'payments'), true);
  assert.equal(canRolePerform('staff', 'read', 'payments'), false);
  assert.equal(canRolePerform('accountant', 'edit', 'contact_submissions'), true);
  assert.equal(canRolePerform('staff', 'create', 'clients'), true);
  assert.equal(canRolePerform('staff', 'create', 'projects'), false);
  assert.equal(canRolePerform('admin', 'create', 'testimonials'), true);
  assert.equal(canRolePerform('owner', 'delete', 'testimonials'), true);
  assert.equal(canRolePerform('staff', 'edit', 'testimonials'), false);
});

test('client update columns are role-limited', () => {
  assert.equal(canRoleUpdateClientField('accountant', 'total_cost'), true);
  assert.equal(canRoleUpdateClientField('accountant', 'name'), false);
  assert.equal(canRoleUpdateClientField('project_manager', 'name'), true);
  assert.equal(canRoleUpdateClientField('project_manager', 'total_cost'), false);
  assert.equal(canRoleUpdateClientField('owner', 'total_cost'), true);
});
