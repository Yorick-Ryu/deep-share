const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const source = fs.readFileSync('scripts/saveDeepSeekAsDocx.js', 'utf8');

function setup(prompt) {
    const messages = [
        {
            matches: () => true,
            querySelector: selector => selector === '.fbb737a4' ? prompt : null,
            getAttribute: () => '1'
        },
        {
            matches: () => false,
            querySelector: () => null,
            getAttribute: () => '2'
        }
    ];
    const checkboxes = messages.map(message => ({
        classList: { contains: () => true },
        closest: () => message
    }));
    const context = vm.createContext({
        console: { log() {} },
        Node: { TEXT_NODE: 3 },
        document: {
            addEventListener() {},
            querySelector: () => null,
            querySelectorAll: selector => selector === '.d30139ff .ds-checkbox' ? checkboxes : messages
        }
    });
    vm.runInContext(source, context);
    // Isolate prompt collection from the unrelated clipboard-based AI extractor.
    vm.runInContext('extractAIMessageContent = async () => "Assistant response"', context);
    return context;
}

for (const [name, prompt, expected] of [
    ['nested collapsible prompt', {
        childNodes: [{ nodeType: 1, textContent: '2 099 ₽  是多少人民币' }],
        innerText: '2 099 ₽  是多少人民币'
    }, '2 099 ₽  是多少人民币'],
    ['mixed direct and nested text with multiple lines', {
        childNodes: [
            { nodeType: 3, textContent: '第一行' },
            { nodeType: 1, textContent: '第二行' },
            { nodeType: 3, textContent: '第三行' }
        ],
        innerText: '第一行\n第二行\n\n第三行'
    }, '第一行\n第二行\n\n第三行'],
    ['legacy direct text', {
        childNodes: [{ nodeType: 3, textContent: '  原有输入  ' }],
        innerText: '  原有输入  '
    }, '原有输入'],
    ['empty prompt', { childNodes: [], innerText: '  ' }, null],
    ['missing prompt', null, null]
]) {
    test(`both collection paths preserve ${name} and message order`, async () => {
        const context = setup(prompt);
        const expectedMessages = [
            ...(expected ? [{ role: 'User', content: expected }] : []),
            { role: 'Assistant', content: 'Assistant response' }
        ];
        const selected = await vm.runInContext('getSelectedDeepSeekMessages()', context);
        assert.deepEqual(JSON.parse(JSON.stringify(selected)), expectedMessages);

        const scrolled = await vm.runInContext(`(async () => {
            const collected = new Map();
            await collectVisibleMessages(collected);
            await collectVisibleMessages(collected);
            return Array.from(collected.values());
        })()`, context);
        assert.deepEqual(JSON.parse(JSON.stringify(scrolled)), expectedMessages);
    });
}

test('collects offscreen selections in conversation order and restores the scroll position', async () => {
    const checkbox = (key, content, selected) => {
        const isUser = key.startsWith('-');
        const message = {
            matches: () => isUser,
            querySelector: selector => selector === '.fbb737a4' ? { innerText: content } : null,
            getAttribute: () => key,
            content
        };
        return { classList: { contains: () => selected }, closest: () => message };
    };
    const first = [checkbox('-2', 'First question', true), checkbox('2', 'First answer', true)];
    const middle = [checkbox('-4', 'Unchecked question', false), checkbox('4', 'Unchecked answer', false)];
    const last = [checkbox('-6', 'Final question', false), checkbox('6', 'Final answer', true)];
    const scrollSteps = [];
    const scroll = {
        scrollHeight: 260,
        clientHeight: 100,
        scrollTop: 160,
        scrollTo({ top }) {
            this.scrollTop = top;
            scrollSteps.push(top);
        }
    };
    const context = vm.createContext({
        console: { log() {} },
        chrome: {},
        window: { showToastNotification() {}, dismissToastNotification() {} },
        setTimeout: callback => callback(),
        getComputedStyle: () => ({ overflowY: 'auto' }),
        document: {
            addEventListener() {},
            querySelector: selector => selector === '.ds-virtual-list-items' ? { parentElement: scroll } : null,
            querySelectorAll: () => ({ 0: first, 80: [...first.slice(-1), ...middle], 160: [...middle.slice(-1), ...last] })[scroll.scrollTop]
        }
    });
    vm.runInContext(source, context);
    const selected = await vm.runInContext(`
        extractAIMessageContent = async message => message.content;
        getSelectedDeepSeekMessages();
    `, context);
    assert.deepEqual(JSON.parse(JSON.stringify(selected)), [
        { role: 'User', content: 'First question' },
        { role: 'Assistant', content: 'First answer' },
        { role: 'Assistant', content: 'Final answer' }
    ]);
    assert.deepEqual(scrollSteps, [0, 80, 160, 160]);
});

function extractAssistant({ blocks, icon, copyContent, copyError }) {
    const copyButton = {
        classList: { contains: () => false },
        closest: () => null,
        querySelector: selector => selector.includes(icon)
    };
    const message = {
        querySelectorAll: () => icon ? [copyButton] : [],
        querySelector(selector) {
            let block;
            if (selector === '.ds-assistant-message-main-content') {
                block = blocks.find(block => block.isMain);
            } else if (selector === '.ds-markdown:not(.ds-think-content *)') {
                block = blocks.find(block => !block.isThinking);
            } else {
                block = blocks[0];
            }
            return block && { querySelector: () => null, ...block };
        }
    };
    const context = vm.createContext({
        message,
        Node: { TEXT_NODE: 3, ELEMENT_NODE: 1 },
        console: { log() {}, error() {} },
        document: { addEventListener() {} },
        readCopy: async button => {
            assert.strictEqual(button, copyButton);
            if (copyError) throw copyError;
            return copyContent;
        }
    });
    vm.runInContext(source, context);
    return vm.runInContext('getContentViaCopyButton = readCopy; extractAIMessageContent(message)', context);
}

const searchAnswerBlocks = [
    { isThinking: true, innerText: '思考过程' },
    { isThinking: true, innerText: '搜索过程' },
    { isMain: true, innerText: '正式回答\n\n期中备考组合建议' }
];

test('uses native Markdown with the current copy icon and the legacy SVG icon', async () => {
    for (const icon of ['.ea97c74a', 'path[d^="M6.149"]']) {
        const copyContent = '正式回答\n\n### 期中备考组合建议';
        assert.equal(await extractAssistant({ blocks: searchAnswerBlocks, icon, copyContent }), copyContent);
    }
});

test('uses the full answer when copy is unavailable, blank or fails', async () => {
    for (const options of [{}, { copyContent: ' ', icon: '.ea97c74a' }, {
        copyError: new Error('Read permission denied'), icon: '.ea97c74a'
    }]) {
        assert.equal(await extractAssistant({ blocks: searchAnswerBlocks, ...options }), searchAnswerBlocks[2].innerText);
    }
});

test('finds a legacy answer outside thinking and never exports thinking alone', async () => {
    const thinking = searchAnswerBlocks[0];
    const answer = { innerText: '旧版正文' };
    assert.equal(await extractAssistant({ blocks: [thinking, answer] }), answer.innerText);
    await assert.rejects(extractAssistant({ blocks: [thinking] }), /Could not extract DeepSeek assistant response/);
});

test('ignores clipboard content left behind when the native copy action does not write', async () => {
    const previousContent = 'previous clipboard entry';
    let clipboard = previousContent;
    const context = vm.createContext({
        console: { log() {} },
        document: { addEventListener() {} },
        navigator: { clipboard: { readText: async () => clipboard } },
        untouchedCopyButton: { click() {} },
        workingCopyButton: { click() { clipboard = 'new assistant answer'; } },
        setTimeout: callback => callback()
    });
    vm.runInContext(source, context);

    assert.equal(await vm.runInContext('getContentViaCopyButton(untouchedCopyButton)', context), null);
    assert.equal(await vm.runInContext('getContentViaCopyButton(workingCopyButton)', context), 'new assistant answer');
});

function element(tagName, ...children) {
    return {
        nodeType: 1,
        tagName,
        matches: () => false,
        children: children.filter(child => typeof child !== 'string'),
        childNodes: children.map(child => typeof child === 'string' ? { nodeType: 3, textContent: child } : child)
    };
}

test('keeps headings, lists and clickable search citations from the rendered answer', async () => {
    const citation = {
        ...element('A', '-16'),
        href: 'https://example.com/course',
        querySelector: () => ({}),
        getAttribute: () => '16'
    };
    const answer = {
        ...element('DIV',
            element('H3', '期中备考组合建议'),
            element('UL', element('LI', element('P', element('STRONG', '课程'), ' ', citation))),
            { ...element('OL', element('LI', element('P', '复习教材'))), start: 3 }),
        isMain: true,
        querySelector: () => citation
    };
    const markdown = await extractAssistant({
        blocks: [searchAnswerBlocks[0], answer], icon: '.ea97c74a', copyContent: 'Native text without URLs'
    });
    assert.deepEqual(markdown.split('\n').filter(Boolean), [
        '### 期中备考组合建议',
        '- **课程** [16](<https://example.com/course>)',
        '3. 复习教材'
    ]);
});

test('restores LaTeX, the code language and table columns from the rendered answer', async () => {
    const math = (latex, display = false) => ({
        ...element('SPAN', 'duplicated visual math'),
        matches: selector => selector === '.katex, .katex-display' || (display && selector === '.katex-display'),
        querySelector: selector => selector === 'annotation[encoding="application/x-tex"]' ? { textContent: latex } : null
    });
    const code = {
        ...element('DIV', 'python复制下载'),
        matches: selector => selector === '.md-code-block',
        querySelector: selector => ({
            'pre': { textContent: 'print("```")\n' },
            '.md-code-block-banner span': { textContent: 'python' }
        })[selector]
    };
    const table = {
        ...element('TABLE'),
        rows: [
            { cells: [element('TH', '书名'), element('TH', '页数')] },
            { cells: [element('TD', '甲|乙'), element('TD', '10')] }
        ]
    };
    const answer = {
        ...element('DIV', element('P', '求解 ', math('x^2=1')), math('x=\\pm 1', true), code, table),
        isMain: true
    };
    const markdown = await extractAssistant({ blocks: [answer] });
    assert.match(markdown, /求解 \$x\^2=1\$/);
    assert.ok(markdown.includes('$$\nx=\\pm 1\n$$'));
    assert.ok(markdown.includes('````python\nprint("```")\n````'));
    assert.ok(markdown.includes('| 书名 | 页数 |\n| --- | --- |\n| 甲\\|乙 | 10 |'));
    assert.doesNotMatch(markdown, /duplicated visual math|复制下载/);
});
