/**
 * app.js
 * Entry point: user actions (delete/undo, add/edit form, backup buttons),
 * event wiring, and service worker registration.
 *
 * Needs (loaded before this file): all other js files
 */
'use strict';

// ===== Actions: delete with undo =====

// Deletes a transaction but remembers it so it can be restored.
function deleteWithUndo(id) {
    const all = getTransactions();
    const index = all.findIndex(t => t.id === id);
    if (index < 0) return;

    lastDeleted = { transaction: all[index], index };
    saveTransactions(all.filter(t => t.id !== id));
    if (editingId === id) exitEditMode();

    refreshAll();
    showToast('Transaction deleted', 'Undo', undoDelete);
}

function undoDelete() {
    if (!lastDeleted) return;
    const all = getTransactions();
    all.splice(Math.min(lastDeleted.index, all.length), 0, lastDeleted.transaction);
    saveTransactions(all);
    lastDeleted = null;
    hideToast();
    refreshAll();
}

// ===== Form: add / edit =====

function formElement() {
    return document.getElementById('transaction-form');
}

function addButtonLabel() {
    return editingId === null ? '+ Add to Board' : 'Save changes';
}

function showFormError(message) {
    const box = document.getElementById('form-error');
    box.textContent = message;
    box.hidden = false;
}

function clearFormError() {
    const box = document.getElementById('form-error');
    box.textContent = '';
    box.hidden = true;
}

function startEdit(id) {
    const t = getTransactions().find(item => item.id === id);
    if (!t) return;

    editingId = id;
    const form = formElement();
    form.elements.type.value = t.type;
    form.elements.amount.value = paiseToPlain(t.amountPaise);
    form.elements.category.value = t.category;
    form.elements.date.value = t.date;
    form.elements.note.value = t.note;

    document.getElementById('form-title').textContent = '✏️ Edit Transaction';
    document.getElementById('add-btn').textContent = addButtonLabel();
    document.getElementById('cancel-edit-btn').hidden = false;
    clearFormError();

    const twoPane = window.matchMedia && window.matchMedia('(min-width: 900px)').matches;
    if (!twoPane && form.scrollIntoView) form.scrollIntoView({ behavior: 'smooth', block: 'center' });
    form.elements.amount.focus();
}

function exitEditMode() {
    editingId = null;
    const form = formElement();
    form.reset();
    form.elements.date.value = getTodayDate();
    document.getElementById('form-title').textContent = '📝 Add New Transaction';
    document.getElementById('add-btn').textContent = addButtonLabel();
    document.getElementById('cancel-edit-btn').hidden = true;
    clearFormError();
}

function handleFormSubmit(event) {
    event.preventDefault();
    const form = event.target;

    const result = validateTransactionInput({
        type:     form.elements.type.value,
        amount:   form.elements.amount.value,
        category: form.elements.category.value,
        date:     form.elements.date.value,
        note:     form.elements.note.value
    }, getTransactions());

    if (result.error) {
        showFormError(result.error);
        return;
    }

    const wasEditing = editingId !== null;
    const saved = wasEditing
        ? updateTransaction(editingId, result.value)
        : addTransaction(result.value);

    // Jump to the saved transaction's month, and drop any filter that would hide it.
    if (!view.allTime) view.month = monthOf(saved.date);
    const visible = filterTransactions([saved], {
        month: view.allTime ? null : view.month,
        search: view.search, category: view.category, type: view.type
    }).length > 0;
    if (!visible) resetFilters();

    exitEditMode();
    highlightId = saved.id;
    refreshAll();

    // Success feedback
    const btn = document.getElementById('add-btn');
    btn.textContent = wasEditing ? '✓ Saved!' : '✓ Added!';
    btn.style.background = 'linear-gradient(135deg, #10b981 0%, #059669 100%)';
    setTimeout(() => {
        btn.textContent = addButtonLabel();
        btn.style.background = 'linear-gradient(135deg, #3b82f6 0%, #2563eb 100%)';
    }, 1000);
}

// ===== Backup: browser side =====

function downloadFile(filename, mimeType, content) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function setBackupMessage(message) {
    document.getElementById('backup-msg').textContent = message;
}

function exportBackup(kind) {
    const transactions = getTransactions();
    if (transactions.length === 0) {
        setBackupMessage('Nothing to export yet.');
        return;
    }
    const stamp = getTodayDate();
    if (kind === 'csv') {
        downloadFile(`expenses-${stamp}.csv`, 'text/csv;charset=utf-8', toCSV(transactions));
    } else {
        downloadFile(`expense-backup-${stamp}.json`, 'application/json', toBackupJSON(transactions));
    }
    setBackupMessage(`Exported ${transactions.length} transactions.`);
}

function importBackupText(text) {
    const parsed = parseBackup(text);
    if (parsed.error) {
        setBackupMessage(parsed.error);
        return;
    }

    const { merged, added, duplicates } = mergeTransactions(getTransactions(), parsed.records);
    saveTransactions(merged);
    refreshAll();

    const parts = [`Imported ${added} transaction${added === 1 ? '' : 's'}`];
    if (duplicates) parts.push(`${duplicates} already existed`);
    if (parsed.skipped) parts.push(`${parsed.skipped} skipped as invalid`);
    setBackupMessage(parts.join(' · ') + '.');
}

function handleImportFile(event) {
    const input = event.target;
    const file = input.files[0];
    if (!file) return;

    if (file.size > MAX_IMPORT_BYTES) {
        setBackupMessage('That file is too large (limit 5 MB).');
        input.value = '';
        return;
    }

    const reader = new FileReader();
    reader.onload = () => importBackupText(String(reader.result));
    reader.onerror = () => setBackupMessage('Could not read that file.');
    reader.readAsText(file);
    input.value = '';   // lets you pick the same file again later
}

// ===== Start-up =====

document.addEventListener('DOMContentLoaded', () => {
    const form = formElement();
    form.addEventListener('submit', handleFormSubmit);
    form.addEventListener('input', clearFormError);
    form.elements.date.value = getTodayDate();
    document.getElementById('cancel-edit-btn').addEventListener('click', exitEditMode);

    // Month navigation
    document.getElementById('month-prev').addEventListener('click', () => {
        view.month = shiftMonth(view.month, -1);
        refreshAll();
    });
    document.getElementById('month-next').addEventListener('click', () => {
        view.month = shiftMonth(view.month, 1);
        refreshAll();
    });
    document.getElementById('month-current').addEventListener('click', () => {
        view.allTime = false;
        view.month = currentMonth();
        refreshAll();
    });
    document.getElementById('month-all').addEventListener('click', () => {
        view.allTime = !view.allTime;
        refreshAll();
    });

    // Search and filters
    document.getElementById('filter-search').addEventListener('input', e => {
        view.search = e.target.value;
        updateFilterClear();
        renderTransactions();
    });
    document.getElementById('filter-category').addEventListener('change', e => {
        view.category = e.target.value;
        updateFilterClear();
        renderTransactions();
    });
    document.getElementById('filter-type').addEventListener('change', e => {
        view.type = e.target.value;
        updateFilterClear();
        renderTransactions();
    });
    document.getElementById('filter-clear').addEventListener('click', () => {
        resetFilters();
        renderTransactions();
    });

    // Backup
    document.getElementById('export-json').addEventListener('click', () => exportBackup('json'));
    document.getElementById('export-csv').addEventListener('click', () => exportBackup('csv'));
    document.getElementById('import-btn').addEventListener('click', () => document.getElementById('import-file').click());
    document.getElementById('import-file').addEventListener('change', handleImportFile);

    // Keep numbers fitting when the layout changes or fonts finish loading
    let fitFrame = null;
    window.addEventListener('resize', () => {
        cancelAnimationFrame(fitFrame);
        fitFrame = requestAnimationFrame(fitAllNumbers);
    });
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(fitAllNumbers);

    // One-time upgrade: rewrite any old-format records in the new format.
    saveTransactions(getTransactions());

    refreshAll();
});

// ===== Offline support =====

if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    window.addEventListener('load', () => {
        navigator.serviceWorker.register('service-worker.js')
            .catch(err => console.error('Service worker registration failed:', err));
    });
}
