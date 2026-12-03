process.env.CHUNKSIZE = '5';

const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const path = require('node:path');
const { test } = require('node:test');
const CloneDetector = require('../src/CloneDetector');

const detector = new CloneDetector();

function makeFile(name, lines) {
    return { name, contents: lines.join('\n') };
}

function storeTarget(name, lines) {
    const file = detector.transform(makeFile(name, lines));
    detector.storeFile(file);
}

function findClones(name, lines) {
    return detector.matchDetect(detector.transform(makeFile(name, lines))).instances;
}

test('finds identical chunks and ignores different chunks', () => {
    const matchingLines = ['identical_a', 'identical_b', 'identical_c', 'identical_d', 'identical_e'];
    storeTarget('IdenticalTarget.java', matchingLines);

    const matches = findClones('IdenticalSource.java', matchingLines);
    assert.equal(matches.length, 1);
    assert.deepEqual(matches[0].sourceChunk.map(line => line.content), matchingLines);

    storeTarget('DifferentTarget.java', ['different_a', 'different_b', 'different_c', 'different_d', 'different_e']);
    assert.deepEqual(
        findClones('DifferentSource.java', ['other_a', 'other_b', 'other_c', 'other_d', 'other_e']),
        []
    );
});

test('expands overlapping chunks and preserves matching source and target content', () => {
    const lines = [
        'overlap_a', 'overlap_b', 'overlap_c', 'overlap_d',
        'overlap_e', 'overlap_f', 'overlap_g'
    ];
    storeTarget('OverlapTarget.java', lines);

    const clones = findClones('OverlapSource.java', lines);
    assert.equal(clones.length, 1);
    assert.equal(clones[0].sourceStart, 1);
    assert.equal(clones[0].sourceEnd, 7);
    assert.deepEqual(
        clones[0].sourceChunk.map(line => line.content),
        clones[0].targetChunk.map(line => line.content)
    );
});

test('consolidates repeated clones into distinct targets', () => {
    const lines = ['repeat_a', 'repeat_b', 'repeat_c', 'repeat_d', 'repeat_e'];
    storeTarget('RepeatedTargetA.java', [...lines, 'separator', ...lines]);
    storeTarget('RepeatedTargetB.java', ['prefix', 'prefix_two', ...lines]);

    const clones = findClones('RepeatedSource.java', lines);
    assert.equal(clones.length, 1);
    assert.deepEqual(
        clones[0].targets.map(target => [target.name, target.startLine]),
        [
            ['RepeatedTargetA.java', 1],
            ['RepeatedTargetA.java', 7],
            ['RepeatedTargetB.java', 3]
        ]
    );
});

test('ignores comments and whitespace when matching chunks', () => {
    const lines = ['comments_a', 'comments_b', 'comments_c', 'comments_d', 'comments_e'];
    storeTarget('CommentsTarget.java', lines);

    const source = [
        '  comments_a  ',
        '// ignored comment',
        '',
        ' comments_b',
        '/* ignored block comment */',
        'comments_c',
        'comments_d // trailing comment',
        ' comments_e '
    ];
    const clones = findClones('CommentsSource.java', source);
    assert.equal(clones.length, 1);
    assert.equal(clones[0].sourceStart, 1);
    assert.equal(clones[0].sourceEnd, 8);
    assert.deepEqual(clones[0].sourceChunk.map(line => line.content), lines);
});

test('does not create chunks for files shorter than CHUNKSIZE', () => {
    const shortLines = ['short_a', 'short_b', 'short_c', 'short_d'];
    storeTarget('ShortTarget.java', shortLines);

    const shortFile = detector.transform(makeFile('ShortSource.java', shortLines));
    assert.deepEqual(shortFile.chunks, []);
    assert.deepEqual(detector.matchDetect(shortFile).instances, []);
});

test('rejects invalid CHUNKSIZE values and accepts a positive integer string', () => {
    const modulePath = path.resolve(__dirname, '../src/CloneDetector.js');
    const loadDetector = `require(${JSON.stringify(modulePath)})`;

    for (const value of ['0', '-1', '1.5', 'not-a-number']) {
        const result = spawnSync(process.execPath, ['-e', loadDetector], {
            encoding: 'utf8',
            env: { ...process.env, CHUNKSIZE: value }
        });
        assert.notEqual(result.status, 0, `CHUNKSIZE=${value} should be rejected`);
        assert.match(result.stderr, /CHUNKSIZE must be a positive integer/);
    }

    const valid = spawnSync(process.execPath, ['-e', loadDetector], {
        encoding: 'utf8',
        env: { ...process.env, CHUNKSIZE: '2' }
    });
    assert.equal(valid.status, 0, valid.stderr);
});
