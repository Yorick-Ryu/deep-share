const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
function harness(failConsole = false) {
    const output = [], storageCalls = [];
    const api = { runtime: { getManifest: () => ({ version: '1.9.6' }) }, storage: { local: Object.fromEntries(
        ['get', 'set', 'remove'].map(name => [name, () => { storageCalls.push(name); throw Error('Diagnostics must not use storage'); }])
    ) } };
    const context = { console: Object.fromEntries(['debug', 'info', 'warn', 'error'].map(level => [level, (...values) => {
        if (failConsole) throw Error('console unavailable');
        output.push({ level, entry: JSON.parse(values[1]) });
    }])) };
    vm.runInNewContext(fs.readFileSync('scripts/history/core.js', 'utf8'), context);
    return { output, storageCalls, create: scope => context.DeepShareHistory.createDiagnostics(scope, api) };
}
test('diagnostics only print sanitized metadata and never read or write storage', () => {
    const h = harness(), log = h.create('page');
    for (let i = 0; i < 125; i++) log('request.done', { requestId: `trace-${i}`, action: 'history:read', durationMs: i,
        content: 'PRIVATE BODY', fileName: 'PRIVATE FILE', url: 'https://secret.example?token=PRIVATE TOKEN', apiKey: 'PRIVATE KEY' });
    const error = new Error('PRIVATE ERROR: conversation title and API key');
    error.stack = 'Error: PRIVATE ERROR\n at fn (chrome-extension://oljnfjcmboabapboepidmkbmpfkfccck/scripts/history/content.js:42:10)';
    log('request.failed', { requestId: 'trace-failed' }, error);
    const { entry } = h.output.at(-1);
    assert.equal(entry.errorCode, 'OPERATION_FAILED');
    assert.deepEqual(Array.from(entry.frames), ['scripts/history/content.js:42:10']);
    assert.equal(entry.version, '1.9.6');
    assert.doesNotMatch(JSON.stringify(h.output), /PRIVATE|secret\.example/);
    assert.deepEqual(h.storageCalls, []);
});
test('normal progress is debug, import summaries info, slow requests warn and failures error', () => {
    const h = harness(), log = h.create('page');
    for (const event of ['page.ready', 'request.start', 'request.done', 'archive.load.done', 'import.parse.done']) log(event);
    assert.ok(h.output.every(record => record.level === 'debug'));
    log('import.saved', { count: 272 }); assert.equal(h.output.at(-1).level, 'info');
    log('request.waiting'); assert.equal(h.output.at(-1).level, 'warn');
    log('archive.transfer.expired'); assert.equal(h.output.at(-1).level, 'warn');
    log('request.failed', {}, new Error('message channel closed before a response was received'));
    assert.equal(h.output.at(-1).level, 'error'); assert.equal(h.output.at(-1).entry.errorCode, 'CHANNEL_CLOSED');
    log('message.reply.failed', {}, new TypeError('Message exceeded maximum allowed size of 64MiB.'));
    assert.equal(h.output.at(-1).level, 'error'); assert.equal(h.output.at(-1).entry.errorCode, 'MESSAGE_TOO_LARGE');
    log('message.handler.failed', {}, new RangeError('Invalid string length'));
    assert.equal(h.output.at(-1).entry.errorCode, 'STRING_TOO_LARGE');
    assert.equal(h.output.at(-1).entry.errorName, 'RangeError');
    // Higher-level handlers add context in Verbose without duplicating the Error entry.
    log('archive.load.failed', {}, new Error('offline')); assert.equal(h.output.at(-1).level, 'debug');
    assert.deepEqual(h.storageCalls, []);
});
test('unavailable console does not break history operations', () => {
    const log = harness(true).create('worker');
    assert.doesNotThrow(() => log('message.reply.failed', {}, new Error('offline')));
});

test('parser diagnostics distinguish immediate import failures without exposing private messages', () => {
    const H = require('../../scripts/history/core.js');
    for (const [message, code] of [
        ['第 7 个对话没有可识别的消息。', 'EMPTY_CONVERSATION'],
        ['第 7 个对话格式不支持，原对话库未改动。', 'UNSUPPORTED_FORMAT'],
        ['对话分支不完整。', 'MISSING_PARENT'], ['对话分支存在循环。', 'CYCLIC_BRANCH'],
        ['导出包中有重复消息 ID，原对话库未改动。', 'DUPLICATE_MESSAGE'],
        ['导入数据不完整，原历史库未改动。', 'INCOMPLETE_TRANSFER']
    ]) {
        const error = new Error(message); error.errorStage = 'parse';
        const h = harness(); h.create('page')('request.failed', {}, error);
        const entry = h.output[0].entry;
        assert.equal(entry.errorCode, code); assert.equal(entry.errorStage, 'parse');
        if (message.startsWith('第 ')) assert.equal(entry.conversationIndex, 7);
    }
    const h = harness(), error = new Error('PRIVATE BODY');
    Object.assign(error, { errorCode: 'PRIVATE CODE', errorStage: 'PRIVATE STAGE', conversationIndex: 'PRIVATE INDEX', name: 'PRIVATE NAME' });
    h.create('page')('request.failed', {}, error);
    assert.doesNotMatch(JSON.stringify(h.output), /PRIVATE/);
    const details = H.errorDetails(Object.assign(new Error('browser localized error'), { errorCode: 'STORAGE_QUOTA', errorStage: 'storage', name: 'QuotaExceededError' }));
    assert.deepEqual(details, { errorCode: 'STORAGE_QUOTA', errorName: 'QuotaExceededError', errorStage: 'storage' });
});
