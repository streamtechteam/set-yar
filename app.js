const paths = {
  dumbbell:'<path d="m6 7 11 11M4 10l6-6m4 16 6-6M2 8l6-6m8 20 6-6M3 11l1 1m8-8-1-1m1 18 1 1m9-9-1-1"/>',
  grid:'<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  list:'<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V2h6v2M9 10h6m-6 5h6"/>',
  history:'<path d="M3 12a9 9 0 1 1 2.5 6.2M3 5v7h7m2-5v5l3 2"/>',
  calendar:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18"/>',
  activity:'<path d="M2 12h5l3-7 4 14 3-7h5"/>',
  plus:'<path d="M12 5v14M5 12h14"/>',
  check:'<path d="m5 12 4 4L19 6"/>',
  lock:'<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3m-4 3v4"/>',
  close:'<path d="m6 6 12 12M18 6 6 18"/>'
};
const $ = selector => document.querySelector(selector);
const icon = name => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + paths[name] + '</svg>';
const tile = name => '<span class="tile">' + icon(name) + '</span>';
const escape = value => String(value).replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[char]);
const fmt = new Intl.NumberFormat('fa-IR');
const fullDate = new Intl.DateTimeFormat('fa-IR', {dateStyle:'full'});
const key = 'set-yard-v1';
const editor = $('#editor');
const confirmDialog = $('#confirm');
const shareDialog = $('#share');
const shareText = $('#share-text');
const planFile = $('#plan-file');
const historyFile = $('#history-file');
const logWorkout = $('#log-workout');
const savedMove = $('#saved-move');
const includeHistory = $('#include-history');
const form = $('#plan-form');
const uid = () => globalThis.crypto?.randomUUID?.() ?? Date.now().toString(36) + Math.random().toString(36).slice(2);
const makePlan = (id, name, moves) => ({
  id, name, exercises: moves.map(([name, sets, reps], index) => ({id:id + '-' + index, name, sets, reps:fmt.format(reps)}))
});
const defaults = [
  makePlan('push','بالاتنه · حرکات فشاری',[['پرس سینه هالتر',4,10],['پرس سرشانه دمبل',3,12],['نشر جانب دمبل',3,15],['پشت بازو سیم‌کش',3,12]]),
  makePlan('legs','پایین‌تنه',[['اسکوات',4,10],['پرس پا',3,12],['پشت پا دستگاه',3,12],['ساق پا ایستاده',3,15]]),
  makePlan('pull','بالاتنه · حرکات کششی',[['لت سیم‌کش',4,10],['قایقی سیم‌کش',3,12],['فیس پول',3,15],['جلو بازو دمبل',3,12]])
];
let state = {plans:defaults, days:{}};
let editing = null;
let editingSession = null;
let pending = null;
let sharedPlan = null;
let toastTimer;
function notify(message) {
  $('#toast').textContent = message;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $('#toast').textContent = ''; }, 4500);
}
function read() {
  try {
    const saved = localStorage.getItem(key);
    if (!saved) return {plans:defaults, days:{}};
    const parsed = JSON.parse(saved);
    if (!Array.isArray(parsed.plans) || !parsed.days) throw new Error('Invalid data');
    for (const plan of [...parsed.plans, ...Object.values(parsed.days)]) {
      for (const move of plan.exercises) {
        if (typeof move.reps === 'number') move.reps = fmt.format(move.reps);
      }
    }
    return parsed;
  } catch {
    notify('خواندن اطلاعات ذخیره‌شده ممکن نبود.');
    return state;
  }
}
function commit(update, message) {
  const next = structuredClone(read());
  if (update(next) === false) return false;
  try {
    localStorage.setItem(key, JSON.stringify(next));
  } catch {
    notify('ذخیره‌سازی در این مرورگر ممکن نبود.');
    render();
    return false;
  }
  state = next;
  render();
  if (message) notify(message);
  return true;
}
function dateKey() {
  const date = new Date();
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()].map(part => String(part).padStart(2,'0')).join('-');
}
function displayDate(value) {
  const [year, month, day] = value.split('-').map(Number);
  return fullDate.format(new Date(year, month - 1, day));
}
const count = n => fmt.format(n) + ' حرکت';
const completedSessions = () => Object.entries(state.days)
  .sort(([a],[b]) => b.localeCompare(a))
  .filter(([,day]) => day.done.length);
const details = move => fmt.format(move.sets) + ' ست · تکرار: <bdi dir="auto">' + escape(move.reps) + '</bdi>';
const action = (name, id) => ' data-action="' + name + '" data-id="' + escape(id) + '"';
function exercise(move, interactive, checked = false, skipped = false) {
  const category = move.category ? '<small class="exercise-category">' + escape(move.category) + '</small>' : '';
  const name = '<span class="exercise-name"><strong>' + escape(move.name) + '</strong>' + category + '</span>';
  const checkbox = '<input type="checkbox" data-move="' + escape(move.id) + '"' + (checked ? ' checked' : '') + '>';
  const skipButton = interactive && !checked
    ? '<button class="outline skip-move" type="button"' + action('skip-move',move.id) +
      ' aria-label="' + (skipped ? 'برگرداندن ' : 'رد کردن ') + escape(move.name) + '">' +
      (skipped ? 'برگرداندن' : 'رد کردن') + '</button>'
    : '';
  const status = skipped ? '<span class="meta">رد شده</span>' : '<span class="meta">' + details(move) + '</span>';
  return '<div class="exercise' + (interactive ? ' session-exercise' : '') + (checked ? ' done' : '') + (skipped ? ' skipped' : '') + '">' +
    (interactive ? '<label>' + checkbox + name + '</label>' : name) + status + skipButton + '</div>';
}
function render() {
  const session = state.days[dateKey()];
  const completed = session?.done.length ?? 0;
  const skipped = session?.skipped ?? [];
  const planned = session ? session.exercises.length - skipped.length : 0;
  const percent = planned ? Math.round(completed / planned * 100) : 0;
  $('#date').textContent = fullDate.format(new Date());
  $('#stats').innerHTML = [
    ['activity', completed, 'حرکتِ انجام‌شده امروز'],
    ['list', state.plans.length, 'برنامهٔ تمرینی'],
    ['history', Object.values(state.days).filter(day => day.done.length).length, 'روزِ تمرین ثبت‌شده']
  ].map(([symbol, value, label]) => '<div class="stat">' + tile(symbol) + '<div><strong>' + fmt.format(value) + '</strong><p>' + label + '</p></div></div>').join('');
  $('#percent').textContent = session ? fmt.format(percent) + '٪' : '';
  $('#session-caption').textContent = session ? session.name + ' · ' + fmt.format(completed) + ' از ' + count(planned) + (skipped.length ? ' · ' + count(skipped.length) + ' رد شده' : '') : 'برنامهٔ تمرین و پیشرفت امروز';
  $('#session').innerHTML = session ?
    '<div class="progress" role="progressbar" aria-label="پیشرفت تمرین" aria-valuenow="' + percent + '"><span style="width:' + percent + '%"></span></div>' +
    session.exercises.map(move => exercise(move, true, session.done.includes(move.id), skipped.includes(move.id))).join('') :
    '<p class="empty">' + (state.plans.length ? 'از فهرست برنامه‌ها، تمرین امروز را انتخاب کن.' : 'برای شروع، یک برنامه و حرکت‌های آن را اضافه کن.') + '</p>';
  $('#quick-plans').innerHTML = state.plans.map(plan => {
    const selected = plan.id === session?.id;
    return '<button class="plan' + (selected ? ' selected' : '') + '" aria-pressed="' + selected + '"' + action('select',plan.id) + '>' +
      tile('dumbbell') + '<span><strong>' + escape(plan.name) + '</strong><small class="meta">' + count(plan.exercises.length) + '</small></span>' + (selected ? '<span style="color:var(--lime)">' + icon('check') + '</span>' : '') + '</button>';
  }).join('') || '<p class="empty">هنوز برنامه‌ای اضافه نشده است.</p>';
  const allPlans = $('#all-plans');
  const openPlan = allPlans.querySelector('details[open]')?.dataset.plan;
  allPlans.innerHTML = state.plans.map(plan =>
    '<details class="panel plan-accordion" name="workout-plans" data-plan="' + escape(plan.id) + '"' +
    (plan.id === openPlan ? ' open' : '') + '><summary class="plan-summary"><span class="heading">' + tile('dumbbell') +
    '<span><strong>' + escape(plan.name) + '</strong><small class="meta">' + count(plan.exercises.length) +
    '</small></span></span><span class="plan-chevron" aria-hidden="true"></span></summary>' +
    '<div class="plan-content">' + plan.exercises.map(move => exercise(move, false)).join('') +
    '<div class="card-actions"><button class="primary"' + action('start',plan.id) + '>انتخاب برای امروز</button>' +
    '<button class="outline"' + action('edit',plan.id) + '>ویرایش</button>' +
    '<button class="outline"' + action('share-plan',plan.id) + '>اشتراک‌گذاری</button>' +
    '<button class="outline"' + action('delete',plan.id) + '>حذف</button></div></div></details>'
  ).join('') || '<p class="empty panel">هنوز برنامه‌ای اضافه نشده است.</p>';
  const planPicker = logWorkout.elements.plan;
  const selectedPlan = planPicker.value;
  planPicker.innerHTML = '<option value="">انتخاب برنامه</option>' + state.plans.map(plan =>
    '<option value="' + escape(plan.id) + '">' + escape(plan.name) + '</option>'
  ).join('');
  if (state.plans.some(plan => plan.id === selectedPlan)) planPicker.value = selectedPlan;
  logWorkout.hidden = !state.plans.length;
  const history = completedSessions();
  $('#share-history').hidden = !history.length;
  $('#export-history').hidden = !history.length;
  $('#history-list').innerHTML = history.map(([date,day]) =>
    '<article class="panel"><div class="panel-head card-head"><div class="heading">' + tile('calendar') + '<div><h2>' + escape(day.name) + '</h2><p>' + displayDate(date) + '</p></div></div><span class="progress-label">' + count(day.done.length) + '</span></div>' +
    day.exercises.filter(move => day.done.includes(move.id)).map(move => exercise(move, false, true)).join('') +
    '<div class="card-actions history-actions"><button class="outline"' + action('edit-session',date) + '>ویرایش جلسه</button>' +
    '<button class="outline"' + action('delete-session',date) + '>حذف جلسه</button></div></article>'
  ).join('') || '<p class="empty panel">با علامت‌زدن اولین حرکت، سابقهٔ تمرینت اینجا نمایش داده می‌شود.</p>';
}
function route() {
  const hash = location.hash.slice(1);
  const page = ['today','plans','history'].includes(hash) ? hash : 'today';
  document.querySelectorAll('.view').forEach(section => { section.hidden = section.id !== page; });
  document.querySelectorAll('nav a').forEach(link => {
    const active = link.hash === '#' + page;
    link.classList.toggle('active', active);
    if (active) link.setAttribute('aria-current','page');
    else link.removeAttribute('aria-current');
  });
}
const shareMove = move => '• ' + (move.category ? '[' + move.category + '] ' : '') + move.name + ' · ' + fmt.format(move.sets) + ' ست · تکرار: ' + move.reps;
function updateShareText() {
  const sections = [];
  if (sharedPlan) {
    sections.push(['برنامهٔ تمرین: ' + sharedPlan.name, ...sharedPlan.exercises.map(shareMove)].join('\n'));
  }
  if (!sharedPlan || includeHistory.checked) {
    const history = completedSessions().filter(([, day]) => !sharedPlan || day.id === sharedPlan.id);
    sections.push('تاریخچهٔ تمرین', ...history.map(([date, day]) => [
      day.name + ' · ' + displayDate(date),
      ...day.exercises.filter(move => day.done.includes(move.id)).map(shareMove)
    ].join('\n')));
  }
  shareText.value = sections.join('\n\n');
  $('#share-status').textContent = '';
}
function openShare(plan = null) {
  sharedPlan = plan;
  $('[data-action="download-plan"]').hidden = !plan;
  includeHistory.checked = false;
  $('#include-history-label').hidden = !plan || !completedSessions().some(([, day]) => day.id === plan.id);
  $('[data-action="send-share"]').hidden = typeof navigator.share !== 'function';
  $('#share-title').textContent = plan ? 'اشتراک‌گذاری برنامه' : 'اشتراک‌گذاری تاریخچه';
  updateShareText();
  shareDialog.showModal();
}
async function copyShare() {
  const status = $('#share-status');
  try {
    await navigator.clipboard.writeText(shareText.value);
    status.textContent = 'متن کپی شد.';
  } catch {
    shareText.focus();
    shareText.select();
    status.textContent = 'متن انتخاب شد. آن را از منوی مرورگر کپی کن.';
  }
}
async function sendShare() {
  try {
    await navigator.share({text:shareText.value});
  } catch (error) {
    if (error.name !== 'AbortError') $('#share-status').textContent = 'ارسال در این مرورگر ممکن نبود. می‌توانی متن را کپی کنی.';
  }
}
function exportPlan(plan) {
  const {name, exercises} = plan;
  return JSON.stringify({
    format:'set-yard-plan',
    version:1,
    plan:{name, exercises:exercises.map(({name, sets, reps, category}) => ({name, sets, reps, ...(category ? {category} : {})}))}
  }, null, 2);
}
function downloadJson(text, filename) {
  const file = new Blob([text], {type:'application/json'});
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function parsePlan(text) {
  const file = JSON.parse(text);
  if (file?.format !== 'set-yard-plan' || file.version !== 1) throw new Error('Unsupported format');
  return parseWorkout(file.plan);
}
function parseWorkout(workout) {
  const {name, exercises} = workout ?? {};
  const validText = (value, maxLength) => typeof value === 'string' && value.trim().length > 0 && value.trim().length <= maxLength;
  if (!validText(name, 70) || !Array.isArray(exercises) || !exercises.length) throw new Error('Invalid plan');
  const moves = exercises.map(move => {
    if (!validText(move?.name, 80) || !validText(move.reps, 160) ||
        (move.category !== undefined && !validText(move.category, 40)) ||
        !Number.isInteger(move.sets) || move.sets < 1 || move.sets > 99) {
      throw new Error('Invalid exercise');
    }
    return {id:uid(), name:move.name.trim(), sets:move.sets, reps:move.reps.trim(), category:move.category?.trim() ?? ''};
  });
  return {id:uid(), name:name.trim(), exercises:moves};
}
planFile.addEventListener('change', async () => {
  const [file] = planFile.files;
  planFile.value = '';
  if (!file) return;
  let plan;
  try {
    plan = parsePlan(await file.text());
  } catch {
    notify('فایل معتبر نیست. فایل JSON خروجی ست‌یار را انتخاب کن.');
    return;
  }
  commit(next => { next.plans.push(plan); }, 'برنامه وارد شد.');
});
function exportHistory() {
  const sessions = completedSessions().map(([date, session]) => ({
    date,
    planId:session.id,
    name:session.name,
    exercises:session.exercises.map(({id, name, sets, reps, category}) => ({
      name, sets, reps, ...(category ? {category} : {}),
      status:session.done.includes(id) ? 'done' : session.skipped?.includes(id) ? 'skipped' : 'pending'
    }))
  }));
  return JSON.stringify({format:'set-yard-history', version:1, sessions}, null, 2);
}
function parseHistory(text) {
  const file = JSON.parse(text);
  if (file?.format !== 'set-yard-history' || file.version !== 1 || !Array.isArray(file.sessions)) {
    throw new Error('Unsupported history format');
  }
  const days = new Map();
  for (const entry of file.sessions) {
    const date = entry?.date;
    if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date) || days.has(date)) {
      throw new Error('Invalid or duplicate date');
    }
    const timestamp = new Date(date + 'T00:00:00Z');
    if (!Number.isFinite(timestamp.getTime()) || timestamp.toISOString().slice(0, 10) !== date) {
      throw new Error('Invalid date');
    }
    if (typeof entry.planId !== 'string' || !entry.planId) throw new Error('Invalid plan ID');
    const workout = parseWorkout(entry);
    const done = [];
    const skipped = [];
    entry.exercises.forEach(({status}, index) => {
      const {id} = workout.exercises[index];
      if (status === 'done') done.push(id);
      else if (status === 'skipped') skipped.push(id);
      else if (status !== 'pending') throw new Error('Invalid exercise status');
    });
    if (!done.length) throw new Error('Empty session');
    days.set(date, {...workout, id:entry.planId, done, skipped});
  }
  return days;
}
historyFile.addEventListener('change', async () => {
  const [file] = historyFile.files;
  historyFile.value = '';
  if (!file) return;
  let days;
  try {
    days = parseHistory(await file.text());
  } catch {
    notify('فایل معتبر نیست. فایل JSON تاریخچهٔ ست‌یار را انتخاب کن.');
    return;
  }
  let added = 0;
  if (commit(next => {
    for (const [date, session] of days) {
      if (Object.hasOwn(next.days, date)) continue;
      next.days[date] = session;
      added++;
    }
  })) {
    notify(fmt.format(added) + ' جلسه وارد شد. ' + fmt.format(days.size - added) + ' تاریخ تکراری رد شد.');
  }
});
includeHistory.addEventListener('change', updateShareText);
function ask(title, copy, callback) {
  $('#confirm-title').textContent = title;
  $('#confirm-copy').textContent = copy;
  pending = callback;
  confirmDialog.showModal();
}
function selectPlan(id, goToday) {
  state = read();
  const day = dateKey();
  const current = state.days[day];
  function select() {
    const saved = commit(next => {
      const plan = next.plans.find(item => item.id === id);
      if (plan && !next.days[day]?.done.length) next.days[day] = {...plan, done:[]};
    });
    if (saved && goToday) location.hash = 'today';
  }
  if (current?.id === id) {
    if (goToday) location.hash = 'today';
    return;
  }
  if (current?.done.length) {
    notify('برنامهٔ امروز پس از ثبت اولین حرکت ثابت می‌ماند. برای تغییر، علامت حرکت‌های ثبت‌شدهٔ امروز را بردار.');
    return;
  }
  select();
}
function addRow(move = {id:uid(), name:'', sets:3, reps:''}, moveStatus) {
  const row = document.createElement('div');
  row.className = 'fields';
  row.dataset.id = move.id;
  row.innerHTML = '<label class="field">نام حرکت<input name="move" maxlength="80" required placeholder="مثلاً اسکوات" value="' + escape(move.name) + '"></label>' +
    '<label class="field">ست<input name="sets" type="number" min="1" max="99" required value="' + move.sets + '"></label>' +
    '<label class="field">تکرار<input name="reps" dir="auto" maxlength="160" placeholder="مثلاً ۱۲–۱۵ یا ۱۰+۱۰" required value="' + escape(move.reps) + '"></label>' +
    '<button class="icon-button" type="button" data-action="remove-row" aria-label="حذف حرکت">' + icon('close') + '</button>' +
    '<label class="field category-field">دستهٔ حرکت (اختیاری)<input name="category" maxlength="40" placeholder="مثلاً پا" value="' + escape(move.category ?? '') + '"></label>';
  if (!editingSession) {
    $('#exercise-fields').append(row);
    return row;
  }

  const item = document.createElement('div');
  item.className = 'session-editor-row';
  item.dataset.id = move.id;
  item.dataset.status = moveStatus ?? 'done';
  const preview = document.createElement('div');
  preview.dataset.exercisePreview = '';
  const fields = document.createElement('details');
  const summary = document.createElement('summary');
  summary.textContent = 'جزئیات حرکت';
  fields.open = !move.name;
  fields.append(summary, row);
  item.append(preview, fields);
  $('#exercise-fields').append(item);
  renderSessionExercise(item);
  return row;
}
function readExercise(row) {
  return {
    id:row.dataset.id,
    name:row.querySelector('[name=move]').value.trim(),
    category:row.querySelector('[name=category]').value.trim(),
    sets:Number(row.querySelector('[name=sets]').value),
    reps:row.querySelector('[name=reps]').value.trim()
  };
}
function renderSessionExercise(row) {
  const move = readExercise(row);
  move.name ||= 'حرکت جدید';
  const {status} = row.dataset;
  row.querySelector('[data-exercise-preview]').innerHTML = exercise(move, true, status === 'done', status === 'skipped');
}
form.addEventListener('change', event => {
  const row = event.target.closest('.session-editor-row');
  if (!row || !event.target.matches('[data-move]')) return;
  row.dataset.status = event.target.checked ? 'done' : 'pending';
  renderSessionExercise(row);
  row.querySelector('[data-move]').focus({preventScroll:true});
});
form.addEventListener('input', event => {
  if (!event.target.closest('.fields')) return;
  const row = event.target.closest('.session-editor-row');
  if (row) renderSessionExercise(row);
});
form.addEventListener('invalid', event => {
  const details = event.target.closest('.session-editor-row details');
  if (details) details.open = true;
}, true);

function openEditor(plan, date, isNewSession = false) {
  editingSession = isNewSession ? {date:null} : date ? {date, original:JSON.stringify(plan)} : null;
  const sessionMode = Boolean(editingSession);
  editing = plan?.id ?? null;
  $('#editor-title').textContent = isNewSession ? 'ثبت جلسه از برنامه' : date ? 'ویرایش جلسه' : editing ? 'ویرایش برنامه' : 'برنامهٔ جدید';
  $('#editor-save').textContent = sessionMode ? 'ذخیرهٔ جلسه' : 'ذخیرهٔ برنامه';
  $('#editor-error').textContent = '';
  $('#session-date-field').hidden = !sessionMode;
  const dateInput = form.elements.sessionDate;
  dateInput.disabled = !sessionMode;
  dateInput.required = sessionMode;
  dateInput.max = date && date > dateKey() ? date : dateKey();
  dateInput.value = date ?? '';
  $('#saved-move-field').hidden = !sessionMode || !state.plans.length;
  savedMove.innerHTML = '<option value="">انتخاب حرکت</option>' + state.plans.map(item =>
    '<optgroup label="' + escape(item.name) + '">' + item.exercises.map((move, index) =>
      '<option value="' + escape(JSON.stringify([item.id, index])) + '">' + escape(move.name) + '</option>'
    ).join('') + '</optgroup>'
  ).join('');
  form.elements.title.value = plan?.name ?? '';
  $('#exercise-fields').replaceChildren();
  if (plan) plan.exercises.forEach(move => {
    const status = isNewSession || plan.done?.includes(move.id) ? 'done' : plan.skipped?.includes(move.id) ? 'skipped' : 'pending';
    addRow(move, status);
  });
  else addRow();
  editor.showModal();
}
logWorkout.addEventListener('submit', event => {
  event.preventDefault();
  const selected = state.plans.find(plan => plan.id === logWorkout.elements.plan.value);
  if (selected) openEditor(selected, null, true);
});
savedMove.addEventListener('change', () => {
  if (!savedMove.value) return;
  const [id, index] = JSON.parse(savedMove.value);
  const move = state.plans.find(plan => plan.id === id)?.exercises[index];
  savedMove.value = '';
  if (move) addRow({...move, id:uid()}, 'done').closest('.session-editor-row').querySelector('[data-move]').focus();
});
document.querySelectorAll('[data-icon]').forEach(node => { node.innerHTML = icon(node.dataset.icon); });
document.addEventListener('click', event => {
  const button = event.target.closest('button[data-action]');
  if (!button) return;
  const {action, id} = button.dataset;
  if (action === 'add') openEditor();
  if (action === 'edit') openEditor(state.plans.find(plan => plan.id === id));
  if (action === 'close') editor.close();
  if (action === 'share-plan') {
    const plan = state.plans.find(plan => plan.id === id);
    if (plan) openShare(plan);
  }
  if (action === 'edit-session' && state.days[id]) openEditor(state.days[id], id);
  if (action === 'delete-session' && state.days[id]) {
    const original = JSON.stringify(state.days[id]);
    ask('حذف جلسه', 'جلسهٔ ' + displayDate(id) + ' از تاریخچه حذف می‌شود.', () => {
      commit(next => {
        if (JSON.stringify(next.days[id]) !== original) {
          notify('جلسه تغییر کرده است. دوباره تلاش کن.');
          return false;
        }
        delete next.days[id];
      }, 'جلسه حذف شد.');
    });
  }
  if (action === 'share-history') openShare();
  if (action === 'export-history') downloadJson(exportHistory(), 'set-yard-history.json');
  if (action === 'import-history') historyFile.click();
  if (action === 'close-share') shareDialog.close();
  if (action === 'copy-share') copyShare();
  if (action === 'send-share') sendShare();
  if (action === 'download-plan' && sharedPlan) downloadJson(exportPlan(sharedPlan), 'set-yard-plan.json');
  if (action === 'import-plan') planFile.click();
  if (action === 'skip-move') {
    const row = button.closest('.session-editor-row');
    if (row) {
      row.dataset.status = row.dataset.status === 'skipped' ? 'pending' : 'skipped';
      renderSessionExercise(row);
      row.querySelector('.skip-move').focus({preventScroll:true});
    } else updateMoveStatus(id, 'toggle-skip', 'button.skip-move');
  }
  if (action === 'add-row') addRow().querySelector('input').focus();
  if (action === 'remove-row') {
    const rows = $('#exercise-fields');
    if (rows.children.length > 1) (button.closest('.session-editor-row') ?? button.closest('.fields')).remove();
    else $('#editor-error').textContent = 'دست‌کم یک حرکت لازم است.';
  }
  if (action === 'select' || action === 'start') selectPlan(id, action === 'start');
  if (action === 'delete') ask('حذف برنامه', 'این برنامه از فهرست حذف می‌شود. جلسه‌های قبلی در تاریخچه می‌مانند.', () => {
    commit(next => { next.plans = next.plans.filter(plan => plan.id !== id); }, 'برنامه حذف شد.');
  });
  if (action === 'cancel') confirmDialog.close();
  if (action === 'confirm') {
    const callback = pending;
    confirmDialog.close();
    callback?.();
  }
});
form.addEventListener('submit', event => {
  event.preventDefault();
  const name = form.elements.title.value.trim();
  const exercises = Array.from($('#exercise-fields').children, readExercise);
  if (!name || exercises.some(move => !move.name || !move.reps)) {
    $('#editor-error').textContent = 'نام برنامه، نام حرکت‌ها و تکرار هر حرکت را وارد کن.';
    return;
  }
  const plan = {id:editing ?? uid(), name, exercises};
  if (editingSession) {
    saveSession(plan);
    return;
  }
  if (commit(next => {
    const index = next.plans.findIndex(item => item.id === plan.id);
    if (index < 0) next.plans.push(plan);
    else next.plans[index] = plan;
    const day = next.days[dateKey()];
    if (day?.id === plan.id && !day.done.length) {
      const skipped = (day.skipped ?? []).filter(id => plan.exercises.some(move => move.id === id));
      next.days[dateKey()] = {...plan, done:[], skipped};
    }
  }, 'برنامه ذخیره شد.')) editor.close();
});
function saveSession(plan) {
  const error = $('#editor-error');
  error.textContent = '';
  const {date, original} = editingSession;
  const destination = form.elements.sessionDate.value;
  const done = [];
  const skipped = [];
  Array.from($('#exercise-fields').children).forEach((row, index) => {
    const {status} = row.dataset;
    if (status === 'done') done.push(plan.exercises[index].id);
    if (status === 'skipped') skipped.push(plan.exercises[index].id);
  });
  if (!done.length) {
    error.textContent = 'برای ذخیرهٔ جلسه، دست‌کم یک حرکت را انجام‌شده علامت بزن.';
    return;
  }
  const saved = commit(next => {
    if (date && JSON.stringify(next.days[date]) !== original) {
      error.textContent = 'جلسه تغییر کرده است. پنجره را ببند و دوباره جلسه را باز کن.';
      return false;
    }
    if (destination !== date && Object.hasOwn(next.days, destination)) {
      error.textContent = 'برای این تاریخ یک جلسه وجود دارد. تاریخ دیگری انتخاب کن.';
      return false;
    }
    if (date) delete next.days[date];
    next.days[destination] = {...plan, done, skipped};
  }, 'جلسه ذخیره شد.');
  if (saved) editor.close();
  else if (!error.textContent) error.textContent = 'ذخیره‌سازی در این مرورگر ممکن نبود.';
}
let renderedDay = dateKey();
$('#session').addEventListener('change', event => {
  const {move} = event.target.dataset;
  if (move) updateMoveStatus(move, event.target.checked ? 'done' : 'pending', 'input[data-move]');
});
function updateMoveStatus(move, status, focusSelector) {
  const day = dateKey();
  if (day !== renderedDay) {
    refresh();
    return;
  }
  commit(next => {
    const session = next.days[day];
    if (!session?.exercises.some(item => item.id === move)) return;
    if (status === 'toggle-skip') {
      if (session.done.includes(move)) return;
      const skipped = session.skipped ?? [];
      session.skipped = skipped.includes(move) ? skipped.filter(id => id !== move) : [...skipped, move];
      return;
    }
    session.done = session.done.filter(id => id !== move);
    session.skipped = (session.skipped ?? []).filter(id => id !== move);
    if (status === 'done') session.done.push(move);
  });
  Array.from($('#session').querySelectorAll(focusSelector))
    .find(control => (control.dataset.id ?? control.dataset.move) === move)?.focus({preventScroll:true});
}
function refresh() {
  state = read();
  renderedDay = dateKey();
  render();
}
window.addEventListener('hashchange', route);
window.addEventListener('storage', event => { if (event.key === key || event.key === null) refresh(); });
window.addEventListener('focus', refresh);
setInterval(() => { if (renderedDay !== dateKey()) refresh(); }, 15000);
refresh();
route();
