/**
 * BookFlow — Storage Module
 * Uses IndexedDB for PDFs and LocalStorage for metadata
 */

const DB_NAME = 'bookflow_db';
const DB_VERSION = 2;
const PDF_STORE = 'pdfs';
const COVER_STORE = 'covers';

let db = null;

// ── IndexedDB Setup ──────────────────────────
async function openDB() {
  if (db) return db;
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = (e) => {
      const database = e.target.result;
      if (!database.objectStoreNames.contains(PDF_STORE)) {
        database.createObjectStore(PDF_STORE, { keyPath: 'id' });
      }
      if (!database.objectStoreNames.contains(COVER_STORE)) {
        database.createObjectStore(COVER_STORE, { keyPath: 'id' });
      }
    };
    req.onsuccess = (e) => { db = e.target.result; resolve(db); };
    req.onerror = (e) => reject(e.target.error);
  });
}

async function savePDF(id, arrayBuffer) {
  const database = await openDB();
  return new Promise((resolve, reject) => {
    const tx = database.transaction(PDF_STORE, 'readwrite');
    tx.objectStore(PDF_STORE).put({ id, data: arrayBuffer });
    tx.oncomplete = resolve;
    tx.onerror = (e) => reject(e.target.error);
  });
}

async function loadPDF(id) {
  const database = await openDB();
  return new Promise((resolve, reject) => {
    const tx = database.transaction(PDF_STORE, 'readonly');
    const req = tx.objectStore(PDF_STORE).get(id);
    req.onsuccess = (e) => resolve(e.target.result?.data || null);
    req.onerror = (e) => reject(e.target.error);
  });
}

async function deletePDF(id) {
  const database = await openDB();
  return new Promise((resolve, reject) => {
    const tx = database.transaction(PDF_STORE, 'readwrite');
    tx.objectStore(PDF_STORE).delete(id);
    tx.oncomplete = resolve;
    tx.onerror = (e) => reject(e.target.error);
  });
}

async function saveCover(id, dataUrl) {
  const database = await openDB();
  return new Promise((resolve, reject) => {
    const tx = database.transaction(COVER_STORE, 'readwrite');
    tx.objectStore(COVER_STORE).put({ id, data: dataUrl });
    tx.oncomplete = resolve;
    tx.onerror = (e) => reject(e.target.error);
  });
}

async function loadCover(id) {
  const database = await openDB();
  return new Promise((resolve, reject) => {
    const tx = database.transaction(COVER_STORE, 'readonly');
    const req = tx.objectStore(COVER_STORE).get(id);
    req.onsuccess = (e) => resolve(e.target.result?.data || null);
    req.onerror = () => resolve(null);
  });
}

// ── LocalStorage helpers ──────────────────────

function getBooks() {
  try { return JSON.parse(localStorage.getItem('bf_books') || '[]'); }
  catch { return []; }
}

function saveBooks(books) {
  localStorage.setItem('bf_books', JSON.stringify(books));
}

function getBook(id) {
  return getBooks().find(b => b.id === id) || null;
}

function saveBook(book) {
  const books = getBooks();
  const idx = books.findIndex(b => b.id === book.id);
  if (idx >= 0) books[idx] = book;
  else books.unshift(book);
  saveBooks(books);
}

function deleteBook(id) {
  saveBooks(getBooks().filter(b => b.id !== id));
  deletePDF(id);
}

function getNotes() {
  try { return JSON.parse(localStorage.getItem('bf_notes') || '[]'); }
  catch { return []; }
}

function saveNotes(notes) {
  localStorage.setItem('bf_notes', JSON.stringify(notes));
}

function getNotesForBook(bookId) {
  return getNotes().filter(n => n.bookId === bookId);
}

function saveNote(note) {
  const notes = getNotes();
  const idx = notes.findIndex(n => n.id === note.id);
  if (idx >= 0) notes[idx] = note;
  else notes.unshift(note);
  saveNotes(notes);
}

function deleteNote(id) {
  saveNotes(getNotes().filter(n => n.id !== id));
}

// ── Sessions / Analytics ─────────────────────

function getSessions() {
  try { return JSON.parse(localStorage.getItem('bf_sessions') || '[]'); }
  catch { return []; }
}

function saveSession(session) {
  const sessions = getSessions();
  sessions.push(session);
  // Keep last 180 days
  const cutoff = Date.now() - 180 * 24 * 60 * 60 * 1000;
  localStorage.setItem('bf_sessions', JSON.stringify(sessions.filter(s => s.startTime > cutoff)));
}

function getStats() {
  try { return JSON.parse(localStorage.getItem('bf_stats') || '{}'); }
  catch { return {}; }
}

function saveStats(stats) {
  localStorage.setItem('bf_stats', JSON.stringify(stats));
}

// ── Streak ───────────────────────────────────

function getStreakData() {
  try { return JSON.parse(localStorage.getItem('bf_streak') || '{"count":0,"lastDate":""}'); }
  catch { return { count: 0, lastDate: '' }; }
}

function updateStreak() {
  const today = new Date().toDateString();
  const streak = getStreakData();
  const yesterday = new Date(Date.now() - 86400000).toDateString();

  if (streak.lastDate === today) return streak.count;
  if (streak.lastDate === yesterday) {
    streak.count += 1;
  } else {
    streak.count = 1;
  }
  streak.lastDate = today;
  localStorage.setItem('bf_streak', JSON.stringify(streak));
  return streak.count;
}

// ── Export / Import ──────────────────────────

async function exportData() {
  const books = getBooks();
  const notes = getNotes();
  const sessions = getSessions();
  const stats = getStats();
  const streak = getStreakData();

  return JSON.stringify({ books, notes, sessions, stats, streak, exportedAt: Date.now() }, null, 2);
}

function importData(jsonStr) {
  const data = JSON.parse(jsonStr);
  if (data.books) saveBooks(data.books);
  if (data.notes) saveNotes(data.notes);
  if (data.sessions) localStorage.setItem('bf_sessions', JSON.stringify(data.sessions));
  if (data.stats) saveStats(data.stats);
  if (data.streak) localStorage.setItem('bf_streak', JSON.stringify(data.streak));
}

// ── Settings ─────────────────────────────────

function getSetting(key, def = null) {
  const val = localStorage.getItem('bf_setting_' + key);
  return val === null ? def : val;
}

function setSetting(key, value) {
  localStorage.setItem('bf_setting_' + key, value);
}

// ── Expose globally ──────────────────────────

window.Storage = {
  openDB, savePDF, loadPDF, deletePDF,
  saveCover, loadCover,
  getBooks, saveBooks, getBook, saveBook, deleteBook,
  getNotes, saveNotes, getNotesForBook, saveNote, deleteNote,
  getSessions, saveSession,
  getStats, saveStats,
  getStreakData, updateStreak,
  exportData, importData,
  getSetting, setSetting
};
