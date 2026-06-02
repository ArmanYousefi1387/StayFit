/**
 * BookFlow — Library Module
 * Handles book cards, adding, deleting, sorting and filtering
 */

const Library = {
  currentLayout: 'grid',
  currentSort: 'recent',
  searchQuery: '',

  // ── Init ────────────────────────────────────
  init() {
    this.bindEvents();
    this.renderBooks();
    this.setupDragDrop();
  },

  // ── Bind Events ─────────────────────────────
  bindEvents() {
    // Add book buttons
    document.getElementById('add-book-btn').addEventListener('click', () => this.openAddModal());
    document.getElementById('add-first-book')?.addEventListener('click', () => this.openAddModal());

    // Modal actions
    document.getElementById('close-add-modal').addEventListener('click', () => this.closeAddModal());
    document.getElementById('add-modal-backdrop').addEventListener('click', () => this.closeAddModal());
    document.getElementById('cancel-add-book').addEventListener('click', () => this.closeAddModal());
    document.getElementById('confirm-add-book').addEventListener('click', () => this.confirmAddBook());

    // PDF file input
    document.getElementById('pdf-drop-zone').addEventListener('click', () => {
      document.getElementById('pdf-input').click();
    });
    document.getElementById('pdf-input').addEventListener('change', (e) => {
      this.handlePDFSelect(e.target.files[0]);
    });

    // Cover upload
    document.getElementById('cover-upload-btn').addEventListener('click', () => {
      document.getElementById('cover-input').click();
    });
    document.getElementById('cover-input').addEventListener('change', (e) => {
      this.handleCoverSelect(e.target.files[0]);
    });

    // Sort
    document.getElementById('sort-select').addEventListener('change', (e) => {
      this.currentSort = e.target.value;
      this.renderBooks();
    });

    // Search
    document.getElementById('search-input').addEventListener('input',
      UI.debounce((e) => { this.searchQuery = e.target.value; this.renderBooks(); }, 300)
    );

    // View toggle
    document.querySelectorAll('.view-toggle-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.view-toggle-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        this.currentLayout = btn.dataset.layout;
        this.renderBooks();
      });
    });

    // Export / Import
    document.getElementById('export-btn').addEventListener('click', () => this.exportData());
    document.getElementById('import-btn').addEventListener('click', () => {
      document.getElementById('import-input').click();
    });
    document.getElementById('import-input').addEventListener('change', (e) => {
      this.importData(e.target.files[0]);
    });
  },

  // ── Drag & Drop PDF ──────────────────────────
  setupDragDrop() {
    const zone = document.getElementById('pdf-drop-zone');
    ['dragenter', 'dragover'].forEach(e => {
      zone.addEventListener(e, (ev) => { ev.preventDefault(); zone.classList.add('dragover'); });
    });
    ['dragleave', 'drop'].forEach(e => {
      zone.addEventListener(e, (ev) => { ev.preventDefault(); zone.classList.remove('dragover'); });
    });
    zone.addEventListener('drop', (ev) => {
      const file = ev.dataTransfer.files[0];
      if (file && file.type === 'application/pdf') this.handlePDFSelect(file);
    });
  },

  // ── Handle PDF ──────────────────────────────
  _selectedPDF: null,
  _selectedCoverDataUrl: null,

  handlePDFSelect(file) {
    if (!file || file.type !== 'application/pdf') {
      UI.toast('لطفاً یک فایل PDF انتخاب کنید');
      return;
    }
    this._selectedPDF = file;

    // Auto-fill title from filename
    const titleInput = document.getElementById('book-title');
    if (!titleInput.value) {
      titleInput.value = file.name.replace('.pdf', '').replace(/[-_]/g, ' ');
    }

    document.getElementById('pdf-filename').textContent = file.name;
    document.getElementById('pdf-selected').classList.remove('hidden');
    document.getElementById('pdf-drop-zone').style.display = 'none';
  },

  handleCoverSelect(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (e) => {
      this._selectedCoverDataUrl = e.target.result;
      const preview = document.getElementById('cover-preview');
      preview.innerHTML = `<img src="${e.target.result}" alt="جلد" />`;
    };
    reader.readAsDataURL(file);
  },

  // ── Open/Close Add Modal ─────────────────────
  openAddModal() {
    this._selectedPDF = null;
    this._selectedCoverDataUrl = null;
    document.getElementById('pdf-input').value = '';
    document.getElementById('cover-input').value = '';
    document.getElementById('book-title').value = '';
    document.getElementById('book-author').value = '';
    document.getElementById('pdf-selected').classList.add('hidden');
    document.getElementById('pdf-drop-zone').style.display = '';
    document.getElementById('cover-preview').innerHTML = `<svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg>`;
    document.getElementById('add-book-modal').classList.remove('hidden');
  },

  closeAddModal() {
    document.getElementById('add-book-modal').classList.add('hidden');
  },

  // ── Confirm Add Book ─────────────────────────
  async confirmAddBook() {
    const title = document.getElementById('book-title').value.trim();
    const author = document.getElementById('book-author').value.trim();

    if (!this._selectedPDF) { UI.toast('لطفاً یک فایل PDF انتخاب کنید'); return; }
    if (!title) { UI.toast('عنوان کتاب را وارد کنید'); return; }

    const btn = document.getElementById('confirm-add-book');
    btn.textContent = 'در حال افزودن...';
    btn.disabled = true;

    try {
      const id = UI.generateId();
      const arrayBuffer = await this._selectedPDF.arrayBuffer();
      await Storage.savePDF(id, arrayBuffer);

      if (this._selectedCoverDataUrl) {
        await Storage.saveCover(id, this._selectedCoverDataUrl);
      }

      const book = {
        id, title, author,
        totalPages: 0,
        currentPage: 1,
        progress: 0,
        addedAt: Date.now(),
        lastReadAt: null,
        readingTime: 0,
        hasCover: !!this._selectedCoverDataUrl
      };

      Storage.saveBook(book);
      this.closeAddModal();
      this.renderBooks();
      UI.updateStats();
      UI.toast(`«${title}» به کتابخانه افزوده شد`);
    } catch (err) {
      console.error(err);
      UI.toast('خطا در افزودن کتاب');
    } finally {
      btn.textContent = 'افزودن به کتابخانه';
      btn.disabled = false;
    }
  },

  // ── Render Books ─────────────────────────────
  async renderBooks() {
    let books = Storage.getBooks();

    // Filter by search
    if (this.searchQuery) {
      const q = this.searchQuery.toLowerCase();
      books = books.filter(b =>
        b.title.toLowerCase().includes(q) ||
        (b.author && b.author.toLowerCase().includes(q))
      );
    }

    // Sort
    books.sort((a, b) => {
      if (this.currentSort === 'title') return a.title.localeCompare(b.title, 'fa');
      if (this.currentSort === 'progress') return (b.progress || 0) - (a.progress || 0);
      if (this.currentSort === 'added') return b.addedAt - a.addedAt;
      return (b.lastReadAt || b.addedAt) - (a.lastReadAt || a.addedAt);
    });

    const grid = document.getElementById('book-grid');
    const empty = document.getElementById('empty-state');
    grid.innerHTML = '';

    if (books.length === 0) {
      empty.classList.remove('hidden');
      return;
    }
    empty.classList.add('hidden');
    grid.className = 'book-grid' + (this.currentLayout === 'list' ? ' list-layout' : '');

    for (const book of books) {
      const card = await this.buildBookCard(book);
      grid.appendChild(card);
    }
  },

  // ── Build Book Card ──────────────────────────
  async buildBookCard(book) {
    const card = document.createElement('div');
    card.className = 'book-card';
    card.dataset.bookId = book.id;

    // Get cover
    let coverHtml = '';
    if (book.hasCover) {
      const coverData = await Storage.loadCover(book.id);
      if (coverData) {
        coverHtml = `<img src="${coverData}" alt="${book.title}" />`;
      }
    }
    if (!coverHtml) {
      const initials = book.title.slice(0, 2);
      const colors = ['#8b5e3c', '#5e8b3c', '#3c5e8b', '#8b3c5e', '#5e3c8b'];
      const color = colors[book.id.charCodeAt(0) % colors.length];
      coverHtml = `
        <div class="book-cover-placeholder" style="color:${color}">
          <div class="book-initials">${initials}</div>
          <div style="font-size:0.7rem;opacity:0.7;">${book.author || ''}</div>
        </div>`;
    }

    const progress = book.progress || 0;
    const circumference = 100.53;
    const offset = circumference - (progress / 100) * circumference;

    const lastRead = book.lastReadAt
      ? `آخرین مطالعه: ${UI.formatDate(book.lastReadAt)}`
      : 'هنوز مطالعه نشده';

    card.innerHTML = `
      <div class="book-cover">
        ${coverHtml}
        <div class="progress-ring-wrap">
          <svg class="progress-ring" viewBox="0 0 36 36">
            <circle class="progress-ring-bg" cx="18" cy="18" r="16"/>
            <circle class="progress-ring-fill" cx="18" cy="18" r="16"
              style="stroke-dashoffset: ${offset}" />
          </svg>
          <div class="progress-ring-text">${progress}%</div>
        </div>
        <div class="book-card-actions">
          <button class="card-action-btn delete" data-book-id="${book.id}" title="حذف">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg>
          </button>
        </div>
      </div>
      <div class="book-info">
        <div class="book-title">${book.title}</div>
        ${book.author ? `<div class="book-author">${book.author}</div>` : ''}
        <div class="book-last-page">${lastRead}</div>
      </div>`;

    // Click to open reader
    card.addEventListener('click', (e) => {
      if (e.target.closest('.card-action-btn')) return;
      Reader.open(book.id);
    });

    // Delete button
    card.querySelector('.card-action-btn.delete').addEventListener('click', (e) => {
      e.stopPropagation();
      this.deleteBook(book.id, book.title);
    });

    // Animate progress ring
    setTimeout(() => {
      const ring = card.querySelector('.progress-ring-fill');
      if (ring) ring.style.strokeDashoffset = offset;
    }, 100);

    return card;
  },

  // ── Delete Book ──────────────────────────────
  deleteBook(id, title) {
    if (!confirm(`«${title}» را حذف کنید؟\nتمام یادداشت‌های آن نیز حذف می‌شوند.`)) return;
    Storage.deleteBook(id);
    Storage.saveNotes(Storage.getNotes().filter(n => n.bookId !== id));
    this.renderBooks();
    UI.updateStats();
    UI.toast('کتاب حذف شد');
  },

  // ── Export / Import ──────────────────────────
  async exportData() {
    const json = await Storage.exportData();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = 'bookflow-backup.json';
    a.click(); URL.revokeObjectURL(url);
    UI.toast('داده‌ها با موفقیت خروجی گرفته شد');
  },

  importData(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        Storage.importData(e.target.result);
        this.renderBooks();
        UI.updateStats();
        UI.buildHeatmap();
        UI.toast('داده‌ها با موفقیت وارد شد');
      } catch {
        UI.toast('فایل نامعتبر است');
      }
    };
    reader.readAsText(file);
  }
};

window.Library = Library;
