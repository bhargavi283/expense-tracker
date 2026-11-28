/**
 * storage.js
 * Reading and writing transactions (localStorage, with an in-memory fallback
 * when the browser blocks storage) and upgrading old record formats.
 *
 * Needs (loaded before this file): config.js, utils.js
 */
'use strict';

// Old records looked like { amount: -50.5 } (signed float).
// New records look like { type: 'expense', amountPaise: 5050 }.
// This upgrades old records so existing data is never lost.
function normalizeTransaction(t) {
    const isNewFormat =
        Number.isInteger(t.amountPaise) &&
        (t.type === 'income' || t.type === 'expense');
    if (isNewFormat) return t;

    const rupees = Number(t.amount) || 0;
    return {
        id: t.id,
        type: rupees >= 0 ? 'income' : 'expense',
        amountPaise: Math.round(Math.abs(rupees) * 100),
        category: t.category || 'Uncategorized',
        date: isValidDate(t.date) ? t.date : getTodayDate(),
        note: t.note || ''
    };
}

// --- Storage layer ---
// Normally data lives in localStorage. Some places block it (previews,
// in-app browsers, private modes) or it can be full. Then the app keeps
// working from memory for this session and shows a warning, instead of
// pretending the save worked.
let memoryMode = false;
let memoryData = null;

function enterMemoryMode(err) {
    memoryMode = true;
    console.error('Browser storage unavailable, using memory only:', err);
    const banner = document.getElementById('storage-warning');
    if (banner) banner.hidden = false;
}

function readStored() {
    if (!memoryMode) {
        try {
            return localStorage.getItem(STORAGE_KEY);
        } catch (err) {
            enterMemoryMode(err);
        }
    }
    return memoryData;
}

// Returns true only if the data was really saved to the browser.
function writeStored(text) {
    if (!memoryMode) {
        try {
            localStorage.setItem(STORAGE_KEY, text);
            return true;
        } catch (err) {
            enterMemoryMode(err);
        }
    }
    memoryData = text;
    return false;
}

function getTransactions() {
    try {
        const data = readStored();
        const parsed = data ? JSON.parse(data) : [];
        return Array.isArray(parsed) ? parsed.map(normalizeTransaction) : [];
    } catch (err) {
        console.error('Could not read saved transactions:', err);
        return [];
    }
}

function saveTransactions(transactions) {
    return writeStored(JSON.stringify(transactions));
}

function addTransaction({ type, amountPaise, category, date, note }) {
    const transactions = getTransactions();
    const transaction = { id: Date.now(), type, amountPaise, category, date, note };
    transactions.unshift(transaction);
    saveTransactions(transactions);
    return transaction;
}

// Replaces the fields of one transaction, keeping its id.
function updateTransaction(id, fields) {
    let updated = null;
    const transactions = getTransactions().map(t => {
        if (t.id !== id) return t;
        updated = { ...t, ...fields };
        return updated;
    });
    saveTransactions(transactions);
    return updated;
}
