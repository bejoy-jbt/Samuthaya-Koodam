const loginPanel = document.querySelector('#login-panel');
const adminPanel = document.querySelector('#admin-panel');
const loginMessage = document.querySelector('#login-message');
const adminMessage = document.querySelector('#admin-message');
const cards = document.querySelector('#booking-cards');
const detailDialog = document.querySelector('#detail-dialog');
const eventNames = {
  wedding: 'Wedding', reception: 'Reception', family: 'Family celebration',
  cultural: 'Cultural event', corporate: 'Corporate event', goat_feast: 'Goat feast', other: 'Other'
};
let allBookings = [];
let currentPage = 1;
let pageSize = 5;

async function api(url, options = {}) {
  const response = await fetch(url, {
    credentials: 'same-origin',
    ...options,
    headers: { ...(options.body ? { 'Content-Type': 'application/json' } : {}), ...(options.headers || {}) }
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw Object.assign(new Error(result.error || `Request failed (${response.status}).`), { status: response.status });
  return result;
}

function showLogin(message = '') {
  loginPanel.classList.remove('hidden');
  adminPanel.classList.add('hidden');
  if (message) {
    loginMessage.textContent = message;
    loginMessage.className = 'message error';
  }
}

function showAdmin() {
  loginPanel.classList.add('hidden');
  adminPanel.classList.remove('hidden');
  loadBookings();
}

function formatDate(value) {
  return new Intl.DateTimeFormat('en-IN', { dateStyle: 'full', timeZone: 'UTC' }).format(new Date(`${value}T12:00:00Z`));
}

function filteredBookings() {
  const from = document.querySelector('#filter-from').value;
  const to = document.querySelector('#filter-to').value;
  const status = document.querySelector('#filter-status').value;
  return allBookings.filter((booking) => (!from || booking.date >= from)
    && (!to || booking.date <= to)
    && (status === 'all' || booking.status === status));
}

function showBookingDetails(booking) {
  document.querySelector('#detail-title').textContent = `${eventNames[booking.eventType] || booking.eventType} · Booking details`;
  document.querySelector('#detail-date').textContent = formatDate(booking.date);
  document.querySelector('#detail-status').textContent = booking.status[0].toUpperCase() + booking.status.slice(1);
  document.querySelector('#detail-name').textContent = booking.name;
  document.querySelector('#detail-event').textContent = eventNames[booking.eventType] || booking.eventType;
  document.querySelector('#detail-created').textContent = new Date(booking.createdAt).toLocaleString();
  document.querySelector('#detail-description').textContent = booking.description;
  const phone = document.querySelector('#detail-phone');
  const phoneLink = document.createElement('a');
  phoneLink.href = `tel:${booking.phone.replace(/[^+\d]/g, '')}`;
  phoneLink.textContent = booking.phone;
  phone.replaceChildren(phoneLink);
  detailDialog.showModal();
}

function renderBookings() {
  const matches = filteredBookings();
  const pageCount = Math.max(1, Math.ceil(matches.length / pageSize));
  currentPage = Math.min(currentPage, pageCount);
  const start = (currentPage - 1) * pageSize;
  const visible = matches.slice(start, start + pageSize);
  cards.replaceChildren();
  document.querySelector('#booking-stats').textContent = `${allBookings.length} total booking${allBookings.length === 1 ? '' : 's'} · newest requests first`;
  document.querySelector('#results-summary').textContent = matches.length
    ? `Showing ${start + 1}–${start + visible.length} of ${matches.length} matching bookings`
    : 'No bookings match these filters';
  document.querySelector('#page-indicator').textContent = `Page ${currentPage} of ${pageCount}`;
  document.querySelector('#page-prev').disabled = currentPage <= 1;
  document.querySelector('#page-next').disabled = currentPage >= pageCount;
  document.querySelector('#pagination').classList.toggle('hidden', matches.length <= pageSize);

  if (!visible.length) {
    const empty = document.createElement('div');
    empty.className = 'empty';
    empty.textContent = allBookings.length ? 'Try changing the date or status filters.' : 'No booking requests yet.';
    cards.append(empty);
    return;
  }

  visible.forEach((booking) => {
    const card = document.createElement('article');
    card.className = 'booking-card';
    const date = document.createElement('div');
    const dateTitle = document.createElement('div');
    dateTitle.className = 'booking-date';
    dateTitle.textContent = formatDate(booking.date);
    const submitted = document.createElement('div');
    submitted.className = 'booking-time';
    submitted.textContent = `Requested ${new Date(booking.createdAt).toLocaleString()}`;
    const badge = document.createElement('span');
    badge.className = `badge ${booking.status}`;
    badge.textContent = booking.status;
    date.append(dateTitle, submitted, badge);

    const details = document.createElement('div');
    details.className = 'details';
    const name = document.createElement('h3');
    name.textContent = booking.name;
    const phone = document.createElement('p');
    const phoneLink = document.createElement('a');
    phoneLink.href = `tel:${booking.phone.replace(/[^+\d]/g, '')}`;
    phoneLink.textContent = booking.phone;
    phone.append('Phone: ', phoneLink);
    const type = document.createElement('p');
    type.textContent = `Event: ${eventNames[booking.eventType] || booking.eventType}`;
    const viewDetails = document.createElement('button');
    viewDetails.className = 'detail-button';
    viewDetails.type = 'button';
    viewDetails.textContent = 'View full details';
    viewDetails.addEventListener('click', () => showBookingDetails(booking));
    details.append(name, phone, type, viewDetails);

    const actions = document.createElement('div');
    actions.className = 'actions';
    if (booking.status === 'reserved') {
      const confirm = document.createElement('button');
      confirm.className = 'button';
      confirm.type = 'button';
      confirm.textContent = 'Confirm';
      confirm.addEventListener('click', () => updateBooking(booking.id, 'confirmed'));
      actions.append(confirm);
    }
    if (booking.status !== 'cancelled') {
      const cancel = document.createElement('button');
      cancel.className = 'button outline';
      cancel.type = 'button';
      cancel.textContent = 'Cancel & release date';
      cancel.addEventListener('click', () => updateBooking(booking.id, 'cancelled'));
      actions.append(cancel);
    }
    if (!actions.childElementCount) actions.textContent = 'Date released';
    card.append(date, details, actions);
    cards.append(card);
  });
}

async function loadBookings() {
  document.querySelector('#booking-stats').textContent = 'Loading bookings…';
  adminMessage.textContent = '';
  try {
    const { bookings } = await api('/api/admin/bookings');
    allBookings = bookings.sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.date.localeCompare(a.date));
    currentPage = 1;
    renderBookings();
  } catch (error) {
    if (error.status === 401) showLogin('Your admin session ended. Sign in again.');
    else adminMessage.textContent = error.message;
  }
}

async function updateBooking(id, status) {
  if (status === 'cancelled' && !window.confirm('Cancel this booking and make the date available again?')) return;
  adminMessage.textContent = status === 'cancelled' ? 'Releasing the date…' : 'Confirming booking…';
  try {
    await api('/api/admin/bookings', { method: 'PATCH', body: JSON.stringify({ id, status }) });
    await loadBookings();
    adminMessage.textContent = status === 'cancelled' ? 'Booking cancelled. The date is available again.' : 'Booking confirmed. The date remains blocked.';
    adminMessage.className = 'message success';
  } catch (error) {
    adminMessage.textContent = error.message;
    adminMessage.className = 'message error';
  }
}

document.querySelector('#booking-filters').addEventListener('submit', (event) => {
  event.preventDefault();
  const from = document.querySelector('#filter-from').value;
  const to = document.querySelector('#filter-to').value;
  if (from && to && from > to) {
    adminMessage.textContent = 'The start date must be before the end date.';
    adminMessage.className = 'message error';
    return;
  }
  currentPage = 1;
  adminMessage.textContent = '';
  renderBookings();
});
document.querySelector('#clear-filters').addEventListener('click', () => {
  document.querySelector('#booking-filters').reset();
  currentPage = 1;
  adminMessage.textContent = '';
  renderBookings();
});
document.querySelector('#page-size').addEventListener('change', (event) => {
  pageSize = Number(event.currentTarget.value) === 10 ? 10 : 5;
  currentPage = 1;
  renderBookings();
});
document.querySelector('#page-prev').addEventListener('click', () => {
  if (currentPage > 1) { currentPage -= 1; renderBookings(); }
});
document.querySelector('#page-next').addEventListener('click', () => {
  if (currentPage < Math.ceil(filteredBookings().length / pageSize)) { currentPage += 1; renderBookings(); }
});
document.querySelector('#detail-close').addEventListener('click', () => detailDialog.close());
detailDialog.addEventListener('click', (event) => { if (event.target === detailDialog) detailDialog.close(); });

document.querySelector('#login-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  loginMessage.textContent = 'Signing in…';
  loginMessage.className = 'message';
  const body = Object.fromEntries(new FormData(form).entries());
  try {
    await api('/api/admin/login', { method: 'POST', body: JSON.stringify(body) });
    form.reset();
    showAdmin();
  } catch (error) {
    loginMessage.textContent = error.message;
    loginMessage.className = 'message error';
  }
});

document.querySelector('#refresh-bookings').addEventListener('click', loadBookings);
document.querySelector('#logout').addEventListener('click', async () => {
  try { await api('/api/admin/logout', { method: 'POST' }); } catch { /* session may already be gone */ }
  showLogin();
});

api('/api/admin/status').then(({ configured }) => {
  document.querySelector('#config-warning').classList.toggle('hidden', configured);
  if (!configured) document.querySelector('#login-form button[type="submit"]').disabled = true;
});
api('/api/admin/bookings').then(({ bookings }) => {
  if (Array.isArray(bookings)) showAdmin();
}).catch(() => showLogin());
