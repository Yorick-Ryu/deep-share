/**
 * DeepShare Gemini Export Menu Injector
 * Injects "Export to Markdown" and "Export to Word" in the conversation actions menu
 */
(function () {
    'use strict';
    console.debug('DeepShare: Initializing Gemini full conversation export menu');

    // State to track if the last clicked menu button was in the main header (not sidebar)
    let sidebarMenuActive = false;
    let headerMenuButtonTestId = '';
    let lastHeaderMenuClickAt = 0;
    const { byTestId, chatSelector, responseSection } = window.DeepShareGeminiDom;
    const nativeDocs = byTestId('export-to-docs-button');
    const deleteAction = byTestId('delete-button');

    const conversationActionsTriggerSelector = [
        byTestId('conversation-actions-menu-icon-button'),
        '[data-test-id="actions-menu-button"]',
        '[data-test-id="share-and-export-menu-button"]',
        'conversation-actions-icon',
        'conversation-actions-icon [gemmenutrigger]',
        'conversation-actions-icon [arialabel*="对话操作菜单"]',
        'conversation-actions-icon button[aria-label*="对话操作菜单"]'
    ].join(',');
    const conversationPinActionSelector = '[data-test-id="pin-button"], [data-test-id="unpin-button"]';

    document.addEventListener('click', (e) => {
        const menuBtn = e.target.closest(conversationActionsTriggerSelector);
        clearHeaderMenuState();
        // 侧栏菜单也可能挂载到 body 上，不能靠浮层自身的父节点辨别。
        sidebarMenuActive = isInsideSidebarSurface(e.target);
        if (sidebarMenuActive || !isHeaderConversationMenuButton(menuBtn)) return;
        headerMenuButtonTestId = menuBtn.dataset.testId || menuBtn.dataset.testid || '';
        lastHeaderMenuClickAt = Date.now();
        setTimeout(() => injectExportOptions(), 100);
    }, true);

    // 菜单和菜单项可能分批挂载，不能只在点击后的第 100ms 查一次。
    const observer = new MutationObserver((mutations) => {
        if (!mutations.some(mutation => mutation.addedNodes.length)) return;
        injectExportOptions();
    });

    observer.observe(document.body, { childList: true, subtree: true });

    function injectExportOptions() {
        if (sidebarMenuActive) return;
        const menuContent = findOpenRoleMenu();
        if (!menuContent || menuContent.querySelector('.deepshare-export-full-md, .deepshare-export-full-word')) return;

        const pinAction = menuContent.querySelector(conversationPinActionSelector);
        // Find the "Share" button as a fallback anchor
        const shareButton = menuContent.querySelector('[data-test-id="share-button"]');
        const nativeExportButton = menuContent.querySelector(nativeDocs + ', [data-test-id="export-to-gmail-button"]');
        
        const isPlainMenu = menuContent.matches('div[role="menu"]') && !menuContent.closest('.mat-mdc-menu-panel');
        const anchor = (isPlainMenu && nativeExportButton) || pinAction || shareButton || nativeExportButton || menuContent.firstElementChild;
        if (!anchor) return;
        const targetAnchor = isPlainMenu ? window.DeepShareGeminiDom.menuItem(anchor, menuContent) : anchor;
        const isGemMenu = targetAnchor.tagName === 'GEM-MENU-ITEM';
        const mdLabel = chrome.i18n?.getMessage('saveAsMarkdown') || 'Save as Markdown';
        const wordLabel = chrome.i18n?.getMessage('docxButton') || 'Save as Word';

        function addOption(label, className, value, format) {
            let item;
            if (isPlainMenu) {
                item = window.DeepShareGeminiDom.createMenuButton(targetAnchor, label, className, value);
            } else if (isGemMenu) {
                item = createGemMenuItem(targetAnchor, value === 'word' ? 'docs' : 'article', label, className, value);
            } else {
                item = createStyledMaterialButton(targetAnchor, label, className, value);
            }
            item.addEventListener('click', (e) => {
                e.stopPropagation();
                if (isPlainMenu) window.DeepShareGeminiDom.dismissMenu(menuContent);
                else if (!isGemMenu) closeMenu();
                toggleGeminiSelectionMode(format);
            });
            return item;
        }

        targetAnchor.after(
            addOption(wordLabel, 'deepshare-export-full-word', 'word', 'docx'),
            addOption(mdLabel, 'deepshare-export-full-md', 'markdown', 'md')
        );
    }

    function createStyledMaterialButton(targetAnchor, label, className, value) {
        // Dynamic class detection to match native styling and icon family.
        let iconClass = 'menu-icon';
        let iconFamilyClass = 'google-symbols';
        let iconNamespace = '';
        let textClass = 'menu-text';
        
        const existingIcon = targetAnchor.querySelector('mat-icon');
        const existingText = targetAnchor.querySelector('.mat-mdc-menu-item-text span');
        
        if (existingIcon) {
            if (existingIcon.classList.contains('lumi-symbols')) {
                iconFamilyClass = 'lumi-symbols';
                iconNamespace = 'lumi-symbols';
                iconClass = Array.from(existingIcon.classList).find(className => /^lm-icon-/.test(className)) || 'lm-icon-m';
            } else if (existingIcon.classList.contains('gds-icon-l')) iconClass = 'gds-icon-l';
            else if (existingIcon.classList.contains('menu-icon')) iconClass = 'menu-icon';
        }
        
        if (existingText) {
            // If the existing text uses gds-body-m, it's likely the non-bold version
            if (existingText.classList.contains('gds-body-m')) textClass = 'gds-body-m';
            else if (existingText.classList.contains('menu-text')) textClass = 'menu-text';
        }

        const icon = value === 'markdown' ? 'article' : iconFamilyClass === 'lumi-symbols' ? 'docs' : 'description';
        return createMaterialMenuButton(targetAnchor, icon, label, className, textClass, iconClass, iconFamilyClass, iconNamespace, value);
    }

    function isHeaderConversationMenuButton(menuBtn) {
        if (!menuBtn) return false;
        const testId = menuBtn.dataset.testId || menuBtn.dataset.testid;
        const isConversationActionsIconTrigger = !!menuBtn.closest('conversation-actions-icon');
        if (
            !isConversationActionsIconTrigger &&
            testId !== 'conversation-actions-menu-icon-button' &&
            testId !== 'actions-menu-button' &&
            testId !== 'share-and-export-menu-button'
        ) return false;
        if (menuBtn.closest(responseSection + ', model-response, user-query, [data-message-author-role], article[data-author], article[data-turn], [role="menu"], nav, [role="navigation"]')) return false;
        if (testId === 'share-and-export-menu-button' && isMessageShareExportMenuButton(menuBtn)) return false;

        return true;
    }

    function clearHeaderMenuState() {
        headerMenuButtonTestId = '';
        lastHeaderMenuClickAt = 0;
    }

    function hasRecentHeaderMenuClick() {
        return lastHeaderMenuClickAt > 0 && Date.now() - lastHeaderMenuClickAt < 1500;
    }

    function isInsideSidebarSurface(element) {
        // 新版将聊天主区域和侧栏同时放在 bard-sidenav-container 内。
        // 仅以最近的区域为准，保留对真正的历史列表和导航菜单的排除。
        const main = 'bard-sidenav-content, ' + chatSelector;
        const surface = element.closest(main + ', bard-sidenav, side-navigation-content, bard-sidenav-container, side-navigation-v2');
        return !!surface && !surface.matches(main);
    }

    function isMessageShareExportMenuButton(menuBtn) {
        if (menuBtn.closest('model-response, user-query, [data-message-author-role], article[data-author], article[data-turn]')) {
            return true;
        }

        let node = menuBtn.parentElement;
        let depth = 0;
        while (node && node !== document.body && depth < 8) {
            if (node.matches('header, nav, mat-toolbar, [role="banner"]')) return false;
            if (node.querySelector([
                'copy-button',
                '[data-test-id="copy-button"]',
                '[data-test-id="more-menu-button"]'
            ].join(','))) {
                return true;
            }
            node = node.parentElement;
            depth++;
        }

        return false;
    }

    function createMenuIconHtml(fontIcon, iconClass, iconFamilyClass, iconNamespace) {
        const namespaceAttr = iconNamespace ? ` data-mat-icon-namespace="${iconNamespace}"` : '';
        return `<mat-icon role="img" fonticon="${fontIcon}" class="mat-icon notranslate ${iconClass} ${iconFamilyClass} mat-ligature-font mat-icon-no-color" aria-hidden="true" data-mat-icon-type="font" data-mat-icon-name="${fontIcon}"${namespaceAttr}></mat-icon>`;
    }

    function createMaterialMenuButton(targetAnchor, fontIcon, label, className, textClass, iconClass, iconFamilyClass, iconNamespace, value) {
        if (isLumiMaterialMenuItem(targetAnchor)) {
            return createLumiMaterialMenuButton(targetAnchor, fontIcon, label, className, value);
        }

        const button = document.createElement('button');
        button.className = `${targetAnchor.getAttribute('class') || 'mat-mdc-menu-item mat-focus-indicator ng-star-inserted'} ${className} deepshare-gemini-menu-item`;
        button.setAttribute('type', 'button');
        button.setAttribute('role', 'menuitem');
        button.setAttribute('tabindex', '0');
        button.setAttribute('aria-disabled', 'false');
        button.setAttribute('aria-label', label);
        button.innerHTML = `
            ${createMenuIconHtml(fontIcon, iconClass, iconFamilyClass, iconNamespace)}
            <span class="mat-mdc-menu-item-text"><span class="${textClass}">${label}</span></span>
            <div matripple="" class="mat-ripple mat-mdc-menu-ripple"></div>
        `;
        return button;
    }

    function isLumiMaterialMenuItem(targetAnchor) {
        return targetAnchor.classList?.contains('lm-menu-item-theme') ||
            targetAnchor.hasAttribute?.('lmmenuitemtheme') ||
            !!targetAnchor.querySelector?.('mat-icon.lumi-symbols') ||
            !!targetAnchor.querySelector?.('gem-icon.gem-menu-item-icon');
    }

    function createLumiMaterialMenuButton(targetAnchor, fontIcon, label, className, value) {
        const button = targetAnchor.cloneNode(true);
        button.classList.add(className, 'deepshare-gemini-menu-item');
        button.setAttribute('type', 'button');
        button.setAttribute('role', 'menuitem');
        button.setAttribute('tabindex', '0');
        button.setAttribute('aria-disabled', 'false');
        button.setAttribute('aria-label', label);
        button.setAttribute('data-test-id', `${value}-export-button`);
        button.removeAttribute('jslog');

        const icon = button.querySelector('mat-icon');
        if (icon) {
            icon.setAttribute('fonticon', fontIcon);
            icon.setAttribute('data-mat-icon-name', fontIcon);
            icon.setAttribute('data-mat-icon-namespace', 'lumi-symbols');
            syncLumiIconSizeClass(targetAnchor, icon);
            icon.textContent = '';
        }

        const labelNode = button.querySelector('.gem-menu-item-label') ||
            button.querySelector('.mat-mdc-menu-item-text span:last-child');
        if (labelNode) labelNode.textContent = label;

        return button;
    }

    function createGemMenuItem(targetAnchor, fontIcon, label, className, value) {
        const item = targetAnchor.cloneNode(true);
        item.classList.add(className, 'deepshare-gemini-menu-item');
        item.setAttribute('role', 'menuitem');
        item.setAttribute('value', value);
        item.setAttribute('leadingicon', fontIcon);
        item.setAttribute('data-test-id', `${value}-export-button`);
        item.setAttribute('tabindex', '-1');
        item.setAttribute('aria-disabled', 'false');
        item.removeAttribute('jslog');
        item.removeAttribute('data-active');

        const content = item.querySelector('gem-menu-item-content');
        content?.classList.remove('active');

        const icon = item.querySelector('mat-icon');
        if (icon) {
            icon.setAttribute('fonticon', fontIcon);
            icon.setAttribute('data-mat-icon-name', fontIcon);
            icon.setAttribute('data-mat-icon-namespace', 'lumi-symbols');
            syncLumiIconSizeClass(targetAnchor, icon);
            icon.textContent = '';
        }

        const labelNode = item.querySelector('.label span') ||
            item.querySelector('.label-container span span') ||
            item.querySelector('span');
        if (labelNode) labelNode.textContent = label;

        return item;
    }

    function syncLumiIconSizeClass(source, targetIcon) {
        const sourceIcon = source?.querySelector?.('mat-icon.lumi-symbols');
        const sourceSizeClass = Array.from(sourceIcon?.classList || []).find(className => /^lm-icon-/.test(className));
        if (!sourceSizeClass) return;

        Array.from(targetIcon.classList)
            .filter(className => /^lm-icon-/.test(className))
            .forEach(className => targetIcon.classList.remove(className));
        targetIcon.classList.add(sourceSizeClass);
    }

    function closeMenu() {
        const backdrop = document.querySelector('.cdk-overlay-backdrop');
        if (backdrop) backdrop.click();
    }

    function findOpenRoleMenu() {
        const recent = hasRecentHeaderMenuClick();
        const selector = recent
            ? '.mat-mdc-menu-panel.conversation-actions-menu .mat-mdc-menu-content, .mat-mdc-menu-panel.conversation-actions-menu-panel .mat-mdc-menu-content, [role="menu"]'
            : 'gem-menu[role="menu"]';
        for (const menu of document.querySelectorAll(selector)) {
            if (menu.closest('[hidden], [aria-hidden="true"], mat-card[data-test-id="card-container"], uploader, toolbox-drawer, .simplified-input-menu, .menu-list-container')) continue;
            if (isInsideSidebarSurface(menu) || menu.querySelector('.deepshare-menu-md-button')) continue;
            if (isConversationActionsMenu(menu, recent) && menu.getClientRects().length) return menu;
        }
        return null;
    }

    function isConversationActionsMenu(menu, recent) {
        if (menu.matches('gem-menu[panelclass="share-dropdown-menu"]')) {
            return recent && headerMenuButtonTestId === 'share-and-export-menu-button';
        }
        if (menu.querySelector('.deepshare-canvas-docx-button')) return false;
        if (menu.closest('.mat-mdc-menu-panel.conversation-actions-menu, .mat-mdc-menu-panel.conversation-actions-menu-panel')) {
            return recent && menu.matches('.mat-mdc-menu-content');
        }
        // 新版没有 share/pin 标识。必须由当前对话的三点打开，且两个原生操作同时存在。
        if (recent && headerMenuButtonTestId === 'conversation-actions-menu-icon-button' &&
            menu.matches('div[role="menu"]') && menu.querySelector(nativeDocs) && menu.querySelector(deleteAction)) {
            return true;
        }

        // 保留经典界面通过键盘打开浮层的路径。
        const overlay = menu.matches('gem-menu') &&
            menu.closest('.cdk-overlay-connected-position-bounding-box, .cdk-overlay-pane');
        return (recent || overlay) && hasConversationActionsMenuItems(menu);
    }

    function hasConversationActionsMenuItems(menu) {
        return !!menu?.querySelector?.('[data-test-id="share-button"]') &&
            !!menu.querySelector(conversationPinActionSelector) &&
            !!menu.querySelector('[data-test-id="rename-button"], [data-test-id="delete-button"]');
    }

    let isSelectionMode = false;
    let activeTurns = [];
    let selectedFormat = 'md';
    let currentConversationId = getConversationId();

    function getConversationId() {
        // Conversation ID is usually the last part of the URL path in Gemini
        const parts = window.location.pathname.split('/');
        return parts[parts.length - 1];
    }

    // Gemini can render the menu before the conversation, or append more turns later.
    let lastHref = window.location.href;
    const conversationObserver = new MutationObserver(() => {
        if (lastHref !== window.location.href) {
            lastHref = window.location.href;
            const newConvId = getConversationId();
            if (newConvId !== currentConversationId) {
                currentConversationId = newConvId;
                clearHeaderMenuState();
                sidebarMenuActive = false;
                if (isSelectionMode) {
                    console.debug('DeepShare: Conversation changed, exiting selection mode');
                    exitGeminiSelectionMode();
                }
            }
        }

        if (!isSelectionMode || !document.querySelector('.gemini-selection-bar.is-active')) return;
        const turns = getConversationTurns();
        if (activeTurns.length === turns.length &&
            turns.every((turn, i) => turn === activeTurns[i] && turn.querySelector('.gemini-message-checkbox'))) return;
        const current = new Set(turns);
        for (const turn of activeTurns) if (!current.has(turn)) clearSelectionTurn(turn);
        addSelectionCheckboxes(turns);
        updateSelectionCount();
    });
    conversationObserver.observe(document, { childList: true, subtree: true, attributeFilter: ['hidden', 'aria-hidden'] });

    async function toggleGeminiSelectionMode(format) {
        if (isSelectionMode) {
            exitGeminiSelectionMode();
            return;
        }

        isSelectionMode = true;
        selectedFormat = format;

        // Phase 1: Inject selection bar in "loading" state
        const loadingTextEl = injectLoadingSelectionBar();

        try {
            await autoLoadAllHistory(loadingTextEl);
        } catch (error) {
            console.warn('DeepShare: Could not load older Gemini messages', error);
        }
        if (!isSelectionMode || !loadingTextEl.isConnected) return;

        // Phase 2: Inject selection UI (checkboxes) into all loaded turns
        document.body.classList.add('gemini-selection-mode');
        // 在同一帧读取最新节点并激活，包含自动加载结束后才挂载的消息。
        requestAnimationFrame(() => {
            if (!isSelectionMode || !loadingTextEl.isConnected) return;
            addSelectionCheckboxes();
            transitionSelectionBarToActive();
            updateSelectionCount();
        });
    }

    function addSelectionCheckboxes(turns = getConversationTurns()) {
        activeTurns = [...turns];
        // 用户已缩小选择范围时，不自动选中新加载的消息。
        const selectNew = !document.querySelector('.gemini-message-checkbox:not(:checked)');
        turns.forEach((turn, index) => {
            turn.classList.add('deepshare-gemini-turn');
            if (turn.querySelector('.gemini-message-checkbox-wrapper')) return;

            const role = getTurnRole(turn);
            const wrapper = document.createElement('div');
            wrapper.className = 'gemini-message-checkbox-wrapper';
            wrapper.innerHTML = `<input type="checkbox" class="gemini-message-checkbox" data-index="${index}" data-role="${role}" ${selectNew ? 'checked' : ''}>`;

            turn.prepend(wrapper);

            // Make entire turn clickable to toggle checkbox
            turn.addEventListener('click', handleContainerClick);
        });
    }

    function handleContainerClick(e) {
        if (e.target.closest('.gemini-message-checkbox-wrapper, button, a, input, [role="button"], [role="toolbar"]')) return;
        const checkbox = this.querySelector('.gemini-message-checkbox');
        if (checkbox) {
            checkbox.checked = !checkbox.checked;
            updateSelectionCount();
        }
    }

    function clearSelectionTurn(turn) {
        turn.querySelector('.gemini-message-checkbox-wrapper')?.remove();
        turn.removeEventListener('click', handleContainerClick);
        turn.classList.remove('deepshare-gemini-turn', 'is-selected');
    }

    function exitGeminiSelectionMode() {
        isSelectionMode = false;
        document.body.classList.remove('gemini-selection-mode');

        activeTurns.forEach(clearSelectionTurn);
        activeTurns = [];

        const bar = document.querySelector('.gemini-selection-bar');
        if (bar) bar.remove();
    }

    function injectLoadingSelectionBar() {
        let bar = document.querySelector('.gemini-selection-bar');
        if (bar) bar.remove();

        bar = document.createElement('div');
        bar.className = 'gemini-selection-bar is-loading';

        bar.innerHTML = `
            <mat-spinner role="progressbar" class="mat-mdc-progress-spinner mdc-circular-progress mat-primary mdc-circular-progress--indeterminate" style="width: 24px; height: 24px;">
                <div class="mdc-circular-progress__indeterminate-container">
                    <div class="mdc-circular-progress__spinner-layer">
                        <div class="mdc-circular-progress__circle-clipper mdc-circular-progress__circle-left">
                            <svg class="mdc-circular-progress__indeterminate-circle-graphic" viewBox="0 0 48 48" xmlns="http://www.w3.org/2000/svg"><circle cx="24" cy="24" r="18" stroke-dasharray="113.097" stroke-dashoffset="56.549" stroke-width="4"></circle></svg>
                        </div>
                        <div class="mdc-circular-progress__gap-patch">
                            <svg class="mdc-circular-progress__indeterminate-circle-graphic" viewBox="0 0 48 48" xmlns="http://www.w3.org/2000/svg"><circle cx="24" cy="24" r="18" stroke-dasharray="113.097" stroke-dashoffset="56.549" stroke-width="4"></circle></svg>
                        </div>
                        <div class="mdc-circular-progress__circle-clipper mdc-circular-progress__circle-right">
                            <svg class="mdc-circular-progress__indeterminate-circle-graphic" viewBox="0 0 48 48" xmlns="http://www.w3.org/2000/svg"><circle cx="24" cy="24" r="18" stroke-dasharray="113.097" stroke-dashoffset="56.549" stroke-width="4"></circle></svg>
                        </div>
                    </div>
                </div>
            </mat-spinner>
            <span class="gemini-bar-loading-text">${chrome.i18n?.getMessage('loadingHistory') || 'Loading History...'}</span>
        `;

        // Add spinner animation keyframes if not present
        if (!document.getElementById('gemini-export-keyframes')) {
            const style = document.createElement('style');
            style.id = 'gemini-export-keyframes';
            style.textContent = `@keyframes gemini-export-spin { to { transform: rotate(360deg); } }`;
            document.head.appendChild(style);
        }

        const container = document.querySelector('chat-window') || document.body;
        container.appendChild(bar);

        return bar.querySelector('.gemini-bar-loading-text');
    }

    function transitionSelectionBarToActive() {
        const bar = document.querySelector('.gemini-selection-bar');
        if (!bar) return;

        // Animate the bar expansion using the CSS class
        bar.classList.remove('is-loading');
        bar.classList.add('is-active');

        // Replace content with actual controls
        bar.innerHTML = `
            <span class="gemini-bar-count">${chrome.i18n?.getMessage('itemsSelected', ['0'])}</span>
            <button class="gemini-bar-btn gemini-bar-btn--secondary select-all-toggle is-active" style="opacity: 0; transition: opacity 0.5s ease 0.2s;">${chrome.i18n?.getMessage('selectAllButton')}</button>
            <button class="gemini-bar-btn gemini-bar-btn--secondary select-all-user is-active" style="opacity: 0; transition: opacity 0.5s ease 0.3s;">${chrome.i18n?.getMessage('selectAllQuestions')}</button>
            <button class="gemini-bar-btn gemini-bar-btn--secondary select-all-assistant is-active" style="opacity: 0; transition: opacity 0.5s ease 0.4s;">${chrome.i18n?.getMessage('selectAllResponsesButton')}</button>
            <button class="gemini-bar-btn gemini-bar-btn--primary confirm-export" style="opacity: 0; transition: opacity 0.5s ease 0.5s;">${chrome.i18n?.getMessage('confirmExport')}</button>
            <button class="gemini-bar-btn gemini-bar-btn--secondary cancel-selection" style="opacity: 0; transition: opacity 0.5s ease 0.6s;">${chrome.i18n?.getMessage('cancelButton')}</button>
        `;

        // Trigger reflow then fade in buttons
        requestAnimationFrame(() => {
            bar.querySelectorAll('.gemini-bar-btn').forEach(btn => btn.style.opacity = '1');
        });

        bar.querySelector('.select-all-toggle').addEventListener('click', () => {
            const checkboxes = document.querySelectorAll('.gemini-message-checkbox');
            const allChecked = Array.from(checkboxes).every(cb => cb.checked);
            checkboxes.forEach(cb => cb.checked = !allChecked);
            updateSelectionCount();
        });

        bar.querySelector('.select-all-user').addEventListener('click', () => {
            const checkboxes = document.querySelectorAll('.gemini-message-checkbox[data-role="user"]');
            const allChecked = Array.from(checkboxes).every(cb => cb.checked);
            checkboxes.forEach(cb => cb.checked = !allChecked);
            updateSelectionCount();
        });

        bar.querySelector('.select-all-assistant').addEventListener('click', () => {
            const checkboxes = document.querySelectorAll('.gemini-message-checkbox[data-role="assistant"]');
            const allChecked = Array.from(checkboxes).every(cb => cb.checked);
            checkboxes.forEach(cb => cb.checked = !allChecked);
            updateSelectionCount();
        });

        bar.querySelector('.confirm-export').addEventListener('click', async (e) => {
            const btn = e.target;
            const originalText = btn.textContent;
            btn.disabled = true;
            // History is already loaded by toggleGeminiSelectionMode, no need to show loading text here.

            const data = await chrome.storage.sync.get(['includeGeminiChatLink']);
            const { title, markdown } = extractFullConversation(true, data.includeGeminiChatLink === true);

            btn.disabled = false;
            btn.textContent = originalText;

            if (!markdown) {
                window.showToastNotification(chrome.i18n?.getMessage('noMessageSelected'), 'error');
                return;
            }

            if (selectedFormat === 'md') {
                downloadMarkdownFile(markdown, title);
            } else {
                const event = new CustomEvent('deepshare:convertToDocx', {
                    detail: {
                        messages: { content: markdown },
                        sourceButton: bar.querySelector('.confirm-export'),
                        documentTitle: title
                    },
                });
                document.dispatchEvent(event);
            }
            exitGeminiSelectionMode();
        });

        bar.querySelector('.cancel-selection').addEventListener('click', exitGeminiSelectionMode);

        // Listen for checkbox changes to update count setup happens once in transitionSelectionBarToActive,
        // but we need to make sure we don't bind this event listener multiple times.
        if (!document.body.dataset.geminiSelectionListenerBound) {
            document.body.dataset.geminiSelectionListenerBound = 'true';
            document.addEventListener('change', (e) => {
                if (e.target.classList.contains('gemini-message-checkbox')) {
                    updateSelectionCount();
                }
            });
        }
    }

    function updateSelectionCount() {
        const turns = getConversationTurns();
        turns.forEach(turn => {
            const cb = turn.querySelector('.gemini-message-checkbox');
            if (cb) {
                turn.classList.toggle('is-selected', cb.checked);
            }
        });

        const checkboxes = document.querySelectorAll('.gemini-message-checkbox');
        const count = Array.from(checkboxes).filter(cb => cb.checked).length;
        const countEl = document.querySelector('.gemini-bar-count');
        if (countEl) {
            countEl.textContent = chrome.i18n?.getMessage('itemsSelected', [count.toString()]);
        }

        const bar = document.querySelector('.gemini-selection-bar');
        if (!bar) return;

        // Update Toggle buttons
        const allChecked = checkboxes.length > 0 && Array.from(checkboxes).every(cb => cb.checked);
        const allToggle = bar.querySelector('.select-all-toggle');
        if (allToggle) {
            allToggle.classList.toggle('is-active', allChecked);
        }

        const userCheckboxes = document.querySelectorAll('.gemini-message-checkbox[data-role="user"]');
        const allUserChecked = userCheckboxes.length > 0 && Array.from(userCheckboxes).every(cb => cb.checked);
        const userToggle = bar.querySelector('.select-all-user');
        if (userToggle) {
            userToggle.classList.toggle('is-active', allUserChecked);
        }

        const assistantCheckboxes = document.querySelectorAll('.gemini-message-checkbox[data-role="assistant"]');
        const allAssistantChecked = assistantCheckboxes.length > 0 && Array.from(assistantCheckboxes).every(cb => cb.checked);
        const assistantToggle = bar.querySelector('.select-all-assistant');
        if (assistantToggle) {
            assistantToggle.classList.toggle('is-active', allAssistantChecked);
        }

        // Disable confirm-export if count is 0
        const confirmBtn = bar.querySelector('.confirm-export');
        if (confirmBtn) {
            confirmBtn.disabled = count === 0;
        }
    }

    function extractFullConversation(onlySelected = false, includeLink = false) {
        const turns = getConversationTurns();
        let title = '';
        const titleElement = document.querySelector('[data-test-id="conversation-title"]');
        if (titleElement) {
            title = titleElement.textContent.trim();
        }
        if (!title) {
            title = document.title;
        }
        title = normalizeGeminiConversationTitle(title);
        if (/^(?:Google\s*)?Gemini$/i.test(title) || !title) title = chrome.i18n?.getMessage('geminiConversation');

        const selectedTurns = turns.filter(turn => {
            if (!onlySelected) return true;
            const checkbox = turn.querySelector('.gemini-message-checkbox');
            return checkbox && checkbox.checked;
        });

        const readTurn = window.DeepShareGeminiDom.createTurnReader();
        const messages = selectedTurns.map(turn => {
            const role = getTurnRole(turn);
            return { role, content: readTurn(turn, role) };
        }).filter(message => message.content.trim());

        // 在添加标题、角色和来源链接之前判断正文，单行消息也可以导出。
        if (!messages.length) return { title, markdown: '' };

        const showRoleHeaders = messages.some(m => m.role === 'user') && messages.some(m => m.role === 'assistant');
        let finalMarkdown = `# ${title}\n\n`;
        messages.forEach(({ role, content }) => {
            if (showRoleHeaders) {
                const label = role === 'user' ? 'roleUser' : 'roleAssistant';
                finalMarkdown += `**${chrome.i18n?.getMessage(label)}**\n\n`;
            }
            finalMarkdown += `${content}\n\n`;
            if (showRoleHeaders && role === 'assistant') finalMarkdown += '---\n\n';
        });

        // Append URL info if enabled
        if (includeLink) {
            finalMarkdown += `\n*${chrome.i18n?.getMessage('sourceConversationLabel')}: ${window.location.href}*\n`;
            finalMarkdown += `*${chrome.i18n?.getMessage('exportedViaDeepShare')}*\n`;
        }

        return { title, markdown: finalMarkdown.trim() };
    }

    function normalizeGeminiConversationTitle(rawTitle) {
        return String(rawTitle || '')
            .replace(/\s+/g, ' ')
            .trim()
            .replace(/\s*[-–—|]\s*(?:Google\s*)?Gemini\s*$/i, '')
            .trim();
    }

    function getConversationTurns() {
        const oldTurns = Array.from(document.querySelectorAll('user-query, model-response'));
        if (oldTurns.length) return oldTurns;

        return window.DeepShareGeminiDom.findTurns();
    }

    function getTurnRole(turn) {
        if (turn.tagName === 'USER-QUERY') return 'user';
        if (turn.tagName === 'MODEL-RESPONSE') return 'assistant';
        return turn.dataset.deepshareRole;
    }

    function downloadMarkdownFile(content, title) {
        const filename = generateFilename(title) + '.md';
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

    function generateFilename(title) {
        return window.DeepShareUtils.generateFilename('', {
            title,
            fallbackPrefix: 'gemini_conversation',
            titleMaxLength: 50
        });
    }

    // --- Auto-Load Logic ---

    function getFingerprintSelectors() {
        return [
            '.user-query-bubble-with-background',
            '.user-query-bubble-container',
            '.user-query-container',
            'user-query-content .user-query-bubble-with-background',
            'div[aria-label="User message"]',
            'article[data-author="user"]',
            'article[data-turn="user"]',
            '[data-message-author-role="user"]',
            'div[role="listitem"][data-user="true"]',
            '[aria-label="Gemini response"]',
            '[data-message-author-role="assistant"]',
            '[data-message-author-role="model"]',
            'article[data-author="assistant"]',
            'article[data-turn="assistant"]',
            'article[data-turn="model"]',
            '.model-response', 'model-response',
            '.response-container',
            'h1', 'h2', 'h3', '[role="heading"]',
            'div[role="listitem"]:not([data-user="true"])'
        ];
    }

    function hashString(input) {
        let h = 2166136261 >>> 0;
        for (let i = 0; i < input.length; i++) {
            h ^= input.charCodeAt(i);
            h = Math.imul(h, 16777619);
        }
        return (h >>> 0).toString(36);
    }

    function computeDOMFingerprint() {
        const selector = getFingerprintSelectors().join(',');
        const nodes = Array.from(document.querySelectorAll(selector));

        // Filter out nodes that are descendants of other matched nodes
        const topLevel = [];
        for (const el of nodes) {
            const parent = el.parentElement;
            if (parent && parent.closest(selector)) continue;
            topLevel.push(el);
        }

        const texts = [];
        for (let i = 0; i < topLevel.length && texts.length < 10; i++) {
            const t = String(topLevel[i].textContent || '').replace(/\\s+/g, ' ').trim();
            if (t) texts.push(t);
        }

        const signature = hashString(texts.join('|'));
        return { signature, count: topLevel.length };
    }

    function findGeminiHistoryScroller(first) {
        const chat = document.querySelector(chatSelector);
        if (chat) {
            if (!first || !chat.contains(first)) return null;
            // 新版聊天记录和代码框都有独立的滚动区，只沿首条消息向上查找。
            for (let el = first.parentElement; el; el = el.parentElement) {
                if ((el.scrollHeight > el.clientHeight || el.hasAttribute('data-has-overflow-y')) &&
                    /^(auto|scroll)$/.test(getComputedStyle(el).overflowY)) return el;
                if (el === chat) break;
            }
            return null;
        }
        return document.querySelector('infinite-scroller[data-test-id="chat-history-container"]') ||
            document.querySelector('[data-test-id="chat-history-container"]') ||
            document.querySelector('infinite-scroller.chat-history') ||
            document.querySelector('.chat-history');
    }

    function getHistoryLoadState() {
        const turns = getConversationTurns();
        const scroller = findGeminiHistoryScroller(turns[0]);
        if (turns[0]?.matches('section[data-test-id="user-query"], ' + responseSection)) {
            // content-visibility 会使高度不断变化。以首条回答的标识和消息数判断是否加载了更早的对话。
            const firstAnswer = turns.find(turn => getTurnRole(turn) === 'assistant');
            return {
                scroller, turns: turns.length,
                firstAnswer: firstAnswer?.querySelector('[data-model-response-turn-id]')?.dataset.modelResponseTurnId
            };
        }
        return {
            scroller, turns: turns.length,
            scrollHeight: scroller ? scroller.scrollHeight : 0,
            fingerprint: computeDOMFingerprint()
        };
    }

    // Scroll the real Gemini history container to trigger loading older messages.
    function scrollHistoryToTop(scroller) {
        if (!scroller) return false;

        try {
            scroller.scrollTo({ top: 0, behavior: 'auto' });
            scroller.dispatchEvent(new Event('scroll', { bubbles: true }));
            return true;
        } catch (e) {
            console.warn('DeepShare: Failed to scroll Gemini history container', e);
            return false;
        }
    }

    // Click the top node to trigger loading more history in older Gemini UIs.
    function clickTopNode() {
        if (document.querySelector(chatSelector)) return false;
        const selector = getFingerprintSelectors().join(',');
        const nodes = Array.from(document.querySelectorAll(selector));

        const topLevel = [];
        for (const el of nodes) {
            const parent = el.parentElement;
            if (parent && parent.closest(selector)) continue;
            topLevel.push(el);
        }

        if (topLevel.length > 0) {
            const topNode = topLevel[0];
            try {
                topNode.scrollIntoView({ behavior: 'auto', block: 'center' });
                const opts = { bubbles: true, cancelable: true, view: window };
                topNode.dispatchEvent(new MouseEvent('mousedown', opts));
                topNode.dispatchEvent(new MouseEvent('mouseup', opts));
                topNode.click();
                return true;
            } catch (e) {
                console.warn('DeepShare: Failed to click top node', e);
            }
        }
        return false;
    }

    function hasHistoryLoadStateChanged(beforeState, currentState) {
        if (!beforeState.fingerprint || !currentState.fingerprint) {
            return currentState.turns !== beforeState.turns || currentState.firstAnswer !== beforeState.firstAnswer;
        }
        return currentState.turns !== beforeState.turns ||
            currentState.scrollHeight !== beforeState.scrollHeight ||
            currentState.fingerprint.signature !== beforeState.fingerprint.signature ||
            currentState.fingerprint.count !== beforeState.fingerprint.count;
    }

    async function waitForHistoryLoadChange(beforeState, timeoutMs = 6000) {
        return new Promise((resolve) => {
            const start = Date.now();
            const pollInterval = setInterval(() => {
                const current = getHistoryLoadState();
                if (hasHistoryLoadStateChanged(beforeState, current)) {
                    clearInterval(pollInterval);
                    resolve(true);
                } else if (Date.now() - start > timeoutMs) {
                    clearInterval(pollInterval);
                    resolve(false);
                }
            }, 100);
        });
    }

    async function getGeminiAutoScrollTimeoutMs() {
        return new Promise((resolve) => {
            try {
                chrome.storage.sync.get(['geminiAutoScrollTimeoutSeconds'], (data) => {
                    const seconds = Number.parseInt(data.geminiAutoScrollTimeoutSeconds, 10);
                    const clampedSeconds = Number.isFinite(seconds) ? Math.min(10, Math.max(3, seconds)) : 4;
                    resolve(clampedSeconds * 1000);
                });
            } catch (e) {
                resolve(4000);
            }
        });
    }

    async function autoLoadAllHistory(textEl) {
        console.debug('DeepShare: Starting auto-load of conversation history...');

        // 窄屏或分批加载时，初始消息可能很少，但已经有历史占位节点。
        const currentTurns = getConversationTurns().length;
        if (currentTurns <= 10 && !document.querySelector(chatSelector)?.querySelector('[data-testid="older-turns-placeholder"]')) {
            return;
        }

        let attempt = 0;
        const maxAttempts = 50;
        const autoScrollTimeoutMs = await getGeminiAutoScrollTimeoutMs();

        while (attempt < maxAttempts && isSelectionMode && textEl?.isConnected) {
            attempt++;
            const beforeState = getHistoryLoadState();

            const triggered = scrollHistoryToTop(beforeState.scroller) || clickTopNode();
            if (!triggered) {
                console.debug('DeepShare: Could not find history scroller or top node, stopping auto-load.');
                break;
            }

            if (textEl) {
                // Ensure text is kept static without count
                textEl.textContent = chrome.i18n?.getMessage('loadingHistory') || 'Loading history...';
            }

            // Wait for Gemini to append older history, using the configured timeout.
            console.debug(`DeepShare: History load attempt ${attempt}, waiting for DOM change...`);
            const changed = await waitForHistoryLoadChange(beforeState, autoScrollTimeoutMs);

            if (!changed) {
                console.debug('DeepShare: History did not change after scroll. Assuming all history is loaded.');
                break;
            }

            // Wait a little bit extra to ensure DOM settles after change
            await new Promise(r => setTimeout(r, 500));
        }

        console.debug('DeepShare: Finished auto-load sequence.');
    }
})();
