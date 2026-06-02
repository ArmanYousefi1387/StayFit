/**
 * BookFlow — Reader Module
 * PDF rendering with pdf.js + reading session tracking
 */

const Reader = {
  currentBookId: null,
  currentPage: 1,
  totalPages: 0,
  pdfDoc: null,
  scale: 1.5,
  rendering: false,
  sessionStart: null,
  _hideTimer: null,

  // ── Open Reader ──────────────────────────────
  async open(bookId) {
    const book = Storage.getBook(bookId);
    if (!book) return;

    this.currentBookId = bookId;
    this.currentPage = book.currentPage || 1;
    this.sessionStart = Date.now();

    // Show modal
    const modal = document.getElementById('reader-modal');
    modal.classList.remove('hidden');
    requestAnimationFrame(() => modal.classList.add('visible'));

    // Set title
    document.getElementById('reader-book-title').textContent = book.title;

    // Load PDF from IndexedDB
    const arrayBuffer = await Storage.loadPDF(bookId);
    if (!arrayBuffer) { UI.toast('فایل PDF پیدا نشد'); return; }

    try {
      pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
      this.pdfDoc = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
      this.totalPages = this.pdfDoc.numPages;

      // Update total pages in book
      book.totalPages = this.totalPages;
      Storage.saveBook(book);

      document.getElementById('total-pages').textContent = this.totalPages;
      document.getElementById('page-input').max = this.totalPages;

      await this.renderPage(this.currentPage);
      this.updateProgress();
      Notes.renderPanelNotes(bookId);
    } catch (err) {
      console.error('PDF load error:', err);
      UI.toast('خطا در بارگذاری PDF');
    }

    // Setup scroll hide behavior
    this.setupScrollHide();
  },

  // ── Close Reader ─────────────────────────────
  close() {
    const modal = document.getElementById('reader-modal');
    modal.classList.remove('visible');
    setTimeout(() => modal.classList.add('hidden'), 400);

    // Save session
    if (this.sessionStart) {
      const duration = Math.round((Date.now() - this.sessionStart) / 60000);
      if (duration > 0) {
        Storage.saveSession({
          bookId: this.currentBookId,
          startTime: this.sessionStart,
          duration,
          pagesRead: Math.abs(this.currentPage - (Storage.getBook(this.currentBookId)?.currentPage || 1))
        });
        Storage.updateStreak();
      }
    }

    // Update last read
    const book = Storage.getBook(this.currentBookId);
    if (book) {
      book.lastReadAt = Date.now();
      book.currentPage = this.currentPage;
      book.progress = this.totalPages > 0 ? Math.round((this.currentPage / this.totalPages) * 100) : 0;
      Storage.saveBook(book);
    }

    this.pdfDoc = null;
    this.currentBookId = null;
    this.sessionStart = null;

    Library.renderBooks();
    UI.updateStats();
    UI.buildHeatmap();
    Analytics.render();
  },

  // ── Render Page ──────────────────────────────
  async renderPage(num) {
    if (!this.pdfDoc || this.rendering) return;
    this.rendering = true;

    const page = await this.pdfDoc.getPage(num);
    const container = document.getElementById('pdf-container');
    const canvas = document.getElementById('pdf-canvas');
    const ctx = canvas.getContext('2d');

    // Calculate scale to fit container
    const containerWidth = container.clientWidth - 48;
    const viewport = page.getViewport({ scale: 1 });
    const scale = Math.min(this.scale, containerWidth / viewport.width);
    const scaledViewport = page.getViewport({ scale });

    canvas.width = scaledViewport.width;
    canvas.height = scaledViewport.height;
    canvas.style.maxWidth = '100%';

    await page.render({ canvasContext: ctx, viewport: scaledViewport }).promise;

    this.currentPage = num;
    this.rendering = false;

    document.getElementById('page-input').value = num;
    document.getElementById('prev-page').disabled = num <= 1;
    document.getElementById('next-page').disabled = num >= this.totalPages;

    this.updateProgress();
    this.saveCurrentPage();
  },

  // ── Update Progress ───────────────────────────
  updateProgress() {
    const pct = this.totalPages > 0 ? Math.round((this.currentPage / this.totalPages) * 100) : 0;
    document.getElementById('reader-progress-fill').style.width = pct + '%';
    document.getElementById('reader-progress-text').textContent =
      `صفحه ${this.currentPage} از ${this.totalPages} (${pct}%)`;
  },

  // ── Save Page ────────────────────────────────
  saveCurrentPage() {
    const book = Storage.getBook(this.currentBookId);
    if (book) {
      book.currentPage = this.currentPage;
      book.progress = this.totalPages > 0 ? Math.round((this.currentPage / this.totalPages) * 100) : 0;
      book.lastReadAt = Date.now();
      Storage.saveBook(book);
    }
  },

  // ── Navigation ───────────────────────────────
  prevPage() {
    if (this.currentPage > 1) this.renderPage(this.currentPage - 1);
  },

  nextPage() {
    if (this.currentPage < this.totalPages) this.renderPage(this.currentPage + 1);
  },

  goToPage(num) {
    const p = Math.min(Math.max(1, num), this.totalPages);
    if (p !== this.currentPage) this.renderPage(p);
  },

  // ── Scroll Hide Toolbar ───────────────────────
  setupScrollHide() {
    const container = document.getElementById('pdf-container');
    const topbar = document.getElementById('reader-topbar');
    const nav = document.getElementById('page-nav');

    let lastScroll = 0;
    container.addEventListener('scroll', () => {
      const current = container.scrollTop;
      if (current > lastScroll + 20) {
        topbar.classList.add('hidden');
      } else if (current < lastScroll - 20) {
        topbar.classList.remove('hidden');
      }
      lastScroll = current;
    });
  },

  // ── Fullscreen ────────────────────────────────
  toggleFullscreen() {
    const container = document.getElementById('reader-modal');
    if (!document.fullscreenElement) {
      container.requestFullscreen?.();
    } else {
      document.exitFullscreen?.();
    }
  },

  // ── Keyboard ─────────────────────────────────
  handleKeyDown(e) {
    if (!this.currentBookId) return;
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') { e.preventDefault(); this.prevPage(); }
    if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') { e.preventDefault(); this.nextPage(); }
    if (e.key === 'Escape') this.close();
    if (e.key === 'f' || e.key === 'F') this.toggleFullscreen();
  },

  // ── Init ────────────────────────────────────
  init() {
    document.getElementById('reader-close').addEventListener('click', () => this.close());
    document.getElementById('prev-page').addEventListener('click', () => this.prevPage());
    document.getElementById('next-page').addEventListener('click', () => this.nextPage());
    document.getElementById('fullscreen-btn').addEventListener('click', () => this.toggleFullscreen());

    document.getElementById('page-input').addEventListener('change', (e) => {
      this.goToPage(parseInt(e.target.value));
    });
    document.getElementById('page-input').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') this.goToPage(parseInt(e.target.value));
    });

    document.addEventListener('keydown', (e) => this.handleKeyDown(e));

    // Touch swipe
    let touchStartX = 0;
    const container = document.getElementById('pdf-container');
    container.addEventListener('touchstart', (e) => { touchStartX = e.touches[0].clientX; }, { passive: true });
    container.addEventListener('touchend', (e) => {
      const diff = touchStartX - e.changedTouches[0].clientX;
      if (Math.abs(diff) > 50) {
        if (diff > 0) this.nextPage();
        else this.prevPage();
      }
    });
  }
};

window.Reader = Reader;
