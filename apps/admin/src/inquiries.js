import { store } from './store.js';
import { listContactSubmissions, listWebsiteRequests, updateContactSubmission, updateWebsiteRequest } from './supabase.js';

const $ = (selector, context = document) => context.querySelector(selector);
const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
const callbackLabels = { new: 'New', in_progress: 'Contacted', completed: 'Closed' };
const callbackValues = { New: 'new', Contacted: 'in_progress', Closed: 'completed' };
const projectStatuses = ['new', 'contacted', 'closed'];

function submittedAt(value) {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleString();
}

function telLink(value) {
  const phone = String(value ?? '').trim();
  if (!phone) return '—';
  const safePhone = phone.replace(/[^+\d(). -]/g, '');
  return safePhone ? `<a href="tel:${esc(safePhone)}">${esc(phone)}</a>` : esc(phone);
}

function renderStatus(row, canEdit, kind) {
  const current = kind === 'callback' ? callbackLabels[row.status] : row.status;
  if (!canEdit) return esc(current || row.status || 'New');
  const options = kind === 'callback'
    ? [['New', 'New'], ['Contacted', 'Contacted'], ['Closed', 'Closed']]
    : projectStatuses.map(value => [value, value[0].toUpperCase() + value.slice(1)]);
  if (current && !options.some(([value]) => value === current)) {
    options.push([current, `Existing status: ${current}`]);
  }
  return `<select data-inquiry-status="${esc(row.id)}" data-kind="${kind}" aria-label="Update status for ${esc(row.name)}">${options.map(([value, label]) => `<option value="${esc(value)}" ${value === current ? 'selected' : ''}>${esc(label)}</option>`).join('')}</select>`;
}

function controls(route, title, statuses) {
  return `<div class="bar"><input type="search" id="${route}-q" placeholder="Search name, phone, email…" aria-label="Search ${title}"><select id="${route}-status" aria-label="Filter ${title} by status"><option value="">All statuses</option>${statuses.map(([value, label]) => `<option value="${value}">${label}</option>`).join('')}</select><select id="${route}-date-sort" aria-label="Sort ${title} by submitted date"><option value="desc">Newest first</option><option value="asc">Oldest first</option></select></div><div class="tw"><table class="inquiry-table" id="${route}-table"></table></div>`;
}

function initList({ route, collection, kind, title, headers, columns, toast }) {
  const canRead = store.can('read', collection);
  const canEdit = store.can('edit', collection);
  const table = $(`#${route}-table`);
  const search = $(`#${route}-q`);
  const statusFilter = $(`#${route}-status`);
  const dateSort = $(`#${route}-date-sort`);
  let rows = [];
  let requestId = 0;
  let loadingError = '';

  const render = () => {
    const header = `<thead><tr>${headers.map(headerText => `<th>${headerText}</th>`).join('')}</tr></thead>`;
    if (!canRead) {
      table.innerHTML = `${header}<tbody><tr><td colspan="${headers.length}" class="em">Your role cannot view ${title.toLowerCase()}.</td></tr></tbody>`;
      return;
    }
    if (loadingError) {
      table.innerHTML = `${header}<tbody><tr><td colspan="${headers.length}" class="em">${esc(loadingError)}</td></tr></tbody>`;
      return;
    }
    const query = search.value.trim().toLowerCase();
    const selectedStatus = statusFilter.value;
    const direction = dateSort.value === 'asc' ? 1 : -1;
    const matching = rows.filter(row => {
      const displayedStatus = kind === 'callback' ? callbackLabels[row.status] || row.status : row.status;
      const searchable = [row.name, row.phone, row.email, row.company, row.project_type, row.message, row.preferred_time, displayedStatus].join(' ').toLowerCase();
      const filterStatus = kind === 'callback' ? callbackLabels[row.status] : row.status;
      return (!selectedStatus || selectedStatus === filterStatus) && (!query || searchable.includes(query));
    }).sort((left, right) => direction * String(left.created_at || '').localeCompare(String(right.created_at || '')));

    const emptyMessage = rows.length ? 'No records match your search or filters.' : `No ${title.toLowerCase()} have been submitted yet.`;
    table.innerHTML = `${header}<tbody>${matching.length ? matching.map(row => `<tr>${columns(row, canEdit)}</tr>`).join('') : `<tr><td colspan="${headers.length}" class="em">${emptyMessage}</td></tr>`}</tbody>`;
  };

  const load = async () => {
    const currentRequest = ++requestId;
    loadingError = '';
    table.innerHTML = `<thead><tr>${headers.map(headerText => `<th>${headerText}</th>`).join('')}</tr></thead><tbody><tr><td colspan="${headers.length}" class="em" role="status" aria-live="polite">Loading ${title.toLowerCase()}…</td></tr></tbody>`;
    if (!canRead) { render(); return; }
    try {
      const result = store.remote
        ? (kind === 'callback' ? await listWebsiteRequests() : await listContactSubmissions())
        : store.list(collection);
      if (currentRequest !== requestId) return;
      rows = kind === 'callback' ? result.filter(row => row.request_type === 'callback') : result;
    } catch (error) {
      if (currentRequest !== requestId) return;
      rows = [];
      loadingError = `Could not load ${title.toLowerCase()}: ${error.message}`;
    }
    if (currentRequest === requestId) render();
  };

  table.addEventListener('change', async event => {
    const select = event.target.closest('[data-inquiry-status]');
    if (!select) return;
    const row = rows.find(item => item.id === select.dataset.inquiryStatus);
    if (!row) return;
    const nextStatus = kind === 'callback' ? callbackValues[select.value] : select.value;
    const previousStatus = row.status;
    select.disabled = true;
    try {
      if (store.remote) {
        if (kind === 'callback') await updateWebsiteRequest(row.id, nextStatus);
        else await updateContactSubmission(row.id, { status: nextStatus });
      }
      row.status = nextStatus;
      const currentRecords = store.list(collection);
      const updatedRecords = currentRecords.some(item => item.id === row.id)
        ? currentRecords.map(item => item.id === row.id ? { ...item, status: nextStatus } : item)
        : [...currentRecords, { ...row, status: nextStatus }];
      store.setLocal(collection, updatedRecords);
      toast('Inquiry status updated.');
    } catch (error) {
      row.status = previousStatus;
      toast(`Could not update inquiry status: ${error.message}`, false);
    }
    render();
  });
  [search, statusFilter, dateSort].forEach(element => element.addEventListener(element === search ? 'input' : 'change', render));
  return load;
}

export function initInquiries({ mkSection, toast, RENDER }) {
  mkSection('phone-callback', 'Phone Call Back', controls('callback', 'phone callbacks', [['New', 'New'], ['Contacted', 'Contacted'], ['Closed', 'Closed']]));
  mkSection('start-project', 'Start a Project', controls('project', 'project enquiries', projectStatuses.map(value => [value, value[0].toUpperCase() + value.slice(1)])));

  const loadCallbacks = initList({
    route: 'callback',
    collection: 'website_requests',
    kind: 'callback',
    title: 'phone callbacks',
    headers: ['Name', 'Phone', 'Email', 'Preferred Time', 'Message', 'Submitted Date', 'Status'],
    toast,
    columns: (row, canEdit) => `<td><b>${esc(row.name)}</b></td><td>${telLink(row.phone)}</td><td>${esc(row.email || '—')}</td><td>${esc(row.preferred_time || '—')}</td><td>${esc(row.message || '—')}</td><td>${esc(submittedAt(row.created_at))}</td><td>${renderStatus(row, canEdit, 'callback')}</td>`,
  });
  const loadProjects = initList({
    route: 'project',
    collection: 'contact_submissions',
    kind: 'project',
    title: 'project enquiries',
    headers: ['Name', 'Phone', 'Email', 'Company', 'Project Type', 'Message', 'Submitted Date', 'Status'],
    toast,
    columns: (row, canEdit) => `<td><b>${esc(row.name)}</b></td><td>${telLink(row.phone)}</td><td>${esc(row.email || '—')}</td><td>${esc(row.company || '—')}</td><td>${esc(row.project_type || '—')}</td><td>${esc(row.message || '—')}</td><td>${esc(submittedAt(row.created_at))}</td><td>${renderStatus(row, canEdit, 'project')}</td>`,
  });
  RENDER['phone-callback'] = loadCallbacks;
  RENDER['start-project'] = loadProjects;
}
