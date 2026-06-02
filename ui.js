/**
 * BookFlow — UI Helpers
 */

const UI = {

  // ── Toast Notification ──────────────────────
  toast(message, duration = 3000) {
    const toast = document.getElementById('toast');
    const msg = document.getElementById('toast-message');
    msg.textContent = message;
    toast.classList.remove('hidden');
    clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => toast.classList.add('hidden'), duration);
  },

  // ── Format Helpers ──────────────────────────
  formatTime(minutes) {
    if (minutes < 60) return `${minutes} دقیقه`;
    const h = Math.floor(minutes / 60);
    const m = minutes % 60;
    return m > 0 ? `${h} ساعت و ${m} دقیقه` : `${h} ساعت`;
  },

  formatDate(timestamp) {
    const d = new Date(timestamp);
    return d.toLocaleDateString('fa-IR');
  },

  // ── Animated Counter ─────────────────────────
  animateNumber(el, to, duration = 800) {
    const from = parseInt(el.textContent) || 0;
    const start = performance.now();
    const update = (t) => {
      const progress = Math.min((t - start) / duration, 1);
      const ease = 1 - Math.pow(1 - progress, 3);
      el.textContent = Math.round(from + (to - from) * ease);
      if (progress < 1) requestAnimationFrame(update);
    };
    requestAnimationFrame(update);
  },

  // ── Generate ID ──────────────────────────────
  generateId() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  },

  // ── Build Heatmap ────────────────────────────
  buildHeatmap() {
    const container = document.getElementById('heatmap');
    if (!container) return;
    container.innerHTML = '';

    const sessions = Storage.getSessions();
    const sessionsByDay = {};
    sessions.forEach(s => {
      const day = new Date(s.startTime).toDateString();
      sessionsByDay[day] = (sessionsByDay[day] || 0) + (s.duration || 0);
    });

    const today = new Date();
    for (let i = 29; i >= 0; i--) {
      const d = new Date(today);
      d.setDate(d.getDate() - i);
      const key = d.toDateString();
      const mins = sessionsByDay[key] || 0;
      let level = 0;
      if (mins > 0) level = 1;
      if (mins >= 20) level = 2;
      if (mins >= 45) level = 3;
      if (mins >= 90) level = 4;

      const cell = document.createElement('div');
      cell.className = 'heatmap-cell';
      if (level > 0) cell.setAttribute('data-level', level);
      cell.title = `${d.toLocaleDateString('fa-IR')}: ${mins} دقیقه`;
      container.appendChild(cell);
    }
  },

  // ── Update Global Stats ──────────────────────
  updateStats() {
    const books = Storage.getBooks();
    const notes = Storage.getNotes();
    const sessions = Storage.getSessions();

    const totalPages = books.reduce((sum, b) => sum + (b.currentPage || 0), 0);
    const totalMinutes = sessions.reduce((sum, s) => sum + (s.duration || 0), 0);

    const elBooks = document.getElementById('stat-books');
    const elPages = document.getElementById('stat-pages');
    const elNotes = document.getElementById('stat-notes');
    const elTime = document.getElementById('stat-time');

    if (elBooks) this.animateNumber(elBooks, books.length);
    if (elPages) this.animateNumber(elPages, totalPages);
    if (elNotes) this.animateNumber(elNotes, notes.length);
    if (elTime) this.animateNumber(elTime, totalMinutes);

    // Streak badge
    const streak = Storage.getStreakData();
    const sc = document.getElementById('streak-count');
    if (sc) sc.textContent = streak.count;
  },

  // ── Category Name ────────────────────────────
  categoryName(cat) {
    const map = { key: 'نکته کلیدی', summary: 'خلاصه فصل', quote: 'نقل قول', personal: 'درک شخصی', question: 'سوال' };
    return map[cat] || cat;
  },

  // ── Debounce ──────────────────────────────────
  debounce(fn, delay) {
    let timer;
    return (...args) => { clearTimeout(timer); timer = setTimeout(() => fn(...args), delay); };
  }
};

window.UI = UI;
