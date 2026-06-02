/* ═══════════════════════════════════════════════════════
   FitPulse PWA — app.js
   مدیریت کامل برنامه: IndexedDB، UI، تایمر، و منطق تمرین
═══════════════════════════════════════════════════════ */

'use strict';

/* ══════════════════════════════════
   ۱. SERVICE WORKER REGISTRATION
══════════════════════════════════ */
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js')
      .then(reg => console.log('[SW] Registered:', reg.scope))
      .catch(err => console.error('[SW] Error:', err));
  });
}

/* ══════════════════════════════════
   ۲. DATABASE — IndexedDB
══════════════════════════════════ */
const DB = (() => {
  const DB_NAME    = 'fitpulse_db';
  const DB_VERSION = 1;
  let db = null;

  /** باز کردن دیتابیس */
  function open() {
    return new Promise((resolve, reject) => {
      if (db) return resolve(db);
      const req = indexedDB.open(DB_NAME, DB_VERSION);

      req.onupgradeneeded = e => {
        const d = e.target.result;
        // جدول روزهای تمرینی
        if (!d.objectStoreNames.contains('days')) {
          d.createObjectStore('days', { keyPath: 'id' });
        }
        // جدول حرکات
        if (!d.objectStoreNames.contains('exercises')) {
          const ex = d.createObjectStore('exercises', { keyPath: 'id' });
          ex.createIndex('dayId', 'dayId', { unique: false });
        }
        // جدول تصاویر (Blob)
        if (!d.objectStoreNames.contains('images')) {
          d.createObjectStore('images', { keyPath: 'id' });
        }
      };

      req.onsuccess = e => { db = e.target.result; resolve(db); };
      req.onerror   = e => reject(e.target.error);
    });
  }

  /** دریافت همه رکوردها از یک Store */
  async function getAll(storeName) {
    const d = await open();
    return new Promise((resolve, reject) => {
      const tx  = d.transaction(storeName, 'readonly');
      const req = tx.objectStore(storeName).getAll();
      req.onsuccess = e => resolve(e.target.result);
      req.onerror   = e => reject(e.target.error);
    });
  }

  /** دریافت یک رکورد */
  async function get(storeName, id) {
    const d = await open();
    return new Promise((resolve, reject) => {
      const tx  = d.transaction(storeName, 'readonly');
      const req = tx.objectStore(storeName).get(id);
      req.onsuccess = e => resolve(e.target.result);
      req.onerror   = e => reject(e.target.error);
    });
  }

  /** ذخیره/بروزرسانی رکورد */
  async function put(storeName, data) {
    const d = await open();
    return new Promise((resolve, reject) => {
      const tx  = d.transaction(storeName, 'readwrite');
      const req = tx.objectStore(storeName).put(data);
      req.onsuccess = e => resolve(e.target.result);
      req.onerror   = e => reject(e.target.error);
    });
  }

  /** حذف رکورد */
  async function del(storeName, id) {
    const d = await open();
    return new Promise((resolve, reject) => {
      const tx  = d.transaction(storeName, 'readwrite');
      const req = tx.objectStore(storeName).delete(id);
      req.onsuccess = e => resolve(e.target.result);
      req.onerror   = e => reject(e.target.error);
    });
  }

  /** دریافت حرکات یک روز با ایندکس */
  async function getByDayId(dayId) {
    const d = await open();
    return new Promise((resolve, reject) => {
      const tx    = d.transaction('exercises', 'readonly');
      const store = tx.objectStore('exercises');
      const idx   = store.index('dayId');
      const req   = idx.getAll(dayId);
      req.onsuccess = e => resolve(e.target.result);
      req.onerror   = e => reject(e.target.error);
    });
  }

  return { getAll, get, put, del, getByDayId };
})();

/* ══════════════════════════════════
   ۳. STATE
══════════════════════════════════ */
const STATE = {
  days:           [],       // لیست روزهای تمرین
  currentDayId:   null,     // روز انتخاب‌شده
  exercises:      [],       // حرکات روز جاری
  editingDayId:   null,     // برای ویرایش روز
  editingExId:    null,     // برای ویرایش حرکت
  pendingImageBlob: null,   // تصویر انتخاب‌شده هنگام ذخیره‌نشده
  isDark:         true,     // تم

  // حالت تمرین
  workout: {
    sets: {},               // { exId_setIndex: boolean }
    totalSets: 0,
    doneSets:  0,
  },

  // تایمر
  timer: {
    running:   false,
    remaining: 60,
    total:     60,
    interval:  null,
  }
};

/* ══════════════════════════════════
   ۴. UTILITY HELPERS
══════════════════════════════════ */

/** تولید شناسه یکتا */
const uid = () => `${Date.now()}-${Math.random().toString(36).slice(2,7)}`;

/** نمایش Toast */
function toast(msg, duration = 2500) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.add('show');
  el.classList.remove('hidden');
  setTimeout(() => {
    el.classList.remove('show');
    setTimeout(() => el.classList.add('hidden'), 300);
  }, duration);
}

/** تبدیل عدد لاتین به فارسی */
function toPersianNum(n) {
  return String(n).replace(/\d/g, d => '۰۱۲۳۴۵۶۷۸۹'[d]);
}

/* ══════════════════════════════════
   ۵. VIEW ROUTER
══════════════════════════════════ */
const VIEWS = ['home', 'day', 'workout'];

function showView(viewName) {
  VIEWS.forEach(v => {
    const el = document.getElementById(`view-${v}`);
    if (el) {
      el.classList.toggle('active', v === viewName);
      el.classList.toggle('hidden', v !== viewName);
    }
  });
}

/* ══════════════════════════════════
   ۶. SPLASH SCREEN
══════════════════════════════════ */
function hideSplash() {
  const splash = document.getElementById('splash-screen');
  setTimeout(() => {
    splash.classList.add('fade-out');
    setTimeout(() => {
      splash.style.display = 'none';
      document.getElementById('app').classList.remove('hidden');
    }, 500);
  }, 1800);
}

/* ══════════════════════════════════
   ۷. THEME TOGGLE
══════════════════════════════════ */
function initTheme() {
  const saved = localStorage.getItem('fitpulse_theme');
  STATE.isDark = saved !== 'light';
  applyTheme();
}

function applyTheme() {
  document.body.classList.toggle('dark-mode', STATE.isDark);
  document.body.classList.toggle('light-mode', !STATE.isDark);
  document.getElementById('theme-icon').textContent = STATE.isDark ? '🌙' : '☀️';
  localStorage.setItem('fitpulse_theme', STATE.isDark ? 'dark' : 'light');
}

document.getElementById('btn-theme').addEventListener('click', () => {
  STATE.isDark = !STATE.isDark;
  applyTheme();
});

/* ══════════════════════════════════
   ۸. SIDE DRAWER
══════════════════════════════════ */
function openDrawer() {
  const drawer  = document.getElementById('side-drawer');
  const overlay = document.getElementById('overlay');
  drawer.classList.remove('hidden');
  overlay.classList.remove('hidden');
  requestAnimationFrame(() => {
    drawer.classList.add('open');
    overlay.classList.add('fade-in');
  });
  renderDrawerDays();
}

function closeDrawer() {
  const drawer  = document.getElementById('side-drawer');
  const overlay = document.getElementById('overlay');
  drawer.classList.remove('open');
  overlay.classList.remove('fade-in');
  setTimeout(() => {
    drawer.classList.add('hidden');
    overlay.classList.add('hidden');
  }, 350);
}

document.getElementById('btn-menu').addEventListener('click', openDrawer);
document.getElementById('btn-close-drawer').addEventListener('click', closeDrawer);
document.getElementById('overlay').addEventListener('click', closeDrawer);

function renderDrawerDays() {
  const list = document.getElementById('drawer-day-list');
  list.innerHTML = '';
  STATE.days.forEach(day => {
    const li = document.createElement('li');
    li.className = 'drawer-day-item';
    li.innerHTML = `<span>${day.weekday || '—'}</span><span>${day.name}</span>`;
    li.addEventListener('click', () => {
      closeDrawer();
      openDayView(day.id);
    });
    list.appendChild(li);
  });
}

/* ══════════════════════════════════
   ۹. HOME VIEW — روزهای تمرین
══════════════════════════════════ */
async function loadDays() {
  STATE.days = await DB.getAll('days');
  STATE.days.sort((a, b) => (a.order || 0) - (b.order || 0));
  renderDays();
}

function renderDays() {
  const grid  = document.getElementById('days-grid');
  const empty = document.getElementById('empty-state');
  grid.innerHTML = '';

  if (!STATE.days.length) {
    empty.classList.remove('hidden');
    return;
  }
  empty.classList.add('hidden');

  STATE.days.forEach((day, idx) => {
    const card = document.createElement('div');
    card.className = 'day-card glass-card';
    card.dataset.id = day.id;

    card.innerHTML = `
      <div class="day-card-bg"></div>
      <div class="day-card-glow"></div>
      <div class="day-card-actions">
        <button class="day-card-action-btn" data-action="edit" title="ویرایش">✏️</button>
        <button class="day-card-action-btn" data-action="delete" title="حذف">🗑️</button>
      </div>
      <div class="day-card-content">
        <div class="day-card-weekday">${day.weekday || ''}</div>
        <div class="day-card-name">${day.name}</div>
        <div class="day-card-meta" id="day-meta-${day.id}">در حال بارگذاری...</div>
      </div>
    `;

    // کلیک روی کارت → باز کردن روز
    card.addEventListener('click', (e) => {
      if (e.target.closest('[data-action]')) return;
      openDayView(day.id);
    });

    // ویرایش
    card.querySelector('[data-action="edit"]').addEventListener('click', (e) => {
      e.stopPropagation();
      openDayModal(day.id);
    });

    // حذف
    card.querySelector('[data-action="delete"]').addEventListener('click', (e) => {
      e.stopPropagation();
      confirmDeleteDay(day.id, day.name);
    });

    grid.appendChild(card);

    // بارگذاری تعداد حرکات
    DB.getByDayId(day.id).then(exs => {
      const meta = document.getElementById(`day-meta-${day.id}`);
      if (meta) meta.textContent = `${toPersianNum(exs.length)} حرکت`;
    });
  });
}

/* ══════════════════════════════════
   ۱۰. MODAL: افزودن/ویرایش روز
══════════════════════════════════ */
document.getElementById('btn-add-day').addEventListener('click', () => openDayModal(null));

function openDayModal(dayId) {
  STATE.editingDayId = dayId;
  const modal = document.getElementById('modal-day');
  const title = document.getElementById('modal-day-title');
  const nameInput = document.getElementById('input-day-name');
  const restInput = document.getElementById('input-rest-time');

  // ریست weekday
  document.querySelectorAll('.weekday-btn').forEach(b => b.classList.remove('selected'));

  if (dayId) {
    // حالت ویرایش
    title.textContent = 'ویرایش روز تمرین';
    const day = STATE.days.find(d => d.id === dayId);
    if (day) {
      nameInput.value = day.name;
      restInput.value = day.defaultRest || 60;
      // انتخاب روز هفته
      if (day.weekday) {
        const btn = document.querySelector(`.weekday-btn[data-day="${day.weekday}"]`);
        if (btn) btn.classList.add('selected');
      }
    }
  } else {
    title.textContent = 'افزودن روز تمرین';
    nameInput.value = '';
    restInput.value = 60;
  }

  modal.classList.remove('hidden');
  setTimeout(() => nameInput.focus(), 300);
}

// انتخاب روز هفته
document.getElementById('weekday-picker').addEventListener('click', (e) => {
  const btn = e.target.closest('.weekday-btn');
  if (!btn) return;
  document.querySelectorAll('.weekday-btn').forEach(b => b.classList.remove('selected'));
  btn.classList.add('selected');
});

// ذخیره روز
document.getElementById('btn-save-day').addEventListener('click', async () => {
  const name = document.getElementById('input-day-name').value.trim();
  const rest = parseInt(document.getElementById('input-rest-time').value) || 60;
  const selectedWeekday = document.querySelector('.weekday-btn.selected')?.dataset.day || '';

  if (!name) {
    toast('⚠️ لطفاً نام روز را وارد کنید');
    return;
  }

  const dayData = {
    id:          STATE.editingDayId || uid(),
    name,
    weekday:     selectedWeekday,
    defaultRest: rest,
    order:       STATE.editingDayId
                   ? (STATE.days.find(d => d.id === STATE.editingDayId)?.order || 0)
                   : STATE.days.length,
    createdAt:   STATE.editingDayId
                   ? (STATE.days.find(d => d.id === STATE.editingDayId)?.createdAt || Date.now())
                   : Date.now(),
  };

  await DB.put('days', dayData);
  closeModal('modal-day');
  await loadDays();
  toast(STATE.editingDayId ? '✅ روز با موفقیت ویرایش شد' : '✅ روز جدید اضافه شد');
  STATE.editingDayId = null;
});

/* ── حذف روز ── */
async function confirmDeleteDay(dayId, dayName) {
  if (!confirm(`آیا مطمئنید که می‌خواهید روز "${dayName}" را حذف کنید؟\nتمام حرکات این روز نیز حذف خواهند شد.`)) return;

  // حذف تمام حرکات مرتبط
  const exercises = await DB.getByDayId(dayId);
  for (const ex of exercises) {
    if (ex.imageId) await DB.del('images', ex.imageId);
    await DB.del('exercises', ex.id);
  }

  await DB.del('days', dayId);
  await loadDays();
  toast('🗑️ روز حذف شد');
}

/* ══════════════════════════════════
   ۱۱. DAY VIEW — لیست حرکات
══════════════════════════════════ */
async function openDayView(dayId) {
  STATE.currentDayId = dayId;
  const day = STATE.days.find(d => d.id === dayId);
  if (!day) return;

  document.getElementById('day-view-title').textContent = day.name;
  document.getElementById('day-view-badge').textContent = day.weekday || '';

  await loadExercises();
  showView('day');
}

async function loadExercises() {
  STATE.exercises = await DB.getByDayId(STATE.currentDayId);
  STATE.exercises.sort((a, b) => (a.order || 0) - (b.order || 0));
  renderExercises();
}

async function renderExercises() {
  const list  = document.getElementById('exercises-list');
  const empty = document.getElementById('exercises-empty');
  const count = document.getElementById('exercises-count');
  list.innerHTML = '';

  const n = STATE.exercises.length;
  count.textContent = `${toPersianNum(n)} حرکت`;

  if (!n) {
    empty.classList.remove('hidden');
    return;
  }
  empty.classList.add('hidden');

  for (const ex of STATE.exercises) {
    const card = document.createElement('div');
    card.className = 'exercise-card glass-card';
    card.dataset.id = ex.id;

    // بارگذاری تصویر از IndexedDB
    let imgSrc = '';
    if (ex.imageId) {
      const imgRecord = await DB.get('images', ex.imageId);
      if (imgRecord?.blob) {
        imgSrc = URL.createObjectURL(imgRecord.blob);
      }
    }

    const imgContent = imgSrc
      ? `<img src="${imgSrc}" alt="${ex.name}" class="exercise-img" />`
      : `<span>🏋️</span>`;

    card.innerHTML = `
      <div class="exercise-card-inner">
        <div class="exercise-img-wrap">${imgContent}</div>
        <div class="exercise-info">
          <div class="exercise-name">${ex.name}</div>
          <div class="exercise-tags">
            <span class="exercise-tag">${toPersianNum(ex.sets)} ست</span>
            <span class="exercise-tag">${ex.reps || '—'} تکرار</span>
            ${ex.weight ? `<span class="exercise-tag">${ex.weight} کیلو</span>` : ''}
            <span class="exercise-tag">⏱ ${toPersianNum(ex.restTime || 60)}s</span>
          </div>
          ${ex.note ? `<div class="exercise-note">${ex.note}</div>` : ''}
        </div>
      </div>
      <div class="exercise-card-actions">
        <button class="ex-action-btn" data-action="edit">✏️ ویرایش</button>
        <button class="ex-action-btn danger" data-action="delete">🗑️ حذف</button>
      </div>
    `;

    card.querySelector('[data-action="edit"]').addEventListener('click', () => openExerciseModal(ex.id));
    card.querySelector('[data-action="delete"]').addEventListener('click', () => confirmDeleteExercise(ex.id, ex.name));

    list.appendChild(card);
  }
}

/* ── بازگشت از Day به Home ── */
document.getElementById('btn-back-home').addEventListener('click', () => {
  showView('home');
  renderDays();
});

/* ── ویرایش روز از داخل Day View ── */
document.getElementById('btn-edit-day').addEventListener('click', () => {
  openDayModal(STATE.currentDayId);
});

/* ── حذف روز از داخل Day View ── */
document.getElementById('btn-delete-day').addEventListener('click', async () => {
  const day = STATE.days.find(d => d.id === STATE.currentDayId);
  if (day) {
    await confirmDeleteDay(day.id, day.name);
    if (!STATE.days.find(d => d.id === STATE.currentDayId)) {
      showView('home');
    }
  }
});

/* ══════════════════════════════════
   ۱۲. MODAL: افزودن/ویرایش حرکت
══════════════════════════════════ */
document.getElementById('btn-add-exercise').addEventListener('click', () => openExerciseModal(null));

async function openExerciseModal(exId) {
  STATE.editingExId       = exId;
  STATE.pendingImageBlob  = null;

  const modal   = document.getElementById('modal-exercise');
  const title   = document.getElementById('modal-exercise-title');
  const preview = document.getElementById('image-preview');
  const placeholder = document.getElementById('image-placeholder');

  // ریست فرم
  document.getElementById('input-exercise-name').value = '';
  document.getElementById('input-sets').value          = '3';
  document.getElementById('input-reps').value          = '';
  document.getElementById('input-weight').value        = '';
  document.getElementById('input-exercise-rest').value = '60';
  document.getElementById('input-exercise-note').value = '';
  preview.classList.add('hidden');
  preview.src = '';
  placeholder.classList.remove('hidden');

  if (exId) {
    title.textContent = 'ویرایش حرکت';
    const ex = STATE.exercises.find(e => e.id === exId);
    if (ex) {
      document.getElementById('input-exercise-name').value  = ex.name;
      document.getElementById('input-sets').value           = ex.sets;
      document.getElementById('input-reps').value           = ex.reps || '';
      document.getElementById('input-weight').value         = ex.weight || '';
      document.getElementById('input-exercise-rest').value  = ex.restTime || 60;
      document.getElementById('input-exercise-note').value  = ex.note || '';

      // بارگذاری تصویر
      if (ex.imageId) {
        const imgRec = await DB.get('images', ex.imageId);
        if (imgRec?.blob) {
          preview.src = URL.createObjectURL(imgRec.blob);
          preview.classList.remove('hidden');
          placeholder.classList.add('hidden');
        }
      }
    }
  } else {
    title.textContent = 'افزودن حرکت';
    // زمان استراحت پیش‌فرض از روز
    const day = STATE.days.find(d => d.id === STATE.currentDayId);
    if (day) document.getElementById('input-exercise-rest').value = day.defaultRest || 60;
  }

  modal.classList.remove('hidden');
  setTimeout(() => document.getElementById('input-exercise-name').focus(), 350);
}

/* ── انتخاب تصویر ── */
document.getElementById('btn-pick-image').addEventListener('click', () => {
  document.getElementById('input-exercise-image').click();
});

document.getElementById('image-preview-wrap').addEventListener('click', () => {
  document.getElementById('input-exercise-image').click();
});

document.getElementById('input-exercise-image').addEventListener('change', (e) => {
  const file = e.target.files[0];
  if (!file) return;
  if (!file.type.startsWith('image/')) { toast('⚠️ فقط فایل تصویری مجاز است'); return; }

  STATE.pendingImageBlob = file;
  const reader = new FileReader();
  reader.onload = ev => {
    const preview = document.getElementById('image-preview');
    const placeholder = document.getElementById('image-placeholder');
    preview.src = ev.target.result;
    preview.classList.remove('hidden');
    placeholder.classList.add('hidden');
  };
  reader.readAsDataURL(file);
  e.target.value = ''; // ریست برای انتخاب مجدد
});

/* ── ذخیره حرکت ── */
document.getElementById('btn-save-exercise').addEventListener('click', async () => {
  const name = document.getElementById('input-exercise-name').value.trim();
  if (!name) { toast('⚠️ نام حرکت را وارد کنید'); return; }

  const sets     = parseInt(document.getElementById('input-sets').value)    || 3;
  const reps     = document.getElementById('input-reps').value.trim();
  const weight   = parseFloat(document.getElementById('input-weight').value) || null;
  const restTime = parseInt(document.getElementById('input-exercise-rest').value) || 60;
  const note     = document.getElementById('input-exercise-note').value.trim();

  // پردازش تصویر
  let imageId = STATE.editingExId
    ? (STATE.exercises.find(e => e.id === STATE.editingExId)?.imageId || null)
    : null;

  if (STATE.pendingImageBlob) {
    imageId = imageId || uid();
    await DB.put('images', { id: imageId, blob: STATE.pendingImageBlob });
  }

  const exData = {
    id:       STATE.editingExId || uid(),
    dayId:    STATE.currentDayId,
    name,
    sets,
    reps,
    weight,
    restTime,
    note,
    imageId,
    order:    STATE.editingExId
                ? (STATE.exercises.find(e => e.id === STATE.editingExId)?.order || 0)
                : STATE.exercises.length,
    createdAt: Date.now(),
  };

  await DB.put('exercises', exData);
  closeModal('modal-exercise');
  await loadExercises();
  toast(STATE.editingExId ? '✅ حرکت ویرایش شد' : '✅ حرکت اضافه شد');
  STATE.editingExId = null;
  STATE.pendingImageBlob = null;
});

/* ── حذف حرکت ── */
async function confirmDeleteExercise(exId, exName) {
  if (!confirm(`آیا می‌خواهید حرکت "${exName}" را حذف کنید؟`)) return;
  const ex = STATE.exercises.find(e => e.id === exId);
  if (ex?.imageId) await DB.del('images', ex.imageId);
  await DB.del('exercises', exId);
  await loadExercises();
  toast('🗑️ حرکت حذف شد');
}

/* ══════════════════════════════════
   ۱۳. MODAL CLOSE HELPERS
══════════════════════════════════ */
function closeModal(modalId) {
  document.getElementById(modalId).classList.add('hidden');
}

// بستن مودال با دکمه‌های .modal-close
document.querySelectorAll('.modal-close').forEach(btn => {
  btn.addEventListener('click', () => {
    const id = btn.dataset.modal;
    if (id) closeModal(id);
  });
});

// بستن با کلیک روی overlay
document.querySelectorAll('.modal-overlay').forEach(overlay => {
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) closeModal(overlay.id);
  });
});

/* ══════════════════════════════════
   ۱۴. WORKOUT MODE — اجرای تمرین
══════════════════════════════════ */
document.getElementById('btn-start-workout').addEventListener('click', async () => {
  if (!STATE.exercises.length) {
    toast('⚠️ ابتدا حرکاتی اضافه کنید');
    return;
  }
  await startWorkout();
});

async function startWorkout() {
  const day = STATE.days.find(d => d.id === STATE.currentDayId);
  document.getElementById('workout-view-title').textContent = day?.name || '';

  // محاسبه کل ست‌ها
  const total = STATE.exercises.reduce((s, ex) => s + (parseInt(ex.sets) || 0), 0);
  STATE.workout.sets    = {};
  STATE.workout.totalSets = total;
  STATE.workout.doneSets  = 0;

  document.getElementById('workout-total-count').textContent = toPersianNum(total);
  document.getElementById('workout-done-count').textContent  = toPersianNum(0);
  document.getElementById('global-progress-fill').style.width = '0%';
  document.getElementById('btn-finish-workout').classList.add('hidden');
  document.getElementById('workout-complete').classList.add('hidden');
  document.getElementById('rest-timer').classList.add('hidden');

  await renderWorkoutExercises();
  showView('workout');
  stopTimer();
}

async function renderWorkoutExercises() {
  const list = document.getElementById('workout-exercises-list');
  list.innerHTML = '';

  for (const ex of STATE.exercises) {
    const card = document.createElement('div');
    card.className = 'workout-ex-card glass-card';
    card.dataset.exId = ex.id;

    // تصویر
    let imgSrc = '';
    if (ex.imageId) {
      const imgRec = await DB.get('images', ex.imageId);
      if (imgRec?.blob) imgSrc = URL.createObjectURL(imgRec.blob);
    }

    const setsCount = parseInt(ex.sets) || 1;

    // ساخت ست‌ها
    let setsHTML = '';
    for (let i = 0; i < setsCount; i++) {
      const setKey = `${ex.id}_${i}`;
      setsHTML += `
        <div class="set-item" data-set-key="${setKey}" data-rest="${ex.restTime || 60}">
          <div class="set-checkbox"></div>
          <div class="set-info">
            <div class="set-label">ست ${toPersianNum(i + 1)}</div>
            <div class="set-meta">${ex.reps || '—'} تکرار${ex.weight ? ` — ${ex.weight} کیلو` : ''}</div>
          </div>
          <span class="set-rest-badge">⏱ ${toPersianNum(ex.restTime || 60)}s</span>
        </div>
      `;
    }

    card.innerHTML = `
      <div class="wex-header" data-ex-id="${ex.id}">
        <div class="wex-thumb">
          ${imgSrc ? `<img src="${imgSrc}" alt="${ex.name}" />` : '🏋️'}
        </div>
        <div class="wex-info">
          <div class="wex-name">${ex.name}</div>
          <div class="wex-progress-wrap">
            <div class="wex-progress-bar">
              <div class="wex-progress-fill" id="wex-fill-${ex.id}" style="width:0%"></div>
            </div>
            <span class="wex-progress-text" id="wex-text-${ex.id}">${toPersianNum(0)}/${toPersianNum(setsCount)}</span>
          </div>
        </div>
      </div>
      <div class="wex-sets" id="wex-sets-${ex.id}">
        ${setsHTML}
      </div>
    `;

    // باز/بستن ست‌ها با کلیک روی هدر
    card.querySelector('.wex-header').addEventListener('click', () => {
      const setsEl = document.getElementById(`wex-sets-${ex.id}`);
      setsEl.classList.toggle('open');
    });

    list.appendChild(card);

    // باز کردن اولین حرکت به صورت پیش‌فرض
    if (ex === STATE.exercises[0]) {
      setTimeout(() => {
        document.getElementById(`wex-sets-${ex.id}`)?.classList.add('open');
      }, 300);
    }
  }

  // ثبت رویدادهای ست‌ها
  list.querySelectorAll('.set-item').forEach(item => {
    item.addEventListener('click', () => handleSetTap(item));
  });
}

/** تیک زدن ست */
function handleSetTap(item) {
  const key     = item.dataset.setKey;
  const rest    = parseInt(item.dataset.rest) || 60;
  const isDone  = STATE.workout.sets[key];

  if (isDone) {
    // برگشت ست
    STATE.workout.sets[key]  = false;
    STATE.workout.doneSets   = Math.max(0, STATE.workout.doneSets - 1);
    item.classList.remove('done');
  } else {
    // انجام ست
    STATE.workout.sets[key]  = true;
    STATE.workout.doneSets   = Math.min(STATE.workout.totalSets, STATE.workout.doneSets + 1);
    item.classList.add('done');

    // انیمیشن تیک
    item.querySelector('.set-checkbox').style.animation = 'setDone 0.4s ease both';
    setTimeout(() => {
      if (item.querySelector('.set-checkbox')) {
        item.querySelector('.set-checkbox').style.animation = '';
      }
    }, 400);

    // شروع تایمر استراحت
    startTimer(rest);
  }

  updateWorkoutProgress(key);
}

/** بروزرسانی پیشرفت کلی و جزئی */
function updateWorkoutProgress(changedKey) {
  // پیشرفت کلی
  const total = STATE.workout.totalSets;
  const done  = STATE.workout.doneSets;
  const pct   = total ? (done / total) * 100 : 0;

  document.getElementById('workout-done-count').textContent  = toPersianNum(done);
  document.getElementById('global-progress-fill').style.width = `${pct}%`;

  // پیشرفت هر حرکت
  STATE.exercises.forEach(ex => {
    const setsCount = parseInt(ex.sets) || 1;
    let exDone = 0;
    for (let i = 0; i < setsCount; i++) {
      if (STATE.workout.sets[`${ex.id}_${i}`]) exDone++;
    }

    const fill = document.getElementById(`wex-fill-${ex.id}`);
    const text = document.getElementById(`wex-text-${ex.id}`);
    if (fill) fill.style.width = `${(exDone / setsCount) * 100}%`;
    if (text) text.textContent = `${toPersianNum(exDone)}/${toPersianNum(setsCount)}`;

    // علامت‌گذاری کارت تکمیل‌شده
    const card = document.querySelector(`.workout-ex-card[data-ex-id="${ex.id}"]`);
    if (card) card.classList.toggle('all-done', exDone === setsCount);
  });

  // اتمام کامل تمرین
  if (done === total && total > 0) {
    document.getElementById('btn-finish-workout').classList.remove('hidden');
  } else {
    document.getElementById('btn-finish-workout').classList.add('hidden');
  }
}

/* ── بازگشت از Workout ── */
document.getElementById('btn-back-day').addEventListener('click', () => {
  stopTimer();
  showView('day');
});

/* ── پایان تمرین ── */
document.getElementById('btn-finish-workout').addEventListener('click', finishWorkout);
document.getElementById('btn-workout-done').addEventListener('click', () => {
  stopTimer();
  showView('home');
  renderDays();
});

function finishWorkout() {
  stopTimer();
  document.getElementById('rest-timer').classList.add('hidden');
  document.getElementById('workout-complete').classList.remove('hidden');
  document.getElementById('btn-finish-workout').classList.add('hidden');
  // اسکرول به تبریک
  document.getElementById('workout-complete').scrollIntoView({ behavior: 'smooth', block: 'center' });
}

/* ══════════════════════════════════
   ۱۵. REST TIMER — تایمر استراحت
══════════════════════════════════ */

// مقدار circumference دایره = 2π×52 ≈ 326.73
const RING_CIRCUMFERENCE = 326.73;

function startTimer(seconds) {
  stopTimer(); // توقف تایمر قبلی

  STATE.timer.remaining = seconds;
  STATE.timer.total     = seconds;
  STATE.timer.running   = true;

  const timerEl   = document.getElementById('rest-timer');
  const displayEl = document.getElementById('timer-display');
  const ringEl    = document.getElementById('ring-fill');

  timerEl.classList.remove('hidden');
  timerEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });

  updateTimerUI(displayEl, ringEl);

  STATE.timer.interval = setInterval(() => {
    STATE.timer.remaining--;

    if (STATE.timer.remaining <= 0) {
      STATE.timer.remaining = 0;
      updateTimerUI(displayEl, ringEl);
      stopTimer();
      // لرزش (Vibration API)
      if ('vibrate' in navigator) navigator.vibrate([200, 100, 200]);
      toast('✅ استراحت تموم شد! ست بعدی را شروع کنید');
      setTimeout(() => timerEl.classList.add('hidden'), 1500);
    } else {
      updateTimerUI(displayEl, ringEl);
    }
  }, 1000);
}

function updateTimerUI(displayEl, ringEl) {
  const r = STATE.timer.remaining;
  const t = STATE.timer.total;
  displayEl.textContent = toPersianNum(r);

  const ratio   = t > 0 ? r / t : 0;
  const offset  = RING_CIRCUMFERENCE * (1 - ratio);
  ringEl.style.strokeDashoffset = offset;

  // تغییر رنگ در ۱۰ ثانیه آخر
  if (r <= 10) {
    ringEl.style.stroke = 'var(--neon-red)';
  } else {
    ringEl.style.stroke = 'var(--neon-primary)';
  }
}

function stopTimer() {
  if (STATE.timer.interval) {
    clearInterval(STATE.timer.interval);
    STATE.timer.interval = null;
  }
  STATE.timer.running = false;
}

// رد کردن تایمر
document.getElementById('btn-skip-timer').addEventListener('click', () => {
  stopTimer();
  document.getElementById('rest-timer').classList.add('hidden');
});

// افزودن ۳۰ ثانیه
document.getElementById('btn-add-time').addEventListener('click', () => {
  STATE.timer.remaining += 30;
  STATE.timer.total     += 30;
  updateTimerUI(
    document.getElementById('timer-display'),
    document.getElementById('ring-fill')
  );
});

/* ══════════════════════════════════
   ۱۶. SVG GRADIENT برای تایمر
══════════════════════════════════ */
function injectTimerSVGDefs() {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('width', '0');
  svg.setAttribute('height', '0');
  svg.style.position = 'absolute';
  svg.innerHTML = `
    <defs>
      <linearGradient id="timerGradient" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%"   stop-color="#7c5cfc" />
        <stop offset="100%" stop-color="#c471ed" />
      </linearGradient>
    </defs>
  `;
  document.body.appendChild(svg);
}

/* ══════════════════════════════════
   ۱۷. INIT — راه‌اندازی اولیه
══════════════════════════════════ */
async function init() {
  injectTimerSVGDefs();
  initTheme();
  await loadDays();
  showView('home');
  hideSplash();
}

init().catch(err => {
  console.error('[FitPulse] خطا در راه‌اندازی:', err);
});
