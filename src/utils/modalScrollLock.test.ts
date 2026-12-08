import test from 'node:test';
import assert from 'node:assert/strict';
import { createScrollLockManager } from './modalScrollLock';

test('single modal locks body overflow and restores previous value on unlock', () => {
  const target = { style: { overflow: 'auto' } };
  const manager = createScrollLockManager(() => target);

  assert.equal(manager.getLockCount(), 0);
  manager.lock();
  assert.equal(manager.getLockCount(), 1);
  assert.equal(target.style.overflow, 'hidden');

  manager.unlock();
  assert.equal(manager.getLockCount(), 0);
  assert.equal(target.style.overflow, 'auto');
});

test('nested modals keep overflow hidden until the last modal unlocks', () => {
  const target = { style: { overflow: '' } };
  const manager = createScrollLockManager(() => target);

  manager.lock();
  manager.lock();
  assert.equal(manager.getLockCount(), 2);
  assert.equal(target.style.overflow, 'hidden');

  manager.unlock();
  assert.equal(manager.getLockCount(), 1);
  assert.equal(target.style.overflow, 'hidden');

  manager.unlock();
  assert.equal(manager.getLockCount(), 0);
  assert.equal(target.style.overflow, '');
});

test('extra unlock calls are safe no-ops and never go negative', () => {
  const target = { style: { overflow: 'clip' } };
  const manager = createScrollLockManager(() => target);

  manager.unlock();
  assert.equal(manager.getLockCount(), 0);
  assert.equal(target.style.overflow, 'clip');

  manager.lock();
  manager.unlock();
  manager.unlock();
  assert.equal(manager.getLockCount(), 0);
  assert.equal(target.style.overflow, 'clip');
});
