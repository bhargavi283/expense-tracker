/**
 * ui.js
 * Everything that draws on the page: stats, breakdown, filters, cards,
 * toast, and the shrink-to-fit for big numbers. Builds DOM with textContent only
 * (never innerHTML with user text), so user input cannot inject HTML.
 *
 * Needs (loaded before this file): all files above; startEdit / deleteWithUndo / undoDelete from app.js at click time
 */
'use strict';

// ===== Helpers =====

// Builds an element and sets text with textContent, so user input is
// never interpreted as HTML (prevents XSS).
function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
}

// Shrinks the font of a single-line element until its text fits the box.
// Big numbers get smaller instead of spilling out. The full value stays
// available as a tooltip.
const MIN_FIT_PX = 12;

function fitText(node) {
    node.style.fontSize = '';                    // start from the CSS size
    node.title = node.textContent;
    if (node.clientWidth === 0) return;          // hidden or not laid out yet
    let size = parseFloat(getComputedStyle(node).fontSize);
    while (node.scrollWidth > node.clientWidth && size > MIN_FIT_PX) {
        size -= 1;
        node.style.fontSize = size + 'px';
    }
}

function fitAllNumbers() {
    document.querySelectorAll('.stat-value, .transaction-amount').forEach(fitText);
}

function emptyState(icon, title, hint) {
    const box = el('div', 'empty-state');
    box.style.gridColumn = '1 / -1';
    const iconEl = el('div', 'empty-state-icon', icon);
    const titleEl = el('p', '', title);
    titleEl.style.cssText = 'font-weight: 600; margin-bottom: 0.5rem;';
    const hintEl = el('p', '', hint);
    hintEl.style.fontSize = '0.875rem';
    box.append(iconEl, titleEl, hintEl);
    return box;
}

function periodLabel() {
    return view.allTime ? 'All time' : monthLabel(view.month);
}

// Transactions in the selected period (month or all time), ignoring search/filters.
function periodTransactions() {
    return filterTransactions(getTransactions(), { month: view.allTime ? null : view.month });
}

function showToast(message, actionLabel, onAction) {
    clearTimeout(toastTimer);
    document.getElementById('toast-text').textContent = message;
    const action = document.getElementById('toast-action');
    action.textContent = actionLabel;
    action.onclick = onAction;
    document.getElementById('toast').hidden = false;
    toastTimer = setTimeout(() => {
        hideToast();
        lastDeleted = null;   // the undo window has closed
    }, UNDO_MS);
}

function hideToast() {
    clearTimeout(toastTimer);
    document.getElementById('toast').hidden = true;
}

// ===== Rendering =====

function renderMonthNav() {
    document.getElementById('month-label').textContent = periodLabel();
    document.getElementById('month-prev').disabled = view.allTime;
    document.getElementById('month-next').disabled = view.allTime;
    document.getElementById('month-current')
        .setAttribute('aria-pressed', String(!view.allTime && view.month === currentMonth()));
    document.getElementById('month-all')
        .setAttribute('aria-pressed', String(view.allTime));
}

function updateStats() {
    const { net, totalIncome, totalExpense } = calculateTotals(periodTransactions());

    const netEl = document.getElementById('stat-balance');
    netEl.textContent = formatRupees(net);
    netEl.classList.toggle('negative', net < 0);

    document.getElementById('stat-income').textContent  = formatRupees(totalIncome);
    document.getElementById('stat-expense').textContent = formatRupees(totalExpense);

    document.querySelectorAll('.stat-value').forEach(fitText);
}

function renderBreakdown() {
    const list = document.getElementById('breakdown-list');
    list.replaceChildren();

    const rows = summarizeExpensesByCategory(periodTransactions());
    if (rows.length === 0) {
        list.appendChild(el('p', 'breakdown-empty', `No expenses in ${periodLabel()}.`));
        return;
    }

    rows.forEach(row => {
        const button = el('button', 'breakdown-row');
        button.type = 'button';
        button.title = `Show only ${row.category}`;

        const top = el('div', 'breakdown-top');
        top.append(
            el('span', '', row.category),
            el('span', '', `${formatRupees(row.paise)} · ${row.percent}%`)
        );

        const bar = el('div', 'breakdown-bar');
        const fill = el('div', 'breakdown-fill');
        fill.style.width = `${Math.max(row.percent, 2)}%`;
        bar.appendChild(fill);

        button.append(top, bar);
        button.addEventListener('click', () => {
            view.category = row.category;
            document.getElementById('filter-category').value = row.category;
            updateFilterClear();
            renderTransactions();
        });
        list.appendChild(button);
    });
}

function renderCategoryOptions() {
    const list = document.getElementById('category-options');
    list.replaceChildren();
    getKnownCategories(getTransactions()).forEach(category => {
        const option = document.createElement('option');
        option.value = category;
        list.appendChild(option);
    });
}

function renderFilterCategories() {
    const select = document.getElementById('filter-category');
    const categories = [...new Set(getTransactions().map(t => t.category))]
        .sort((a, b) => a.localeCompare(b));
    if (view.category && !categories.includes(view.category)) view.category = '';

    select.replaceChildren(
        new Option('All categories', ''),
        ...categories.map(c => new Option(c, c))
    );
    select.value = view.category;
    updateFilterClear();
}

function updateFilterClear() {
    document.getElementById('filter-clear').hidden =
        !(view.search || view.category || view.type);
}

function resetFilters() {
    view.search = view.category = view.type = '';
    document.getElementById('filter-search').value = '';
    document.getElementById('filter-category').value = '';
    document.getElementById('filter-type').value = '';
    updateFilterClear();
}

function renderTransactions() {
    const landedId = highlightId;
    highlightId = null;

    const inPeriod = periodTransactions();
    const shown = sortTransactions(filterTransactions(getTransactions(), {
        month: view.allTime ? null : view.month,
        search: view.search,
        category: view.category,
        type: view.type
    }));

    const grid = document.getElementById('transactions-grid');
    grid.replaceChildren();

    if (inPeriod.length === 0) {
        grid.appendChild(emptyState('📭', `Nothing in ${periodLabel()} yet`, 'Add a transaction above, or switch month.'));
        return;
    }
    if (shown.length === 0) {
        grid.appendChild(emptyState('🔍', 'No matches', 'Try a different search or clear the filters.'));
        return;
    }

    shown.forEach(transaction => {
        const isIncome = transaction.type === 'income';
        const sign = isIncome ? '+' : '-';

        const card = el('div', `transaction-note ${isIncome ? 'income-note' : 'expense-note'}`);
        card.dataset.id = transaction.id;
        if (transaction.id === landedId) card.classList.add('just-added');

        const header = el('div', 'transaction-header');
        const left = el('div', 'transaction-header-left');
        left.append(
            el('div', 'transaction-amount handwriting', `${sign}${formatRupees(transaction.amountPaise)}`),
            el('span', 'transaction-category', transaction.category)
        );

        const editBtn = el('button', 'delete-btn edit-btn', '✎');
        editBtn.type = 'button';
        editBtn.title = 'Edit transaction';
        editBtn.setAttribute('aria-label', 'Edit transaction');

        const deleteBtn = el('button', 'delete-btn', '✕');
        deleteBtn.type = 'button';
        deleteBtn.title = 'Delete transaction';
        deleteBtn.setAttribute('aria-label', 'Delete transaction');

        const actions = el('div', 'transaction-actions');
        actions.append(editBtn, deleteBtn);

        header.append(left, actions);
        card.append(
            header,
            el('div', 'transaction-note-text', transaction.note || 'No notes added'),
            el('div', 'transaction-date', `📅 ${formatDate(transaction.date)}`)
        );

        editBtn.addEventListener('click', () => startEdit(transaction.id));

        // Fade out, then delete (with a short Undo window)
        deleteBtn.addEventListener('click', () => {
            card.classList.remove('just-added');   // so only the fade-out animation runs
            card.classList.add('removing');
            const finish = () => deleteWithUndo(transaction.id);
            card.addEventListener('animationend', finish, { once: true });
            setTimeout(finish, 400);               // safety net if no animation runs (deleting twice is harmless)
        });

        grid.appendChild(card);
    });

    grid.querySelectorAll('.transaction-amount').forEach(fitText);
}

// Redraws everything that depends on the data or the selected month.
function refreshAll() {
    renderMonthNav();
    updateStats();
    renderBreakdown();
    renderCategoryOptions();
    renderFilterCategories();
    renderTransactions();
}
