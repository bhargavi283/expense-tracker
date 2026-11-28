/**
 * state.js
 * UI state kept in memory only (selected month, filters, edit mode, undo).
 * Transactions themselves live in storage.js / localStorage.
 *
 * Needs (loaded before this file): config.js, utils.js
 */
'use strict';

const view = { month: currentMonth(), allTime: false, search: '', category: '', type: '' };
let editingId = null;     // id of the transaction being edited, or null
let lastDeleted = null;   // { transaction, index } kept briefly for Undo
let toastTimer = null;
let highlightId = null;   // newly added/edited card to flash briefly
