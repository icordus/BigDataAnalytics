const assert = require('node:assert/strict');
const { test } = require('node:test');
const Timer = require('../src/Timer');

test('converts completed timer durations to milliseconds', () => {
    const file = {};
    Timer.startTimer(file, 'processing');
    Timer.endTimer(file, 'processing');

    assert.ok(Timer.getDurationMilliseconds(file, 'processing') >= 0);
});

test('reports elapsed time from a bigint start time', () => {
    const startTime = process.hrtime.bigint();
    assert.ok(Timer.getElapsedMilliseconds(startTime) >= 0);
});

test('rejects timers that have not completed', () => {
    assert.throws(
        () => Timer.getDurationMilliseconds({ timers: {} }, 'processing'),
        /has not been completed/
    );
});
