const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const extractor = fs.readFileSync('scripts/extractGeminiContent.js', 'utf8');
const geminiDom = fs.readFileSync('scripts/geminiDom.js', 'utf8');
const menu = fs.readFileSync('scripts/injectGeminiExportMenu.js', 'utf8');

function element(tagName, classes, children, attrs = {}) {
    return {
        tagName, nodeType: 1, style: {},
        classList: { contains: name => classes.split(' ').includes(name) },
        getAttribute: name => attrs[name] ?? null,
        childNodes: children.map(child => typeof child === 'string' ? { nodeType: 3, textContent: child } : child)
    };
}

function turn(role, children, checked = true) {
    const user = role === 'user';
    const container = element(user ? 'DIV' : 'MESSAGE-CONTENT', user ? 'query-text' : '', children);
    return {
        tagName: user ? 'USER-QUERY' : 'MODEL-RESPONSE',
        querySelector(selector) {
            if (selector === '.gemini-message-checkbox') return { checked };
            if (user ? selector === '.query-text' : selector === 'message-content') return container;
            return null;
        }
    };
}

// Exercise the actual confirmation handler, stopping at the DOCX converter event.
async function exportSelected(turns, includeGeminiChatLink = false) {
    const result = {};
    const confirm = { addEventListener(type, fn) { this.click = fn; } };
    const bar = {
        classList: { add() {}, remove() {} }, remove() {},
        querySelector: selector => selector === '.confirm-export' ? confirm : { addEventListener() {} }
    };
    const context = vm.createContext({
        Node: { ELEMENT_NODE: 1, TEXT_NODE: 3 },
        MutationObserver: class { observe() {} },
        CustomEvent: class { constructor(type, { detail }) { this.type = type; this.detail = detail; } },
        requestAnimationFrame() {},
        chrome: {
            i18n: { getMessage: key => key },
            storage: { sync: { get: async () => ({ includeGeminiChatLink }) } }
        },
        window: {
            location: { href: 'https://gemini.google.com/app/test', pathname: '/app/test' },
            showToastNotification: key => { result.error = key; }
        },
        document: {
            title: 'Test - Google Gemini', body: { dataset: {}, classList: { remove() {} } },
            addEventListener() {},
            querySelector: selector => selector === '.gemini-selection-bar' ? bar : null,
            querySelectorAll: selector => selector === 'user-query, model-response' ? turns : [],
            dispatchEvent(event) {
                assert.equal(event.type, 'deepshare:convertToDocx');
                result.content = event.detail.messages.content;
            }
        }
    });
    vm.runInContext(extractor, context);
    vm.runInContext(geminiDom, context);
    vm.runInContext(menu.replace(/\}\)\(\);\s*$/, "selectedFormat = 'docx'; transitionSelectionBarToActive(); })();"), context);
    await confirm.click({ target: confirm });
    return result;
}

const hidden = { 'aria-hidden': 'true' };
const prompt = turn('user', [
    element('H5', 'cdk-visually-hidden screen-reader-user-query-label', ['你说 第一行 第二行']),
    element('P', 'query-text-line', ['第一行', element('SPAN', '', ['装饰'], hidden)], hidden),
    element('P', 'query-text-line', ['第二行'], hidden)
]);

test('exports visible Gemini prompt lines once, in order, without accessibility labels', async () => {
    const result = await exportSelected([prompt, turn('assistant', ['回答'])]);
    assert.equal(result.content, '# Test\n\n**roleUser**\n\n第一行\n\n第二行\n\n**roleAssistant**\n\n回答\n\n---');
});

test('accepts a single question or a one-character reply, excluding unchecked turns', async () => {
    for (const message of [turn('user', [element('P', 'query-text-line', ['5'], hidden)]),
        turn('user', [element('P', '', ['5'])]), turn('assistant', ['5'])]) {
        const result = await exportSelected([turn('assistant', ['忽略'], false), message]);
        assert.equal(result.content, '# Test\n\n5');
    }
});

test('title, role labels, hidden content and optional source link cannot make an empty selection valid', async () => {
    const empty = turn('assistant', [element('SPAN', '', ['隐藏'], hidden)]);
    for (const turns of [[], [empty], [turn('user', ['  ']), empty], [turn('assistant', ['5'], false)]]) {
        assert.deepEqual(await exportSelected(turns, true), { error: 'noMessageSelected' });
    }
});

test('attaches checkboxes to late turns without resetting or expanding a partial selection', () => {
    const turns = [];
    const confirm = {};
    let onChange;
    const document = {
        addEventListener() {},
        createElement: () => ({}),
        querySelector(selector) {
            if (selector === '.gemini-selection-bar.is-active') return true;
            if (selector === '.gemini-selection-bar') {
                return { querySelector: key => key === '.confirm-export' ? confirm : null };
            }
            if (selector === '.gemini-message-checkbox:not(:checked)') return turns.find(t => t.box && !t.box.checked);
            if (selector.includes(':not(.deepshare-gemini-turn)')) return turns.find(t => !t.box);
            return null;
        },
        querySelectorAll(selector) {
            if (selector === 'user-query, model-response') return turns;
            if (selector === '.gemini-message-checkbox') return turns.map(t => t.box);
            return [];
        }
    };
    function addTurn(tagName) {
        turns.push({
            tagName, classList: { add() {}, toggle() {} }, addEventListener() {},
            querySelector() { return this.box; },
            prepend(wrapper) { this.box = { checked: /\bchecked\b/.test(wrapper.innerHTML) }; }
        });
        onChange();
    }
    vm.runInNewContext(geminiDom + '\n' + menu.replace(/\}\)\(\);\s*$/, 'isSelectionMode = true; })();'), {
        document, window: { location: { href: '/app/test', pathname: '/app/test' } },
        MutationObserver: class {
            constructor(fn) { this.fn = fn; }
            observe(target) { if (target === document) onChange = this.fn; }
        }
    });

    addTurn('USER-QUERY');
    assert.equal(confirm.disabled, false);
    assert.equal(turns[0].box.checked, true);
    turns[0].box.checked = false;
    addTurn('MODEL-RESPONSE');
    assert.deepEqual(turns.map(t => t.box.checked), [false, false]);
    assert.equal(confirm.disabled, true);
});

test('share page adds one pair of Canvas buttons and forwards both actions only on /share/', async () => {
    const script = fs.readFileSync('scripts/injectGeminiShareExportButtons.js', 'utf8');
    const calls = [];
    const groups = [];
    const container = { querySelector: () => groups[0] };
    const native = {
        closest: selector => selector === '.action-buttons' && container,
        insertAdjacentElement(pos, group) {
            assert.equal(pos, 'beforebegin');
            groups.push(group);
        }
    };
    const location = new URL('https://gemini.google.com/app/test');
    let observe;
    vm.runInNewContext(script, {
        location,
        window: { DeepShareGeminiCanvasExport: {
            exportWord: async button => calls.push(['word', button.disabled]),
            exportMarkdown: async () => calls.push(['md'])
        } },
        chrome: { i18n: { getMessage: key => key } },
        MutationObserver: class { constructor(fn) { observe = fn; } observe() {} },
        setTimeout: fn => fn(),
        document: {
            body: {},
            querySelector: selector => selector.includes('copy-canvas-button') && native,
            createElement: () => ({
                style: {}, setAttribute() {},
                append(...buttons) { this.buttons = buttons; },
                addEventListener(name, handler) { this[name] = handler; }
            })
        }
    });
    assert.equal(groups.length, 0);
    location.pathname = '/share/test';
    observe();
    observe();
    assert.equal(groups.length, 1);
    for (const button of groups[0].buttons) {
        await button.click({ currentTarget: button, stopPropagation() {}, preventDefault() {} });
        assert.equal(button.disabled, false);
    }
    assert.deepEqual(calls, [['word', true], ['md']]);
});
