// This script handles saving DeepSeek conversations as a DOCX file.
// Supports virtual DOM by scrolling through the conversation to collect all messages.
console.log("saveDeepSeekAsDocx.js loaded");

// Abort controller for cancelling scroll collection in progress
let scrollAbortController = null;

document.addEventListener('deepshare:saveAsDocx', async () => {
    console.log('Save as DOCX clicked');

    const docxBtn = document.getElementById('save-as-docx-btn');
    const imageBtn = document.getElementById('save-as-image-btn');
    const markdownBtn = document.getElementById('save-as-markdown-btn');
    setButtonDisabled(docxBtn, true);
    setButtonDisabled(imageBtn, true);
    setButtonDisabled(markdownBtn, true);

    scrollAbortController = new AbortController();
    const { signal } = scrollAbortController;

    // Listen for the cancel button click
    const cancelBtn = document.querySelector('.fab07e97 .ds-basic-button--outlined, .fab07e97 .ds-button--outlined');
    const onCancel = () => scrollAbortController?.abort();
    if (cancelBtn) {
        cancelBtn.addEventListener('click', onCancel, { once: true });
    }

    let savedClipboard = null;
    try {
        try {
            savedClipboard = await navigator.clipboard.readText();
        } catch (_) { /* clipboard not accessible — nothing to restore later */ }

        const messages = await getSelectedDeepSeekMessages(signal);
        if (messages.length === 0) {
            window.showToastNotification(chrome.i18n?.getMessage('noMessageSelected') || 'Please select at least one message', 'error');
            setButtonDisabled(docxBtn, false);
            setButtonDisabled(imageBtn, false);
            setButtonDisabled(markdownBtn, false);
            return;
        }
        const content = messages.map(m => `**${m.role}**: \n\n${m.content}`).join('\n\n---\n\n');

        const documentTitle = document.querySelector('.afa34042')?.textContent?.trim() || null;

        // Don't pass sourceButton — docxConverter uses a different disable/enable
        // mechanism (disabled attr) that conflicts with ours (aria-disabled + class).
        // Instead, observe when docxConverter removes the 'disabled' attr to know it's done.
        document.dispatchEvent(new CustomEvent('deepshare:convertToDocx', {
            detail: {
                messages: { content: content },
                sourceButton: docxBtn,
                documentTitle
            }
        }));

    } catch (error) {

        if (error.name === 'AbortError') {
            console.log('DOCX export cancelled by user');
        } else {
            console.error('Error getting messages for DOCX conversion:', error);
            if (error.message && error.message.includes('Read permission denied')) {
                showClipboardPermissionError();
            } else {
                window.showToastNotification(`${chrome.i18n?.getMessage('getClipboardError')}: ${error.message}`, 'error');
            }
        }
    } finally {
        if (savedClipboard !== null) {
            try { await navigator.clipboard.writeText(savedClipboard); } catch (_) {}
        }
        setButtonDisabled(docxBtn, false);
        setButtonDisabled(imageBtn, false);
        setButtonDisabled(markdownBtn, false);
        if (cancelBtn) {
            cancelBtn.removeEventListener('click', onCancel);
        }
        scrollAbortController = null;
    }
});

document.addEventListener('deepshare:saveAsMarkdown', async () => {
    console.log('Save as Markdown clicked');

    const docxBtn = document.getElementById('save-as-docx-btn');
    const imageBtn = document.getElementById('save-as-image-btn');
    const markdownBtn = document.getElementById('save-as-markdown-btn');
    setButtonDisabled(docxBtn, true);
    setButtonDisabled(imageBtn, true);
    setButtonDisabled(markdownBtn, true);

    scrollAbortController = new AbortController();
    const { signal } = scrollAbortController;

    const cancelBtn = document.querySelector('.fab07e97 .ds-basic-button--outlined, .fab07e97 .ds-button--outlined');
    const onCancel = () => scrollAbortController?.abort();
    if (cancelBtn) {
        cancelBtn.addEventListener('click', onCancel, { once: true });
    }

    let savedClipboard = null;
    try {
        try {
            savedClipboard = await navigator.clipboard.readText();
        } catch (_) { /* clipboard not accessible — nothing to restore later */ }

        const messages = await getSelectedDeepSeekMessages(signal);
        if (messages.length === 0) {
            window.showToastNotification(chrome.i18n?.getMessage('noMessageSelected') || 'Please select at least one message', 'error');
            return;
        }

        const content = messages.map(message => `**${message.role}**: \n\n${message.content}`).join('\n\n---\n\n');
        const documentTitle = document.querySelector('.afa34042')?.textContent?.trim() || null;
        downloadDeepSeekMarkdown(content, documentTitle);
    } catch (error) {
        if (error.name === 'AbortError') {
            console.log('Markdown export cancelled by user');
        } else {
            console.error('Error getting messages for Markdown export:', error);
            if (error.message && error.message.includes('Read permission denied')) {
                showClipboardPermissionError();
            } else {
                window.showToastNotification(`${chrome.i18n?.getMessage('getClipboardError')}: ${error.message}`, 'error');
            }
        }
    } finally {
        if (savedClipboard !== null) {
            try { await navigator.clipboard.writeText(savedClipboard); } catch (_) {}
        }
        setButtonDisabled(docxBtn, false);
        setButtonDisabled(imageBtn, false);
        setButtonDisabled(markdownBtn, false);
        if (cancelBtn) {
            cancelBtn.removeEventListener('click', onCancel);
        }
        scrollAbortController = null;
    }
});

function downloadDeepSeekMarkdown(content, title) {
    const filename = window.DeepShareUtils.generateFilename(content, {
        title,
        fallbackPrefix: 'deepseek_conversation',
        titleMaxLength: 50,
        contentMaxLength: 15,
        stripMarkdownHeading: true
    }) + '.md';
    const blob = new Blob([content], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
}

function showClipboardPermissionError() {
    window.showToastNotification({
        text: chrome.i18n?.getMessage('clipboardPermissionError') || '保存失败，请打开读取剪接板权限',
        linkText: chrome.i18n?.getMessage('clipboardPermissionHelpLink') || '如何打开',
        linkHref: chrome.i18n?.getMessage('clipboardPermissionHelpUrl') || 'https://docs.deepshare.app/faq/clipboard-permission'
    }, 'error', 8000);
}

function setButtonDisabled(button, disabled) {
    if (!button || !(button instanceof Element)) return;
    if (disabled) {
        button.style.opacity = '0.5';
        button.style.pointerEvents = 'none';
        button.setAttribute('aria-disabled', 'true');
        button.classList.add('ds-atom-button--disabled', 'ds-button--disabled');
    } else {
        button.style.opacity = '';
        button.style.pointerEvents = '';
        button.setAttribute('aria-disabled', 'false');
        button.classList.remove('ds-atom-button--disabled', 'ds-button--disabled');
    }
}

async function getSelectedDeepSeekMessages(signal) {
    const collectedMessages = new Map();
    const virtualList = document.querySelector('.ds-virtual-list-items');
    const scrollContainer = virtualList && findScrollContainer();
    if (scrollContainer) {
        await collectSelectedMessagesViaScroll(scrollContainer, collectedMessages, signal);
    } else {
        await collectVisibleMessages(collectedMessages, signal);
    }
    return Array.from(collectedMessages.values());
}

/**
 * Scrolls through the entire virtual list from top to bottom,
 * collecting selected messages in their on-page order.
 */
async function collectSelectedMessagesViaScroll(scrollContainer, collectedMessages, signal) {
    const originalTop = scrollContainer.scrollTop;
    const scrollNotificationId = window.showToastNotification(
        chrome.i18n?.getMessage('scrollCollecting') || 'Scrolling to collect messages...',
        'loading',
        60000
    );

    try {
        scrollContainer.scrollTo({ top: 0, behavior: 'instant' });
        await waitForDomSettle(120);
        while (true) {
            await collectVisibleMessages(collectedMessages, signal);
            const previousTop = scrollContainer.scrollTop;
            const maxScroll = scrollContainer.scrollHeight - scrollContainer.clientHeight;
            if (previousTop >= maxScroll - 1) break;

            throwIfAborted(signal);
            // Overlap consecutive viewports so a message at the boundary is visited.
            const step = Math.max(1, Math.floor(scrollContainer.clientHeight * 0.8));
            scrollContainer.scrollTo({ top: Math.min(previousTop + step, maxScroll), behavior: 'instant' });
            await waitForDomSettle(120);
            if (scrollContainer.scrollTop <= previousTop) {
                throw new Error('Could not scroll through the DeepSeek conversation');
            }
        }
    } finally {
        scrollContainer.scrollTo({ top: originalTop, behavior: 'instant' });
        window.dismissToastNotification?.(scrollNotificationId);
    }
}

function throwIfAborted(signal) {
    if (signal?.aborted) {
        throw new DOMException('Export cancelled', 'AbortError');
    }
}

async function collectVisibleMessages(collectedMessages, signal) {
    throwIfAborted(signal);
    for (const checkbox of document.querySelectorAll('.d30139ff .ds-checkbox')) {
        if (!checkbox.classList.contains('ds-checkbox--active')) continue;
        const messageDiv = checkbox.closest('._9663006, [class*="_4f9bf79"]');
        if (!messageDiv) continue;

        const key = getVirtualListKey(messageDiv) ?? messageDiv;
        if (collectedMessages.has(key)) continue;
        const isUserMessage = messageDiv.matches('._9663006') || messageDiv.querySelector('.d29f3d7d');
        const content = isUserMessage
            ? getUserTextContent(messageDiv.querySelector('.fbb737a4'))
            : await extractAIMessageContent(messageDiv);
        throwIfAborted(signal);
        if (content) collectedMessages.set(key, { role: isUserMessage ? 'User' : 'Assistant', content });
    }
}

/**
 * Extracts text content from a user message element, handling multi-line and complex structures.
 */
function getUserTextContent(element) {
    if (!element) return null;

    // DeepSeek wraps prompts in collapsible div/span elements. Read the entire
    // rendered prompt so nested text and line breaks survive in both collectors.
    const innerText = element.innerText?.trim();
    return innerText || null;
}

/**
 * Extracts the virtual list item key from a message element.
 */
function getVirtualListKey(element) {
    const selector = 'data-virtual-list-item-key';
    return element.getAttribute(selector) ?? element.closest(`[${selector}]`)?.getAttribute(selector);
}

/**
 * Finds the scrollable container for the conversation.
 */
function findScrollContainer() {
    // Primary: the known container class
    const knownContainer = document.querySelector('.dad65929');
    if (knownContainer && isScrollable(knownContainer)) return knownContainer;

    // Secondary: the virtual list's scrollable parent
    const virtualList = document.querySelector('.ds-virtual-list-items');
    if (virtualList) {
        let parent = virtualList.parentElement;
        while (parent) {
            if (isScrollable(parent)) return parent;
            parent = parent.parentElement;
        }
    }

    // Tertiary: search for any scrollable container with messages
    const firstMessage = document.querySelector('._9663006, ._4f9bf79._43c05b5');
    if (firstMessage) {
        let parent = firstMessage.parentElement;
        while (parent) {
            if (isScrollable(parent)) return parent;
            parent = parent.parentElement;
        }
    }

    return null;
}

function isScrollable(element) {
    const style = getComputedStyle(element);
    const overflowY = style.overflowY;
    return (overflowY === 'auto' || overflowY === 'scroll') && element.scrollHeight > element.clientHeight;
}

/**
 * Extracts AI message content using the copy button for high-quality markdown,
 * or falls back to DOM text extraction.
 */
async function extractAIMessageContent(messageDiv) {
    const answer = findDeepSeekAnswer(messageDiv);
    // DeepSeek's native Markdown omits the URLs behind its search citations.
    if (answer?.querySelector('a .ds-markdown-cite')) return extractContentFromDOM(answer);

    const copyButton = findDeepSeekMessageCopyButton(messageDiv);
    let copyError;

    if (copyButton) {
        try {
            const content = await getContentViaCopyButton(copyButton);
            if (content?.trim()) return content;
        } catch (error) {
            console.error('Copy button extraction failed:', error);
            copyError = error;
        }
    }

    const fallbackContent = extractContentFromDOM(answer);
    if (fallbackContent) {
        return fallbackContent;
    }

    throw copyError || new Error('Could not extract DeepSeek assistant response');
}

function findDeepSeekMessageCopyButton(messageDiv) {
    const buttons = Array.from(messageDiv.querySelectorAll('[role="button"][tabindex], .ds-icon-button[role="button"]'));

    return buttons.find(button => {
        if (button.classList.contains('deepseek-docx-btn')) return false;
        if (button.closest('.ds-markdown, .md-code-block')) return false;
        // DeepSeek now renders the copy icon as a CSS mask instead of an SVG path.
        return !!button.querySelector('.ds-cross-fade .ea97c74a, svg path[d^="M6.149"]');
    }) || null;
}

function findDeepSeekAnswer(messageDiv) {
    // Expanded thinking and search steps also use .ds-markdown.
    return messageDiv.querySelector('.ds-assistant-message-main-content') ||
        messageDiv.querySelector('.ds-markdown:not(.ds-think-content *)');
}

function extractContentFromDOM(answer) {
    if (!answer) return null;
    return formatDeepSeekMarkdown(answer).trim() || answer.innerText?.trim() || null;
}

function formatDeepSeekMarkdown(node) {
    if (node.nodeType === Node.TEXT_NODE) return node.textContent;
    if (node.nodeType !== Node.ELEMENT_NODE) return '';
    if (node.matches('svg, button, [role="button"], [hidden], [aria-hidden="true"]')) return '';

    if (node.matches('.katex, .katex-display')) {
        const latex = node.querySelector('annotation[encoding="application/x-tex"]')?.textContent?.trim();
        if (latex) return node.matches('.katex-display') ? `\n\n$$\n${latex}\n$$\n\n` : `$${latex}$`;
    }
    if (node.matches('.md-code-block')) {
        const pre = node.querySelector('pre');
        if (pre) {
            const language = node.querySelector('.md-code-block-banner span')?.textContent?.trim();
            return formatDeepSeekCodeBlock(pre.textContent, language);
        }
    }

    const children = () => Array.from(node.childNodes, formatDeepSeekMarkdown).join('');
    if (/^H[1-6]$/.test(node.tagName)) {
        return `\n\n${'#'.repeat(Number(node.tagName[1]))} ${children().trim()}\n\n`;
    }

    switch (node.tagName) {
        case 'P': return `\n\n${children().trim()}\n\n`;
        case 'BR': return '\n';
        case 'HR': return '\n\n---\n\n';
        case 'STRONG':
        case 'B': return `**${children()}**`;
        case 'EM':
        case 'I': return `*${children()}*`;
        case 'A': {
            const citation = node.querySelector('.ds-markdown-cite');
            const label = citation && node.getAttribute('aria-label') || children();
            if (!/^https?:\/\//i.test(node.href)) return label;
            return `[${label.replace(/[\[\]]/g, '\\$&')}](<${node.href}>)`;
        }
        case 'UL':
        case 'OL': {
            const items = Array.from(node.children).filter(item => item.tagName === 'LI');
            const start = node.tagName === 'OL' ? node.start : 0;
            const lines = items.map((item, index) => {
                const marker = node.tagName === 'OL' ? `${start + index}. ` : '- ';
                const [first, ...rest] = formatDeepSeekMarkdown(item).trim().split('\n');
                return [marker + first, ...rest.map(line => line && ' '.repeat(marker.length) + line)].join('\n');
            });
            return `\n\n${lines.join('\n')}\n\n`;
        }
        case 'BLOCKQUOTE': {
            const quoted = children().trim().split('\n').map(line => `> ${line}`).join('\n');
            return `\n\n${quoted}\n\n`;
        }
        case 'CODE': return '`' + node.textContent + '`';
        case 'PRE': return formatDeepSeekCodeBlock(node.textContent);
        case 'TABLE': return formatDeepSeekTable(node);
        case 'IMG': return node.alt;
        default: return children();
    }
}

function formatDeepSeekCodeBlock(code, language = '') {
    const fenceLength = (code.match(/`+/g) || []).reduce((longest, run) => Math.max(longest, run.length + 1), 3);
    const fence = '`'.repeat(fenceLength);
    const info = /^[\w.+#-]+$/.test(language) ? language : '';
    return `\n\n${fence}${info}\n${code.replace(/\r?\n$/, '')}\n${fence}\n\n`;
}

function formatDeepSeekTable(table) {
    const rows = Array.from(table.rows, row => Array.from(row.cells, cell =>
        formatDeepSeekMarkdown(cell).trim().replace(/\|/g, '\\|').replace(/\n+/g, '<br>')
    ));
    if (!rows.length) return '';

    const columns = rows.reduce((max, row) => Math.max(max, row.length), 0);
    if (!columns) return '';
    rows.splice(1, 0, Array(columns).fill('---'));
    const lines = rows.map(row => {
        const cells = [...row, ...Array(columns - row.length).fill('')];
        return `| ${cells.join(' | ')} |`;
    });
    return `\n\n${lines.join('\n')}\n\n`;
}

async function getContentViaCopyButton(copyButton) {
    const previousContent = await navigator.clipboard.readText();
    copyButton.click();
    await waitForDomSettle(300);
    const copiedContent = await navigator.clipboard.readText();

    // The copy action can leave the clipboard untouched in share selection mode.
    return copiedContent === previousContent ? null : copiedContent;
}

function waitForDomSettle(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}
