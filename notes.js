/**
 * BookFlow — Notes Module
 */

const Notes = {

  init() {
    this.bindEvents();
  },

  bindEvents() {
    // Toolbar buttons
    document.querySelectorAll('.tool-btn[data-cmd]').forEach(btn => {
      btn.addEventListener('click', () => {
        const cmd = btn.dataset.cmd;
        const val = btn.dataset.value;
        if (val) document.execCommand(cmd, false, val);
        else document.execCommand(cmd, false, null);
        document.getElementById('note-content').focus();
      });
    });

    // Highlight buttons
    document.querySelectorAll('.hl-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        document.execCommand('hiliteColor', false, btn.dataset.color);
        document.getElementById('note-content').focus();
      });
    });

    // Save note
    document.getElementById('save-note').addEventListener('click', () => this.saveNote());

    // Search notes
    document.getElementById('notes-search')?.addEventListener('input',
      UI.debounce((e) => this.renderAllNotes(e.target.value), 300)
    );

    // Filter
    document.getElementById('notes-filter')?.addEventListener('change', (e) => {
      this.renderAllNotes('', e.target.value);
    });

    // Notes toggle in reader
    document.getElementById('notes-toggle').addEventListener('click', () => {
      const panel = document.getElementById('notes-panel');
      panel.classList.toggle('hidden');
    });
    document.getElementById('close-notes-panel').addEventListener('click', () => {
      document.getElementById('notes-panel').classList.add('hidden');
    });
  },

  // ── Save Note ────────────────────────────────
  saveNote() {
    const content = document.getElementById('note-content').innerHTML;
    const category = document.getElementById('note-category').value;

    if (!content || content === '<br>') {
      UI.toast('یادداشت خالی است');
      return;
    }

    const bookId = Reader.currentBookId;
    const page = Reader.currentPage;

    const note = {
      id: UI.generateId(),
      bookId,
      page,
      category,
      content,
      createdAt: Date.now(),
      updatedAt: Date.now()
    };

    Storage.saveNote(note);
    document.getElementById('note-content').innerHTML = '';
    this.renderPanelNotes(bookId);
    UI.updateStats();
    UI.toast('یادداشت ذخیره شد');
  },

  // ── Render Notes in Panel ────────────────────
  renderPanelNotes(bookId) {
    const list = document.getElementById('panel-notes-list');
    if (!list) return;
    const notes = Storage.getNotesForBook(bookId).sort((a, b) => b.createdAt - a.createdAt);
    list.innerHTML = '';

    if (notes.length === 0) {
      list.innerHTML = '<p style="text-align:center;color:var(--text-muted);font-size:0.82rem;padding:20px;">هنوز یادداشتی ندارید</p>';
      return;
    }

    notes.forEach(note => {
      const item = document.createElement('div');
      item.className = 'panel-note-item';
      item.dataset.category = note.category;
      item.innerHTML = `
        <div class="panel-note-page">صفحه ${note.page} · ${UI.categoryName(note.category)}</div>
        <div class="panel-note-content">${note.content}</div>
        <div class="panel-note-actions">
          <button class="panel-note-btn delete" data-id="${note.id}">حذف</button>
        </div>`;
      item.querySelector('.delete').addEventListener('click', () => {
        Storage.deleteNote(note.id);
        this.renderPanelNotes(bookId);
        UI.updateStats();
        UI.toast('یادداشت حذف شد');
      });
      list.appendChild(item);
    });
  },

  // ── Render All Notes View ────────────────────
  renderAllNotes(search = '', category = 'all') {
    const list = document.getElementById('notes-list');
    const empty = document.getElementById('notes-empty');
    if (!list) return;

    let notes = Storage.getNotes().sort((a, b) => b.createdAt - a.createdAt);

    if (category !== 'all') notes = notes.filter(n => n.category === category);
    if (search) {
      const q = search.toLowerCase();
      notes = notes.filter(n => n.content.toLowerCase().includes(q));
    }

    list.innerHTML = '';

    if (notes.length === 0) {
      empty.classList.remove('hidden');
      return;
    }
    empty.classList.add('hidden');

    notes.forEach(note => {
      const book = Storage.getBook(note.bookId);
      const bookTitle = book ? book.title : 'کتاب حذف شده';

      const card = document.createElement('div');
      card.className = 'note-card';
      card.dataset.category = note.category;
      card.innerHTML = `
        <div class="note-card-header">
          <div class="note-meta">
            <span class="note-book-name">${bookTitle}</span>
            <span class="note-page">صفحه ${note.page}</span>
            <span class="note-category-badge">${UI.categoryName(note.category)}</span>
          </div>
          <div class="note-card-actions">
            <button class="icon-btn" data-id="${note.id}" title="حذف" style="color:#e74c3c">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg>
            </button>
          </div>
        </div>
        <div class="note-content-preview">${note.content}</div>`;

      card.querySelector('[data-id]').addEventListener('click', () => {
        Storage.deleteNote(note.id);
        this.renderAllNotes(search, category);
        UI.updateStats();
        UI.toast('یادداشت حذف شد');
      });

      list.appendChild(card);
    });
  }
};

window.Notes = Notes;
