const assert = require('node:assert/strict');
const { test } = require('node:test');
const Clone = require('../src/Clone');
const SourceLine = require('../src/SourceLine');

function makeChunk(startLine, contents) {
    return contents.map((content, index) => new SourceLine(startLine + index, content));
}

function makeClone(sourceName, targetName, sourceStart, targetStart, contents) {
    return new Clone(
        sourceName,
        targetName,
        makeChunk(sourceStart, contents),
        makeChunk(targetStart, contents)
    );
}

test('expands overlapping ranges only when source and target ranges align', () => {
    const first = makeClone('Source.java', 'Target.java', 1, 10, ['a', 'b', 'c', 'd', 'e']);
    const next = makeClone('Source.java', 'Target.java', 2, 11, ['b', 'c', 'd', 'e', 'f']);

    assert.equal(first.maybeExpandWith(next), true);
    assert.equal(first.sourceEnd, 6);
    assert.deepEqual(first.sourceChunk.map(line => line.content), ['a', 'b', 'c', 'd', 'e', 'f']);
    assert.deepEqual(
        first.sourceChunk.map(line => line.content),
        first.targetChunk.map(line => line.content)
    );
});

test('does not merge candidates from different source or target files', () => {
    const first = makeClone('SourceA.java', 'Target.java', 1, 1, ['a', 'b', 'c', 'd', 'e']);
    const differentSource = makeClone('SourceB.java', 'Target.java', 5, 5, ['e', 'f', 'g', 'h', 'i']);
    const differentTarget = makeClone('SourceA.java', 'OtherTarget.java', 5, 5, ['e', 'f', 'g', 'h', 'i']);

    assert.equal(first.maybeExpandWith(differentSource), false);
    assert.equal(first.maybeExpandWith(differentTarget), false);
});

test('does not merge source-overlapping candidates with unrelated target ranges', () => {
    const first = makeClone('Source.java', 'Target.java', 1, 1, ['a', 'b', 'c', 'd', 'e']);
    const unrelatedTarget = makeClone('Source.java', 'Target.java', 2, 10, ['b', 'c', 'd', 'e', 'f']);

    assert.equal(first.maybeExpandWith(unrelatedTarget), false);
    assert.equal(first.sourceEnd, 5);
});

test('does not add duplicate target locations', () => {
    const first = makeClone('Source.java', 'Target.java', 1, 10, ['a', 'b', 'c', 'd', 'e']);
    const duplicate = makeClone('Source.java', 'Target.java', 1, 10, ['a', 'b', 'c', 'd', 'e']);

    first.addTarget(duplicate);
    first.addTarget(duplicate);
    assert.deepEqual(first.targets, [{ name: 'Target.java', startLine: 10 }]);
});
