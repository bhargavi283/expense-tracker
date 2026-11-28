/**
 * logic.js
 * Business logic as pure functions: validation, totals, filtering, sorting,
 * category summary, CSV export and backup import. Easy to unit test.
 *
 * Needs (loaded before this file): config.js, utils.js, storage.js (normalizeTransaction)
 */
'use strict';

// ===== Validation =====

// All distinct categories: defaults plus any already used.
function getKnownCategories(transactions) {
    return [...new Set([...DEFAULT_CATEGORIES, ...transactions.map(t => t.category)])];
}

// "food", "FOOD " and "Food" all become the one canonical "Food".
function resolveCategory(raw, transactions) {
    const cleaned = raw.trim().replace(/\s+/g, ' ');
    if (!cleaned) return 'Uncategorized';
    const match = getKnownCategories(transactions)
        .find(c => c.toLowerCase() === cleaned.toLowerCase());
    return match || cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
}

// Returns { error } or { value }. Pure function, easy to unit test later.
function validateTransactionInput({ type, amount, category, date, note }, transactions) {
    if (type !== 'income' && type !== 'expense') {
        return { error: 'Choose Income or Expense.' };
    }

    const amountPaise = parseRupeesToPaise(amount);
    if (amountPaise === null) {
        return { error: 'Enter an amount greater than 0, with at most 2 decimals (e.g. 125.50).' };
    }

    if (amountPaise > MAX_AMOUNT_PAISE) {
        return { error: `Amount is too large (maximum ${formatRupees(MAX_AMOUNT_PAISE)}).` };
    }

    const finalDate = date || getTodayDate();
    if (!isValidDate(finalDate)) {
        return { error: 'Enter a valid date.' };
    }

    const cleanCategory = resolveCategory(category, transactions);
    if (cleanCategory.length > MAX_CATEGORY_LENGTH) {
        return { error: `Category must be ${MAX_CATEGORY_LENGTH} characters or fewer.` };
    }

    const cleanNote = note.trim();
    if (cleanNote.length > MAX_NOTE_LENGTH) {
        return { error: `Note must be ${MAX_NOTE_LENGTH} characters or fewer.` };
    }

    return {
        value: { type, amountPaise, category: cleanCategory, date: finalDate, note: cleanNote }
    };
}

// ===== Calculations and queries =====

function calculateTotals(transactions) {
    let totalIncome = 0;
    let totalExpense = 0;

    transactions.forEach(t => {
        if (t.type === 'income') totalIncome  += t.amountPaise;
        else                     totalExpense += t.amountPaise;
    });

    // Net can be negative on purpose: it means you spent more than
    // you have logged as income (e.g. you owe someone, or used
    // untracked cash).
    return {
        net: totalIncome - totalExpense,
        totalIncome,
        totalExpense
    };
}

// month: "YYYY-MM" or null/undefined for all time.
function filterTransactions(transactions, { month, search, category, type } = {}) {
    const query = (search || '').trim().toLowerCase();
    return transactions.filter(t =>
        (!month    || monthOf(t.date) === month) &&
        (!category || t.category === category) &&
        (!type     || t.type === type) &&
        (!query    || t.note.toLowerCase().includes(query)
                   || t.category.toLowerCase().includes(query))
    );
}

// Newest date first; for the same date, most recently added first.
function sortTransactions(transactions) {
    return [...transactions].sort((a, b) =>
        b.date.localeCompare(a.date) || (Number(b.id) - Number(a.id) || 0)
    );
}

// Expenses grouped by category, biggest first, with whole-number percentages.
function summarizeExpensesByCategory(transactions) {
    const totals = new Map();
    let all = 0;
    transactions.forEach(t => {
        if (t.type !== 'expense') return;
        totals.set(t.category, (totals.get(t.category) || 0) + t.amountPaise);
        all += t.amountPaise;
    });
    return [...totals.entries()]
        .map(([category, paise]) => ({ category, paise, percent: Math.round(paise * 100 / all) }))
        .sort((a, b) => b.paise - a.paise);
}

// ===== Backup: export / import (pure parts) =====

// Wraps a CSV cell in quotes when needed. Cells starting with = + - @
// get a leading apostrophe so Excel/Sheets never run them as formulas.
function csvCell(value) {
    let text = String(value);
    if (/^[=+\-@\t\r]/.test(text)) text = "'" + text;
    return /[",\n\r]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;
}

function toCSV(transactions) {
    const rows = sortTransactions(transactions).map(t => [
        t.date,
        t.type,
        csvCell(t.category),
        paiseToPlain(t.amountPaise),
        csvCell(t.note)
    ].join(','));
    return ['Date,Type,Category,Amount (INR),Note', ...rows].join('\n');
}

function toBackupJSON(transactions) {
    return JSON.stringify({
        app: 'expense-tracker',
        version: 2,
        exportedAt: new Date().toISOString(),
        transactions
    }, null, 2);
}

// Reads a backup file's text. Returns { records, skipped } or { error }.
// Every record is rebuilt from known fields only, so unexpected data is dropped.
function parseBackup(text) {
    let data;
    try {
        data = JSON.parse(text);
    } catch (err) {
        return { error: 'That file is not valid JSON.' };
    }

    const list = Array.isArray(data) ? data : data && data.transactions;
    if (!Array.isArray(list)) {
        return { error: 'No transactions found in that file.' };
    }

    const records = [];
    let skipped = 0;

    list.forEach((raw, i) => {
        if (!raw || typeof raw !== 'object') { skipped++; return; }
        const t = normalizeTransaction(raw);
        const valid =
            (t.type === 'income' || t.type === 'expense') &&
            Number.isSafeInteger(t.amountPaise) && t.amountPaise > 0 &&
            isValidDate(t.date);
        if (!valid) { skipped++; return; }

        records.push({
            id: t.id !== undefined && t.id !== null && t.id !== '' ? t.id : Date.now() + i,
            type: t.type,
            amountPaise: t.amountPaise,
            category: String(t.category || '').trim().slice(0, MAX_CATEGORY_LENGTH) || 'Uncategorized',
            date: t.date,
            note: String(t.note || '').trim().slice(0, MAX_NOTE_LENGTH)
        });
    });

    return { records, skipped };
}

// Adds imported records whose id is not already present.
function mergeTransactions(existing, imported) {
    const ids = new Set(existing.map(t => t.id));
    const fresh = imported.filter(t => !ids.has(t.id));
    return {
        merged: [...existing, ...fresh],
        added: fresh.length,
        duplicates: imported.length - fresh.length
    };
}
