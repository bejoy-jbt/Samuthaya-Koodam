const copy = {
  ta: { title: 'சமுதாயக் கூடம் — மரபும் மகிழ்வும் கூடும் இடம்', description: 'சமுதாயக் கூடம் — மரபும் மகிழ்வும் கூடும் இடம்.' },
  en: { title: 'Samuthaya Koodam — Where heritage and happiness meet', description: 'Samuthaya Koodam — a place for gathering and celebrating.' }
};

const categorySets = {
  garden: new Set([1, 2, 4, 6, 7, 10, 13, 16, 19, 20, 22, 23, 26, 27, 28, 29, 37, 40, 41, 42, 45, 47, 53]),
  hall: new Set([8, 12, 14, 18, 24, 30, 32, 33, 34, 36, 43, 44, 46, 48, 49, 50, 52])
};
const categoryNames = {
  all: { ta: 'அனைத்துப் படங்கள்', en: 'All photos' },
  hall: { ta: 'விழா அரங்கம்', en: 'Celebration hall' },
  garden: { ta: 'முற்றமும் தோட்டமும்', en: 'Courtyard & garden' },
  family: { ta: 'குடும்பக் கூடுகை', en: 'Family gatherings' }
};

const galleryTrack = document.querySelector('#gallery-track');
const galleryViewport = document.querySelector('#gallery-viewport');
const galleryFilters = document.querySelector('#gallery-filters');
const heroSlides = document.querySelector('#hero-slides');
const heroDots = document.querySelector('#hero-dots');
const lightbox = document.querySelector('#lightbox');
const lightboxImage = document.querySelector('#lightbox-image');
const brokenImage = 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 600"%3E%3Crect width="800" height="600" fill="%23d8d0c1"/%3E%3Cpath d="M0 480 240 230l160 165 115-120 285 325H0" fill="%23b3a58c"/%3E%3Ccircle cx="600" cy="145" r="60" fill="%23c7b38f"/%3E%3C/svg%3E';
let photos = [];
let galleryPhotos = [];
let galleryIndex = 0;
let heroIndex = 0;
let modalIndex = 0;
let modalPhotos = [];
let heroTimer;
let dragStartX = 0;
let dragStartY = 0;
let calendarYear;
let calendarMonth;
let calendarInitialized = false;
let calendarToday = '';
let reservedDates = new Set();

function currentLanguage() { return document.documentElement.lang === 'en' ? 'en' : 'ta'; }
function monthKey(year = calendarYear, month = calendarMonth) { return `${year}-${String(month + 1).padStart(2, '0')}`; }
function dateKey(year, month, day) { return `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`; }
function displayDate(iso) {
  return new Intl.DateTimeFormat(currentLanguage() === 'en' ? 'en-IN' : 'ta-IN', {
    dateStyle: 'full', timeZone: 'UTC'
  }).format(new Date(`${iso}T12:00:00Z`));
}
function categoryFor(index) {
  const number = index + 1;
  if (categorySets.garden.has(number)) return 'garden';
  if (categorySets.hall.has(number)) return 'hall';
  return 'family';
}
function categoryName(category) { return categoryNames[category][currentLanguage()]; }
function slideCount(value) { return String(value + 1).padStart(2, '0'); }
function visibleCards() { return window.matchMedia('(max-width: 680px)').matches ? 1 : window.matchMedia('(max-width: 900px)').matches ? 2 : 3; }

function setLanguage(language) {
  const lang = language === 'en' ? 'en' : 'ta';
  document.documentElement.lang = lang;
  document.body.classList.toggle('ta', lang === 'ta');
  document.title = copy[lang].title;
  document.querySelector('meta[name="description"]').content = copy[lang].description;
  document.querySelectorAll('[data-en], [data-ta]').forEach((element) => {
    const value = element.dataset[lang];
    if (value !== undefined) element.innerHTML = value;
  });
  document.querySelectorAll('[data-lang]').forEach((button) => {
    const active = button.dataset.lang === lang;
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', String(active));
  });
  galleryFilters.querySelectorAll('[data-category]').forEach((button) => {
    button.textContent = categoryName(button.dataset.category);
  });
  galleryTrack.querySelectorAll('.gallery-category').forEach((label) => {
    label.textContent = categoryName(label.dataset.category);
  });
  document.querySelectorAll('[data-placeholder-ta]').forEach((element) => {
    element.placeholder = element.dataset[`placeholder${lang === 'en' ? 'En' : 'Ta'}`];
  });
  if (calendarInitialized) renderCalendar();
  updateSelectedBookingDate();
  if (lightbox.open) updateLightbox();
}

document.querySelectorAll('[data-lang]').forEach((button) => button.addEventListener('click', () => setLanguage(button.dataset.lang)));
document.querySelector('.menu-button').addEventListener('click', (event) => {
  const nav = document.querySelector('#main-nav');
  const isOpen = nav.classList.toggle('open');
  event.currentTarget.setAttribute('aria-expanded', String(isOpen));
  event.currentTarget.textContent = isOpen ? '×' : '☰';
});
document.querySelectorAll('#main-nav a').forEach((link) => link.addEventListener('click', () => {
  document.querySelector('#main-nav').classList.remove('open');
  document.querySelector('.menu-button').setAttribute('aria-expanded', 'false');
  document.querySelector('.menu-button').textContent = '☰';
}));

const weekdayNames = {
  ta: ['ஞாயி', 'திங்', 'செவ்', 'புத', 'வியா', 'வெள்', 'சனி'],
  en: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
};

function updateSelectedBookingDate() {
  const input = document.querySelector('#booking-date');
  const label = document.querySelector('#booking-selected');
  if (!input || !label) return;
  if (input.value) label.textContent = currentLanguage() === 'en' ? `Selected date: ${displayDate(input.value)}` : `தேர்ந்தெடுத்த நாள்: ${displayDate(input.value)}`;
  else label.textContent = currentLanguage() === 'en' ? 'Select a date to continue.' : 'முன்பதிவுக்கு ஒரு தேதியைத் தேர்ந்தெடுக்கவும்.';
}

function renderCalendar() {
  const grid = document.querySelector('#calendar-grid');
  if (!grid || !calendarInitialized) return;
  const lang = currentLanguage();
  document.querySelector('#calendar-month').textContent = new Intl.DateTimeFormat(lang === 'en' ? 'en-IN' : 'ta-IN', {
    month: 'long', year: 'numeric', timeZone: 'UTC'
  }).format(new Date(Date.UTC(calendarYear, calendarMonth, 1, 12)));
  grid.replaceChildren();
  weekdayNames[lang].forEach((name) => {
    const label = document.createElement('span');
    label.className = 'calendar-weekday';
    label.setAttribute('role', 'columnheader');
    label.textContent = name;
    grid.append(label);
  });
  const firstWeekday = new Date(Date.UTC(calendarYear, calendarMonth, 1)).getUTCDay();
  const days = new Date(Date.UTC(calendarYear, calendarMonth + 1, 0)).getUTCDate();
  for (let blank = 0; blank < firstWeekday; blank += 1) {
    const spacer = document.createElement('span');
    spacer.className = 'calendar-day empty';
    spacer.setAttribute('role', 'gridcell');
    grid.append(spacer);
  }
  for (let day = 1; day <= days; day += 1) {
    const date = dateKey(calendarYear, calendarMonth, day);
    const isReserved = reservedDates.has(date);
    const isPast = Boolean(calendarToday && date < calendarToday);
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `calendar-day${isReserved ? ' reserved' : ''}${document.querySelector('#booking-date').value === date ? ' selected' : ''}`;
    button.textContent = String(day);
    button.disabled = isReserved || isPast;
    button.setAttribute('role', 'gridcell');
    if (isReserved) {
      const bookedTooltip = lang === 'en' ? 'This date is already booked.' : 'இந்த தேதி ஏற்கனவே முன்பதிவு செய்யப்பட்டுள்ளது.';
      button.title = bookedTooltip;
      button.dataset.tooltip = bookedTooltip;
    }
    button.setAttribute('aria-label', `${displayDate(date)}${isReserved ? (lang === 'en' ? ', reserved' : ', ஒதுக்கப்பட்டுள்ளது') : ''}`);
    button.setAttribute('aria-pressed', String(document.querySelector('#booking-date').value === date));
    button.addEventListener('click', () => {
      document.querySelector('#booking-date').value = date;
      document.querySelector('#booking-status').textContent = '';
      document.querySelector('#booking-status').className = 'booking-status';
      updateSelectedBookingDate();
      renderCalendar();
    });
    grid.append(button);
  }
  const [todayYear, todayMonth] = (calendarToday || dateKey(calendarYear, calendarMonth, 1)).split('-').map(Number);
  document.querySelector('#calendar-prev').disabled = calendarYear < todayYear || (calendarYear === todayYear && calendarMonth + 1 <= todayMonth);
}

async function loadAvailability(options = {}) {
  const queryMonth = calendarInitialized ? monthKey() : monthKey(new Date().getFullYear(), new Date().getMonth());
  try {
    const response = await fetch(`/api/availability?month=${queryMonth}`, { cache: 'no-store' });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || 'Could not load dates.');
    if (!calendarInitialized) {
      calendarToday = result.today;
      const [year, month] = calendarToday.split('-').map(Number);
      calendarYear = year;
      calendarMonth = month - 1;
      calendarInitialized = true;
      if (queryMonth !== monthKey()) return loadAvailability(options);
    }
    if (queryMonth !== monthKey()) return;
    calendarToday = result.today;
    reservedDates = new Set(result.reservedDates);
    renderCalendar();
    return true;
  } catch (error) {
    const status = document.querySelector('#booking-status');
    if (status && !options.quiet) {
      status.textContent = currentLanguage() === 'en' ? 'Availability could not be loaded. Refresh the page and try again.' : 'தேதிகளை ஏற்ற முடியவில்லை. பக்கத்தைப் புதுப்பித்து மீண்டும் முயற்சிக்கவும்.';
      status.className = 'booking-status error';
    }
    return false;
  }
}

document.querySelector('#calendar-prev').addEventListener('click', () => {
  if (!calendarInitialized) return;
  calendarMonth -= 1;
  if (calendarMonth < 0) { calendarMonth = 11; calendarYear -= 1; }
  loadAvailability();
});
document.querySelector('#calendar-next').addEventListener('click', () => {
  if (!calendarInitialized) return;
  calendarMonth += 1;
  if (calendarMonth > 11) { calendarMonth = 0; calendarYear += 1; }
  loadAvailability();
});

const translatedBookingErrors = {
  'Enter your name.': 'உங்கள் பெயரை உள்ளிடுங்கள்.',
  'Enter a valid phone number.': 'சரியான தொலைபேசி எண்ணை உள்ளிடுங்கள்.',
  'Choose an event type.': 'நிகழ்வு வகையைத் தேர்ந்தெடுக்கவும்.',
  'Add a short description of your event.': 'நிகழ்வின் சுருக்கமான விளக்கத்தைச் சேர்க்கவும்.',
  'Choose a valid date today or later.': 'இன்றைய அல்லது அதற்குப் பிறகான சரியான தேதியைத் தேர்ந்தெடுக்கவும்.',
  'That date has already been reserved. Please choose another date.': 'இந்தத் தேதி ஏற்கனவே ஒதுக்கப்பட்டுள்ளது. வேறு தேதியைத் தேர்ந்தெடுக்கவும்.'
};

document.querySelector('#booking-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const status = document.querySelector('#booking-status');
  const date = document.querySelector('#booking-date').value;
  if (!date) {
    status.textContent = currentLanguage() === 'en' ? 'Select an available date first.' : 'முதலில் கிடைக்கும் தேதியைத் தேர்ந்தெடுக்கவும்.';
    status.className = 'booking-status error';
    return;
  }
  const submit = document.querySelector('.booking-submit');
  submit.disabled = true;
  status.textContent = currentLanguage() === 'en' ? 'Reserving your date…' : 'உங்கள் தேதியை ஒதுக்குகிறோம்…';
  status.className = 'booking-status';
  try {
    const body = Object.fromEntries(new FormData(form).entries());
    const response = await fetch('/api/bookings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    const result = await response.json();
    if (!response.ok) {
      status.textContent = currentLanguage() === 'ta' ? translatedBookingErrors[result.error] || result.error : result.error;
      status.className = 'booking-status error';
      await loadAvailability();
      return;
    }
    status.textContent = currentLanguage() === 'en'
      ? 'Your date is reserved. The admin will review your request.'
      : 'உங்கள் தேதி ஒதுக்கப்பட்டது. நிர்வாகி உங்கள் கோரிக்கையைப் பரிசீலிப்பார்.';
    status.className = 'booking-status success';
    form.reset();
    document.querySelector('#booking-date').value = '';
    updateSelectedBookingDate();
    await loadAvailability();
  } catch {
    const availabilityRefreshed = await loadAvailability({ quiet: true });
    if (availabilityRefreshed && reservedDates.has(date)) {
      status.textContent = currentLanguage() === 'en'
        ? 'Your request was received and the date is reserved. The admin will review it.'
        : 'உங்கள் கோரிக்கை பெறப்பட்டது; தேதி ஒதுக்கப்பட்டுள்ளது. நிர்வாகி இதைப் பரிசீலிப்பார்.';
      status.className = 'booking-status success';
      form.reset();
      document.querySelector('#booking-date').value = '';
      updateSelectedBookingDate();
    } else {
      status.textContent = currentLanguage() === 'en'
        ? 'We could not confirm the response. Check the date availability before submitting again.'
        : 'பதிலை உறுதிப்படுத்த முடியவில்லை. மீண்டும் அனுப்புவதற்கு முன் தேதி கிடைப்பதைச் சரிபார்க்கவும்.';
      status.className = 'booking-status error';
    }
  } finally {
    submit.disabled = false;
  }
});

window.addEventListener('focus', loadAvailability);
window.setInterval(loadAvailability, 30_000);

function showHero(index) {
  if (!photos.length) return;
  heroIndex = (index + photos.length) % photos.length;
  heroSlides.querySelectorAll('.hero-slide').forEach((slide, i) => slide.classList.toggle('active', i === heroIndex));
  heroDots.querySelectorAll('.hero-dot').forEach((dot, i) => {
    dot.classList.toggle('active', i === heroIndex);
    dot.setAttribute('aria-current', i === heroIndex ? 'true' : 'false');
  });
  document.querySelector('#hero-current').textContent = slideCount(heroIndex);
}

function measureGallery() {
  const card = galleryTrack.querySelector('.gallery-card');
  if (!card) return;
  const step = card.getBoundingClientRect().width + parseFloat(getComputedStyle(galleryTrack).gap || 0);
  const maxIndex = Math.max(0, galleryPhotos.length - visibleCards());
  galleryIndex = Math.min(galleryIndex, maxIndex);
  galleryTrack.style.transform = `translateX(${-galleryIndex * step}px)`;
  const end = Math.min(galleryIndex + visibleCards(), galleryPhotos.length);
  document.querySelector('#gallery-count').textContent = `${slideCount(galleryIndex)}–${slideCount(end - 1)} / ${String(galleryPhotos.length).padStart(2, '0')}`;
  document.querySelector('#gallery-progress').style.width = `${maxIndex ? (galleryIndex / maxIndex) * 100 : 100}%`;
}

function openLightbox(list, index) {
  if (!list.length) return;
  modalPhotos = list;
  modalIndex = index;
  lightboxImage.classList.remove('zoomed');
  updateLightbox();
  if (!lightbox.open) lightbox.showModal();
}

function updateLightbox() {
  const item = modalPhotos[modalIndex];
  if (!item) return;
  lightboxImage.src = item.src;
  lightboxImage.alt = item.alt;
  document.querySelector('#lightbox-caption').textContent = categoryName(item.category);
  document.querySelector('#lightbox-number').textContent = `${slideCount(modalIndex)} / ${String(modalPhotos.length).padStart(2, '0')}`;
  lightboxImage.classList.remove('zoomed');
  document.querySelector('#lightbox-zoom').textContent = '＋';
}

function moveLightbox(direction) {
  if (!modalPhotos.length) return;
  modalIndex = (modalIndex + direction + modalPhotos.length) % modalPhotos.length;
  updateLightbox();
}

function openPageImage(image) {
  const photoIndex = photos.findIndex((src) => new URL(src, window.location.href).href === image.src);
  const allPhotos = photos.map((src, index) => ({
    src,
    category: categoryFor(index),
    alt: `Samuthaya Koodam ${categoryName(categoryFor(index))} photo ${slideCount(index)}`
  }));
  openLightbox(allPhotos, Math.max(0, photoIndex));
}

function renderGallery(category = 'all') {
  galleryPhotos = photos.map((src, index) => ({ src, index, category: categoryFor(index), alt: `Samuthaya Koodam ${categoryName(categoryFor(index))} photo ${slideCount(index)}` }))
    .filter((photo) => category === 'all' || photo.category === category);
  galleryIndex = 0;
  galleryTrack.replaceChildren();
  galleryPhotos.forEach((photo, index) => {
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'gallery-card';
    card.setAttribute('aria-label', `${categoryName(photo.category)}, ${index + 1}`);
    const image = document.createElement('img');
    image.src = photo.src;
    image.alt = photo.alt;
    image.loading = index < 4 ? 'eager' : 'lazy';
    image.onerror = () => { image.src = brokenImage; };
    const number = document.createElement('span');
    number.className = 'gallery-index';
    number.textContent = slideCount(index);
    const label = document.createElement('span');
    label.className = 'gallery-category';
    label.dataset.category = photo.category;
    label.textContent = categoryName(photo.category);
    card.append(image, number, label);
    card.addEventListener('click', () => openLightbox(galleryPhotos, index));
    galleryTrack.append(card);
  });
  galleryFilters.querySelectorAll('[data-category]').forEach((button) => {
    const active = button.dataset.category === category;
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', String(active));
  });
  measureGallery();
}

function chooseSpaceCategory(category) {
  renderGallery(category);
  document.querySelector('#gallery').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

document.querySelectorAll('.space-gallery-link').forEach((card) => {
  card.addEventListener('click', () => chooseSpaceCategory(card.dataset.galleryCategory));
  card.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      chooseSpaceCategory(card.dataset.galleryCategory);
    }
  });
});

function moveGallery(direction) {
  const maxIndex = Math.max(0, galleryPhotos.length - visibleCards());
  galleryIndex = Math.max(0, Math.min(maxIndex, galleryIndex + direction));
  measureGallery();
}

document.querySelector('#gallery-prev').addEventListener('click', () => moveGallery(-1));
document.querySelector('#gallery-next').addEventListener('click', () => moveGallery(1));
window.addEventListener('resize', measureGallery);
galleryViewport.addEventListener('pointerdown', (event) => { dragStartX = event.clientX; dragStartY = event.clientY; });
galleryViewport.addEventListener('pointerup', (event) => {
  const dx = event.clientX - dragStartX;
  const dy = event.clientY - dragStartY;
  if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy)) moveGallery(dx < 0 ? 1 : -1);
});

document.querySelector('#lightbox-close').addEventListener('click', () => lightbox.close());
document.querySelector('#lightbox-prev').addEventListener('click', () => moveLightbox(-1));
document.querySelector('#lightbox-next').addEventListener('click', () => moveLightbox(1));
document.querySelector('#lightbox-zoom').addEventListener('click', () => {
  const zoomed = lightboxImage.classList.toggle('zoomed');
  document.querySelector('#lightbox-zoom').textContent = zoomed ? '−' : '＋';
});
lightboxImage.addEventListener('click', () => document.querySelector('#lightbox-zoom').click());
lightboxImage.addEventListener('dblclick', () => document.querySelector('#lightbox-zoom').click());
lightbox.addEventListener('click', (event) => { if (event.target === lightbox) lightbox.close(); });
lightbox.addEventListener('close', () => lightboxImage.classList.remove('zoomed'));
document.addEventListener('keydown', (event) => {
  if (!lightbox.open) return;
  if (event.key === 'ArrowLeft') moveLightbox(-1);
  if (event.key === 'ArrowRight') moveLightbox(1);
});

async function loadPhotos() {
  try {
    const response = await fetch('/api/gallery');
    if (!response.ok) throw new Error('Unable to load the gallery.');
    photos = await response.json();
  } catch (error) {
    console.error(error);
    return;
  }
  if (!photos.length) return;

  document.querySelector('#hero-total').textContent = String(photos.length).padStart(2, '0');
  photos.forEach((src, index) => {
    const slide = document.createElement('div');
    slide.className = `hero-slide${index === 0 ? ' active' : ''}`;
    const image = document.createElement('img');
    image.src = src;
    image.alt = '';
    image.fetchPriority = index === 0 ? 'high' : 'low';
    image.onerror = () => { image.src = brokenImage; };
    slide.append(image);
    heroSlides.append(slide);

    const dot = document.createElement('button');
    dot.type = 'button';
    dot.className = `hero-dot${index === 0 ? ' active' : ''}`;
    dot.setAttribute('aria-label', `Show landing photo ${index + 1}`);
    dot.addEventListener('click', () => { showHero(index); startHeroTimer(); });
    heroDots.append(dot);
  });

  const filters = ['all', 'hall', 'garden', 'family'];
  filters.forEach((category) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'filter-button';
    button.dataset.category = category;
    button.textContent = categoryName(category);
    button.addEventListener('click', () => renderGallery(category));
    galleryFilters.append(button);
  });

  const selectImage = (id, index, zoomable = true) => {
    const image = document.querySelector(id);
    image.src = photos[index % photos.length];
    image.onerror = () => { image.src = brokenImage; };
    if (zoomable) {
      image.classList.add('zoomable-photo');
      image.addEventListener('click', () => openPageImage(image));
    }
  };
  const exteriorPhoto = photos.find((src) => src.includes('6a3b7828-e222-4a68-bf3e-947a3057e479.JPG'));
  const introImage = document.querySelector('#intro-image');
  introImage.src = exteriorPhoto || photos[2];
  introImage.onerror = () => { introImage.src = brokenImage; };
  selectImage('#space-main', 4, false);
  selectImage('#space-second', 9, false);
  selectImage('#space-third', 15, false);
  selectImage('#cta-image', 21);
  introImage.classList.add('zoomable-photo');
  introImage.addEventListener('click', () => openPageImage(introImage));
  renderGallery('all');
  startHeroTimer();
}

function startHeroTimer() {
  clearInterval(heroTimer);
  heroTimer = setInterval(() => showHero(heroIndex + 1), 5200);
}

document.querySelector('#year').textContent = new Date().getFullYear();
setLanguage('ta');
loadAvailability();
loadPhotos();
