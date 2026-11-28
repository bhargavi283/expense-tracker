/**
 * utils.js
 * Small pure helpers for money (integer paise) and dates.
 * No DOM and no storage in here.
 *
 * Needs (loaded before this file): config.js
 */
'use strict';

// ===== Money =====

// Money is stored as whole paise (integers) so 0.1 + 0.2 style
// rounding errors can never creep into totals.

// "125.50" -> 12550. Returns null for anything that is not a valid positive amount.
function parseRupeesToPaise(input) {
    const text = String(input).trim();
    if (!/^(\d+(\.\d{1,2})?|\.\d{1,2})$/.test(text)) return null;
    const [rupees, paise = ''] = text.split('.');
    const total = Number(rupees || '0') * 100 + Number(paise.padEnd(2, '0'));
    return total > 0 && Number.isSafeInteger(total) ? total : null;
}

// 12550 -> "₹125.50", -50000 -> "-₹500.00" (Indian digit grouping)
function formatRupees(paise) {
    const abs = Math.abs(paise);
    const rupees = Math.floor(abs / 100).toLocaleString('en-IN');
    const rest = String(abs % 100).padStart(2, '0');
    return `${paise < 0 ? '-' : ''}₹${rupees}.${rest}`;
}

// 12550 -> "125.50" (plain number text, for form fields and CSV)
function paiseToPlain(paise) {
    return `${Math.floor(paise / 100)}.${String(paise % 100).padStart(2, '0')}`;
}

// ===== Dates =====

function getTodayDate() {
    const today = new Date();
    const year = today.getFullYear();
    const month = String(today.getMonth() + 1).padStart(2, '0');
    const day   = String(today.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
}

// True only for real calendar dates in YYYY-MM-DD form (rejects 2026-02-31).
function isValidDate(value) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const date = new Date(value + 'T00:00:00');
    if (Number.isNaN(date.getTime())) return false;
    const [y, m, d] = value.split('-').map(Number);
    return date.getFullYear() === y && date.getMonth() + 1 === m && date.getDate() === d;
}

function formatDate(dateString) {
    const date = new Date(dateString + 'T00:00:00');
    return `${MONTHS[date.getMonth()]} ${date.getDate()}, ${date.getFullYear()}`;
}

// "2026-11-26" -> "2026-11"
function monthOf(dateString) {
    return dateString.slice(0, 7);
}

function currentMonth() {
    return monthOf(getTodayDate());
}

// "2026-11" -> "Nov 2026"
function monthLabel(ym) {
    const [y, m] = ym.split('-').map(Number);
    return `${MONTHS[m - 1]} ${y}`;
}

// shiftMonth("2026-01", -1) -> "2025-12"
function shiftMonth(ym, delta) {
    const [y, m] = ym.split('-').map(Number);
    const d = new Date(y, m - 1 + delta, 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}
