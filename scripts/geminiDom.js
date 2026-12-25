/** Shared DOM fallbacks for Gemini pages without Angular message and menu components. */
window.DeepShareGeminiDom = (() => {
    'use strict';

    const turnSelector = [
        '[data-message-author-role="user"]', '[data-message-author-role="assistant"]', '[data-message-author-role="model"]',
        'article[data-author="user"]', 'article[data-author="assistant"]', 'article[data-author="model"]',
        'article[data-turn="user"]', 'article[data-turn="assistant"]', 'article[data-turn="model"]'
    ].join(',');
    const headingSelector = 'h1,h2,h3,h4,h5,h6,[role="heading"]';
    // 新版在聊天区外层使用 data-test-id，气泡和操作按钮使用 data-testid。
    const byTestId = (...ids) => ids.map(id => `[data-testid="${id}"], [data-test-id="${id}"]`).join(', ');
    const promptSelector = byTestId('user-prompt-content');
    const answerSelector = '[data-model-response-turn-id]';
    const questionSection = 'section[data-test-id="user-query"], section[data-test-id="user-prompt"]';
    const responseSection = 'section[data-test-id="model-response"]';
    const sectionSelector = questionSection + ', ' + responseSection;
    const chatSelector = byTestId('chat-container');
    const roleLabel = /^(你说|你說|You said|Gemini\s*(?:说|說|said))(?=$|[\s：:])/i;

    function headingRole(heading) {
        const match = heading.textContent.trim().match(roleLabel);
        if (!match) return null;
        return /^Gemini/i.test(match[1]) ? 'assistant' : 'user';
    }

    function findTurns() {
        const chat = document.querySelector(chatSelector);
        const root = chat || document;
        if (chat) {
            // 回答正文和 role=toolbar 是兄弟节点，选择框挂在整条消息上。
            // 同一轮可能包含两个 section，不能直接把一整轮当作一条回答。
            const messages = new Set();
            const markers = [sectionSelector, promptSelector, answerSelector].join(',');
            for (const marker of chat.querySelectorAll(markers)) {
                if (marker.closest('nav, header, [role="menu"], [hidden], [aria-hidden="true"]') ||
                    marker.parentElement.closest(markers)) continue;
                const role = marker.matches(questionSection + ', ' + promptSelector) ? 'user' : 'assistant';
                const section = marker.closest('section');
                const turn = section && chat.contains(section) && (section === marker ||
                    section.querySelectorAll(markers).length === 1) ? section : marker;
                if (turn.dataset.deepshareRole !== role) turn.dataset.deepshareRole = role;
                messages.add(turn);
            }
            if (messages.size) return Array.from(messages);
        }
        const turns = Array.from(root.querySelectorAll(turnSelector))
            .filter(el => !el.parentElement.closest(turnSelector));
        if (turns.length) {
            for (const turn of turns) {
                const { messageAuthorRole, author, turn: type } = turn.dataset;
                turn.dataset.deepshareRole = (messageAuthorRole || author || type) === 'user' ? 'user' : 'assistant';
            }
            return turns;
        }

        // 以说话人标题为边界，不根据整段正文是否包含“你说”来猜角色。
        const headings = Array.from(root.querySelectorAll(headingSelector))
            .filter(h => !h.closest('nav, header, [role="menu"], pre, code, bard-sidenav') && headingRole(h));
        const counts = new Map();
        for (const heading of headings) {
            for (let el = heading.parentElement; el && el !== root && el !== document.body; el = el.parentElement) {
                counts.set(el, (counts.get(el) || 0) + 1);
            }
        }
        for (const heading of headings) {
            let turn = heading;
            while (counts.get(turn.parentElement) === 1) {
                turn = turn.parentElement;
                if (turn.matches('section, article, [role="listitem"]')) break;
            }
            if (turn === heading) continue;
            turn.dataset.deepshareRole = headingRole(heading);
            turns.push(turn);
        }
        return turns;
    }

    // Gemini 把同一份 JSON 拆在多个 script 中，有时最后一个分片仅包含右方括号。
    // 只读取已随页面加载的对话数据，不执行脚本，也不根据消息在页面里的顺序配对。
    function readMarkdownIndex() {
        const chunks = new Map();
        const index = new Map();
        const routeId = window.location.pathname.match(/\/app\/([^/]+)/)?.[1];
        for (const script of document.querySelectorAll('script[type="application/json"][data-bg3-relay-preload]')) {
            let events;
            try {
                events = JSON.parse(script.textContent)?.events;
            } catch {
                continue;
            }
            if (!Array.isArray(events)) continue;
            for (const event of events) {
                if (!event?.id || event.kind !== 'chunk' || typeof event.chunk !== 'string') continue;
                if (!chunks.has(event.id)) chunks.set(event.id, []);
                chunks.get(event.id).push(event.chunk);
            }
        }

        for (const parts of chunks.values()) {
            const json = parts.join('');
            if (!json.includes('conversationTurns')) continue;
            let records;
            try {
                records = JSON.parse(json);
            } catch {
                continue; // 新分片尚未到齐时走页面正文
            }
            for (const record of Array.isArray(records) ? records : [records]) {
                const edges = record?.data?.viewer?.conversationTurns?.edges;
                if (!Array.isArray(edges)) continue;
                for (const edge of edges) {
                    const { currentTurnIdentifiers, response } = edge?.node || {};
                    const { requestId, conversationId } = currentTurnIdentifiers || {};
                    if (!requestId || !response) continue;
                    if (routeId && conversationId && String(conversationId).replace(/^c_/, '') !== routeId) continue;
                    const { selectedResponseId, modelResponses } = response;
                    const selected = selectedResponseId && Array.isArray(modelResponses) &&
                        modelResponses.find(item => item?.responseId === selectedResponseId);
                    const text = selected?.textResponse?.text;
                    const complete = !response.responseFailed && !response.responseAborted && response.finalResponse !== false &&
                        selected?.completeness?.state === 'STATE_COMPLETE' && typeof text === 'string' && text.trim();
                    // 同一轮存在冲突版本或没有明确选中的完整回答时，宁可使用当前可见的正文。
                    const previous = index.get(requestId);
                    if (!complete || (index.has(requestId) && (previous?.id !== selectedResponseId || previous.text !== text))) {
                        index.set(requestId, null);
                    } else {
                        index.set(requestId, { id: selectedResponseId, text });
                    }
                }
            }
        }
        return index;
    }

    // 重新生成后 requestId 可能不变，预加载内容却仍是旧回答。校验当前可见的正文片段。
    function matchesRenderedAnswer(body, markdown) {
        const normalize = text => text.normalize('NFKC').replace(/[^\p{L}\p{N}]/gu, '');
        const source = normalize(markdown);
        const walker = document.createTreeWalker(body, NodeFilter.SHOW_TEXT);
        let cursor = 0;
        while (walker.nextNode()) {
            const node = walker.currentNode;
            if (!node.parentElement.closest('p, h1, h2, h3, h4, h5, h6, pre, li, th, td') ||
                node.parentElement.closest('button, [hidden], [aria-hidden="true"], [data-hide-from-message-actions], .math-inline, .math-block, .katex, [data-testid="code-block-header-shell"]')) continue;
            const fragment = normalize(node.textContent);
            if (!fragment) continue;
            const at = source.indexOf(fragment, cursor);
            if (at < 0) return false;
            cursor = at + fragment.length;
        }
        return true;
    }

    // 索引仅在一次导出中共享。下一次点击会重新读取，避免换对话、切换分支后沿用旧数据。
    function createTurnReader() {
        let index;
        return (turn, role) => {
            if (role === 'assistant') {
                const body = turn.matches?.(answerSelector) ? turn : turn.querySelector(answerSelector);
                const id = body?.dataset.modelResponseTurnId;
                const status = body?.closest('section')?.dataset.turnStatus;
                if (id && (!status || status === 'settled')) {
                    index ??= readMarkdownIndex();
                    const raw = index.get(id)?.text;
                    if (raw && matchesRenderedAnswer(body, raw)) return raw;
                }
            }
            const classic = role === 'user' ? turn.querySelector('.query-text') :
                turn.querySelector('.model-response-text message-content') || turn.querySelector('message-content');
            return classic ? window.extractGeminiContentWithFormulas(classic) : extractRenderedTurn(turn, role);
        };
    }

    function extractTurn(turn, role) {
        return createTurnReader()(turn, role);
    }

    function extractRenderedTurn(turn, role) {
        const selector = role === 'user' ? promptSelector : answerSelector;
        const content = turn.matches(selector) ? turn : turn.querySelector(selector);
        const clone = (content || turn).cloneNode(true);
        const heading = !content ? Array.from(clone.querySelectorAll(headingSelector)).find(h => headingRole(h) === role) : null;
        const prompt = heading?.textContent.trim().replace(roleLabel, '').replace(/^[：:\s]+/, '');
        heading?.remove();
        // 新版在 li 内另画序号，Markdown 列表会自行生成序号。
        clone.querySelectorAll('li > [data-hide-from-message-actions]').forEach(el => {
            if (/^\d+[.)]$/.test(el.textContent.trim())) el.remove();
        });
        // 新版代码块的语言和操作栏在 pre 外。保留源码，避免把工具栏、预览和语言名重复写进正文。
        for (const block of clone.querySelectorAll('[data-testid="code-block"], [data-testid="mermaid-code-block"]')) {
            const pre = block.querySelector('pre');
            if (!pre) continue;
            const label = block.querySelector('[data-testid="code-block-header-label"], [data-suppress-highlight-to-ask] > span');
            const language = label?.textContent.trim().toLowerCase();
            const code = pre.querySelector('code');
            if (code && !code.matches('[class*="language-"]') && /^[\w+#.-]{1,32}$/.test(language || '')) {
                code.classList.add('language-' + language);
            }
            block.replaceWith(pre);
        }
        clone.querySelectorAll('[data-testid="code-block-header-shell"]').forEach(el => el.remove());
        clone.querySelectorAll('button, [role="button"], [role="toolbar"], svg, menu, [role="menu"], textarea, input, .gemini-message-checkbox-wrapper, .deepshare-gemini-docx-btn, [aria-hidden="true"], [hidden]').forEach(el => el.remove());
        const text = window.extractGeminiContentWithFormulas(clone).trim();
        return text || (role === 'user' ? prompt : '') || '';
    }

    // data-test-id 有时位于菜单项内部的图标或文字上。
    function menuItem(anchor, menu) {
        const item = anchor.closest('[role="menuitem"]') || anchor.closest('button');
        return item && menu.contains(item) ? item : anchor;
    }

    function createIcon(format) {
        const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        svg.setAttribute('viewBox', '0 0 24 24');
        svg.setAttribute('aria-hidden', 'true');
        svg.setAttribute('fill', 'none');
        svg.setAttribute('stroke', 'currentColor');
        svg.setAttribute('stroke-width', '1.7');
        svg.setAttribute('stroke-linejoin', 'round');
        const path = document.createElementNS(svg.namespaceURI, 'path');
        path.setAttribute('d', format === 'word'
            ? 'M5 2h10l4 4v16H5z M14 2v5h5 M8 10l2 7 2-5 2 5 2-7'
            : 'M2 5h20v14H2z M5 16V9l3 4 3-4v7 M16.5 8v8 M13.5 13l3 3 3-3');
        svg.appendChild(path);
        return svg;
    }

    // 新版菜单的图标和文字可能各有多层容器。按真实位置对齐，不依赖混淆类名，
    // 也不复制原生菜单项的操作属性、链接和状态。
    function matchMenuRow(button, row) {
        const box = row.getBoundingClientRect();
        if (!box.width || !box.height) return;
        const style = getComputedStyle(row);
        // 新版使用字体图标，图标节点的文本（例如 docs）不是菜单标题。
        const icon = row.querySelector('svg, img, mat-icon, [role="img"], span[style*="font-variation-settings"]') ||
            Array.from(row.querySelectorAll('span')).find(el => !el.childElementCount && /^(docs|gmail)$/i.test(el.textContent.trim()));
        const walker = document.createTreeWalker(row, NodeFilter.SHOW_TEXT);
        let text;
        while ((text = walker.nextNode())) {
            if (text.textContent.trim() && !icon?.contains(text) && !text.parentElement.closest('[aria-hidden="true"]')) break;
        }
        const font = text ? getComputedStyle(text.parentElement) : style;
        Object.assign(button.style, {
            fontFamily: font.fontFamily,
            fontSize: font.fontSize,
            fontWeight: font.fontWeight,
            lineHeight: font.lineHeight,
            letterSpacing: font.letterSpacing,
            color: font.color,
            borderRadius: style.borderRadius,
            direction: style.direction,
            paddingInlineEnd: style.paddingInlineEnd
        });
        if (row.offsetHeight >= 28 && row.offsetHeight <= 64) {
            button.style.minHeight = row.offsetHeight + 'px';
        }

        // 弹出动画可能正在缩放整个菜单，用布局宽度还原 CSS 像素。
        const scale = row.offsetWidth / box.width;
        const start = rect => (style.direction === 'rtl' ? box.right - rect.right : rect.left - box.left) * scale;
        const iconBox = icon?.getBoundingClientRect();
        let size = 16;
        let inset = parseFloat(style.paddingInlineStart) || 8;
        if (iconBox?.width && iconBox.width * scale <= 32) {
            size = iconBox.width * scale;
            inset = start(iconBox);
            button.querySelector('svg').style.color = getComputedStyle(icon).color;
        }
        if (text) {
            const range = document.createRange();
            range.selectNodeContents(text);
            const bounds = range.getBoundingClientRect();
            const labelStart = start(bounds);
            if (bounds.width && labelStart >= size + 4 && labelStart < box.width * scale / 2) {
                if (!iconBox?.width) inset = Math.max(0, labelStart - size - 8);
                const gap = labelStart - inset - size;
                if (gap >= 0 && gap < 40) button.style.gap = gap + 'px';
            }
        }
        button.style.paddingInlineStart = Math.max(0, inset) + 'px';
        button.style.setProperty('--ds-menu-icon-size', size + 'px');
    }

    function createMenuButton(row, label, className, format) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = className + ' deepshare-gemini-menu-item deepshare-gemini-plain-item';
        button.setAttribute('role', 'menuitem');
        button.setAttribute('aria-label', label);
        button.dataset.testId = format + '-export-button';
        const caption = document.createElement('span');
        caption.textContent = label;
        button.append(createIcon(format), caption);
        matchMenuRow(button, row);
        return button;
    }

    function dismissMenu(menu) {
        menu.dispatchEvent(new KeyboardEvent('keydown', {
            key: 'Escape', code: 'Escape', bubbles: true, cancelable: true
        }));
    }

    return { byTestId, chatSelector, responseSection, findTurns, createTurnReader, extractTurn, menuItem, createIcon, createMenuButton, dismissMenu };
})();
