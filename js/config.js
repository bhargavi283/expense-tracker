/**
 * config.js
 * Constants: storage key, limits, default categories, month names.
 */
'use strict';

const STORAGE_KEY = 'transactions';
const DEFAULT_CATEGORIES = [
    'Food', 'Transport', 'Rent', 'Bills', 'Shopping',
    'Health', 'Entertainment', 'Salary', 'Other'
];
const MAX_CATEGORY_LENGTH = 30;
const MAX_NOTE_LENGTH = 120;
const MAX_AMOUNT_PAISE = 999999999999;   // ₹9,99,99,99,999.99
const MAX_IMPORT_BYTES = 5 * 1024 * 1024;
const UNDO_MS = 6000;
const MONTHS = ['Jan','Feb','Mar','Apr','May','Jun',
                'Jul','Aug','Sep','Oct','Nov','Dec'];
