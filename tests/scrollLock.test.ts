import assert from 'node:assert/strict';
import test from 'node:test';
import {
    createScrollLockController,
    type ScrollLockDocument,
    type ScrollLockWindow,
} from '../src/utils/scrollLock.ts';

function createFakeEnv(initialScrollY = 0) {
    const scrollCalls: Array<{ x: number; y: number }> = [];
    const doc: ScrollLockDocument = {
        documentElement: {
            style: {
                overflow: '',
                overscrollBehavior: '',
            },
        },
        body: {
            style: {
                overflow: '',
                position: '',
                top: '',
                left: '',
                right: '',
                width: '',
                overscrollBehavior: '',
            },
            dataset: {},
        },
    };
    const win: ScrollLockWindow = {
        scrollY: initialScrollY,
        scrollTo: (x: number, y: number) => {
            scrollCalls.push({ x, y });
            win.scrollY = y;
        },
    };
    return { doc, win, scrollCalls };
}

test('scroll lock freezes body with negative top offset and restores exact scrollY on unlock', () => {
    const env = createFakeEnv(340);
    const lock = createScrollLockController(() => env);

    assert.equal(lock.isLocked(), false);
    lock.acquire();

    assert.equal(lock.isLocked(), true);
    assert.equal(env.doc.documentElement.style.overflow, 'hidden');
    assert.equal(env.doc.documentElement.style.overscrollBehavior, 'none');
    assert.equal(env.doc.body.style.overflow, 'hidden');
    assert.equal(env.doc.body.style.position, 'fixed');
    assert.equal(env.doc.body.style.top, '-340px');
    assert.equal(env.doc.body.style.width, '100%');
    assert.equal(env.doc.body.style.overscrollBehavior, 'none');
    assert.equal(env.doc.body.dataset.scrollLocked, 'true');

    lock.release();

    assert.equal(lock.isLocked(), false);
    assert.equal(env.doc.documentElement.style.overflow, '');
    assert.equal(env.doc.body.style.position, '');
    assert.equal(env.doc.body.style.top, '');
    assert.equal(env.doc.body.dataset.scrollLocked, undefined);
    assert.deepEqual(env.scrollCalls, [{ x: 0, y: 340 }]);
});

test('nested modals keep background locked until the final modal closes', () => {
    const env = createFakeEnv(180);
    const lock = createScrollLockController(() => env);

    lock.acquire(); // modal 1
    lock.acquire(); // modal 2
    assert.equal(lock.getLockCount(), 2);

    lock.release(); // modal 2 closed
    assert.equal(lock.isLocked(), true);
    assert.equal(env.doc.body.style.position, 'fixed');
    assert.equal(env.scrollCalls.length, 0);

    lock.release(); // modal 1 closed
    assert.equal(lock.isLocked(), false);
    assert.equal(env.doc.body.style.position, '');
    assert.deepEqual(env.scrollCalls, [{ x: 0, y: 180 }]);

    // Extra release is a safe no-op
    lock.release();
    assert.equal(lock.getLockCount(), 0);
});
