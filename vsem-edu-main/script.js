'use strict';

/* =============================================
   ВСЕМ ЕДУ — Main Script
   Весь контент (тексты, фото, меню, отзывы) грузится
   из content.json и редактируется через /admin.
   ============================================= */

var REDUCED = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

var TAB_COLORS = ['#d7261e'];

document.addEventListener('DOMContentLoaded', function () {
  initHeaderScroll();
  loadContent();
});

function loadContent() {
  fetch('content.json', { cache: 'no-store' })
    .then(function (res) {
      if (!res.ok) throw new Error('Не удалось загрузить content.json');
      return res.json();
    })
    .then(renderSite)
    .catch(function (err) {
      console.error('Ошибка загрузки контента сайта:', err);
    });
}

function renderSite(data) {
  var modalApi = initImageModal();
  var openModal = modalApi ? modalApi.openModal : null;

  renderHeader(data);
  renderHero(data);
  renderMenu(data, openModal);
  VsemMenu.init(data, document.getElementById('menuPanels'));
  renderMarquee(data);
  renderReviews(data, openModal);
  renderFooter(data);
  renderWhatsapp(data);

  initMenuTabs();
  initSmoothScroll();
  initHeaderNav();
  initCube();
  initTilt();
}

/* --- Header --- */
function renderHeader(data) {
  var header = data.header || {};
  var settings = data.settings || {};

  setImgSrc('headerLogo', header.logo);
  setText('hoursText', settings.hours);
  setText('deliveryText', settings.deliveryFrom);
  setText('headerPhoneText', settings.phone);

  var phoneLink = document.getElementById('headerPhoneLink');
  if (phoneLink && settings.phone) {
    phoneLink.setAttribute('href', 'tel:' + settings.phone.replace(/[^\d+]/g, ''));
    phoneLink.setAttribute('aria-label', 'Телефон: ' + settings.phone);
  }
}

function initHeaderScroll() {
  var h = document.getElementById('header');
  if (!h) return;
  function on() { h.classList.toggle('is-scrolled', window.scrollY > 10); }
  window.addEventListener('scroll', on, { passive: true });
  on();
}

/* --- Hero --- */
function renderHero(data) {
  var hero = data.hero || {};
  var settings = data.settings || {};
  var title = hero.title || '';
  var bike = '';
  var m = title.match(/\s*([\u{1F300}-\u{1FAFF}\u2600-\u27BF\uFE0F\u200D]+)\s*$/u);
  if (m) { bike = m[1]; title = title.slice(0, m.index); }

  setText('heroTitle', title);
  setText('heroBike', bike);
  setText('heroSubtitle', hero.subtitle);
  setText('heroBtn', hero.buttonText);
  setImgSrc('heroImage', hero.image);

  setText('factHours', settings.hours);
  setText('factDelivery', settings.deliveryFrom);

  var pb = document.getElementById('heroPhoneBtn');
  if (pb && settings.phone) {
    pb.textContent = settings.phone;
    pb.setAttribute('href', 'tel:' + settings.phone.replace(/[^\d+]/g, ''));
  }

  /* Грани куба: фото из сетов и пиццы */
  var cats = (data.menu && data.menu.categories) || [];
  var pool = [];
  ['sets', 'pizza', 'maki'].forEach(function (id) {
    cats.forEach(function (c) {
      if (c.id === id) (c.items || []).forEach(function (it) { pool.push(it.image); });
    });
  });
  for (var i = 1; i <= 5; i++) {
    var f = document.getElementById('cubeF' + i);
    if (f && pool.length) f.src = pool[(i - 1) % pool.length];
  }

  var bt = document.getElementById('badgeText');
  if (bt) bt.textContent = ('ДОСТАВКА ОТ ' + (settings.deliveryFrom || '') + ' • ' + (settings.hours || '') + ' • ').toUpperCase();
}

/* --- Menu --- */
function renderMenu(data, openModal) {
  var menu = data.menu || {};
  var categories = menu.categories || [];

  setText('menuTitle', menu.title);
  setText('menuSubtitle', menu.subtitle);

  var tabsWrap = document.getElementById('menuTabs');
  var panelsWrap = document.getElementById('menuPanels');
  if (!tabsWrap || !panelsWrap) return;

  tabsWrap.innerHTML = '';
  panelsWrap.innerHTML = '';

  categories.forEach(function (category, index) {
    var isActive = index === 0;

    var tab = document.createElement('button');
    tab.className = 'menu__tab' + (isActive ? ' menu__tab--active' : '');
    tab.setAttribute('role', 'tab');
    tab.setAttribute('aria-selected', isActive ? 'true' : 'false');
    tab.setAttribute('aria-controls', 'panel-' + category.id);
    tab.id = 'tab-' + category.id;
    tab.setAttribute('data-category', category.id);
    tab.textContent = category.title;
    var color = TAB_COLORS[index % TAB_COLORS.length];
    tab.style.setProperty('--tc', color);
    tabsWrap.appendChild(tab);

    var panel = document.createElement('div');
    panel.className = 'menu__panel' + (isActive ? ' menu__panel--active' : '');
    panel.setAttribute('role', 'tabpanel');
    panel.id = 'panel-' + category.id;
    panel.setAttribute('aria-labelledby', 'tab-' + category.id);
    panel.setAttribute('data-category', category.id);
    panel.style.setProperty('--tc', color);
    if (!isActive) panel.setAttribute('hidden', '');

    var grid = document.createElement('div');
    grid.className = 'menu__grid';

    (category.items || []).forEach(function (item) {
      grid.appendChild(VsemMenu.createCard(category, item));
    });

    panel.appendChild(grid);
    panelsWrap.appendChild(panel);
  });
}

/* --- Бегущая лента из названий категорий --- */
function renderMarquee(data) {
  var wrap = document.getElementById('marquee');
  var track = document.getElementById('marqueeTrack');
  var cats = (data.menu && data.menu.categories) || [];
  if (!wrap || !track || !cats.length) return;
  var html = '';
  for (var k = 0; k < 4; k++) {
    cats.forEach(function (c) {
      var span = document.createElement('span');
      span.className = 'marquee__item';
      span.textContent = c.title;
      html += span.outerHTML;
    });
  }
  track.innerHTML = html;
  wrap.hidden = false;
}

/* --- 3D-наклон карточек меню (только мышь) --- */
function initTilt() {
  if (REDUCED) return;
  document.querySelectorAll('.menu__item').forEach(function (el) {
    el.addEventListener('pointermove', function (e) {
      if (e.pointerType !== 'mouse') return;
      var r = el.getBoundingClientRect();
      var x = (e.clientX - r.left) / r.width;
      var y = (e.clientY - r.top) / r.height;
      el.classList.add('is-tilting');
      el.style.setProperty('--ry', ((x - 0.5) * 14).toFixed(2) + 'deg');
      el.style.setProperty('--rx', ((0.5 - y) * 10).toFixed(2) + 'deg');
      el.style.setProperty('--mx', (x * 100).toFixed(1) + '%');
      el.style.setProperty('--my', (y * 100).toFixed(1) + '%');
    });
    el.addEventListener('pointerleave', function () {
      el.classList.remove('is-tilting');
      el.style.setProperty('--ry', '0deg');
      el.style.setProperty('--rx', '0deg');
    });
  });
}

/* --- Reviews --- */
function renderReviews(data, openModal) {
  var reviews = data.reviews || {};
  var images = reviews.images || [];

  setText('reviewsTitle', reviews.title);
  setText('reviewsSubtitle', reviews.subtitle);
  setText('reviewsInstagramBtnText', reviews.buttonText);

  var settings = data.settings || {};
  var igLink = document.getElementById('reviewsInstagramBtn');
  if (igLink && settings.instagramUrl) igLink.setAttribute('href', settings.instagramUrl);

  var grid = document.getElementById('reviewsGrid');
  if (!grid) return;
  grid.innerHTML = '';

  images.forEach(function (src, i) {
    var card = document.createElement('button');
    card.type = 'button';
    card.className = 'reviews__card';
    card.setAttribute('aria-label', 'Отзыв ' + (i + 1) + ' — увеличить');

    var img = document.createElement('img');
    img.className = 'reviews__img';
    img.src = src;
    img.alt = 'Отзыв клиента ' + (i + 1);
    img.loading = 'lazy';

    card.appendChild(img);
    grid.appendChild(card);

    if (openModal) {
      card.addEventListener('click', function () { openModal(img.src, img.alt); });
    }
  });
}

/* --- Footer --- */
function renderFooter(data) {
  var footer = data.footer || {};
  var settings = data.settings || {};

  var fl = document.getElementById('footerLogo');
  if (fl) {
    fl.addEventListener('error', function () {
      var fallback = (data.header && data.header.logo) || '';
      if (fallback && fl.getAttribute('src') !== fallback) fl.src = fallback;
    }, { once: true });
  }
  setImgSrc('footerLogo', footer.logo);
  setText('footerCopyright', footer.copyright);
  setText('footerPhoneLink', settings.phone);

  var phoneLink = document.getElementById('footerPhoneLink');
  if (phoneLink && settings.phone) {
    phoneLink.setAttribute('href', 'tel:' + settings.phone.replace(/[^\d+]/g, ''));
  }

  var igLink = document.getElementById('footerInstagramLink');
  if (igLink && settings.instagramUrl) igLink.setAttribute('href', settings.instagramUrl);
}

/* --- WhatsApp Fixed Button --- */
function renderWhatsapp(data) {
  var settings = data.settings || {};
  var btn = document.getElementById('whatsappBtn');
  if (!btn) return;

  var number = (settings.whatsappNumber || '').replace(/[^\d]/g, '');
  var message = encodeURIComponent(settings.whatsappMessage || '');
  btn.setAttribute('href', 'https://api.whatsapp.com/send?phone=' + number + '&text=' + message);

  setText('whatsappBtnText', settings.whatsappButtonText);
}

/* --- Helpers --- */
function setText(id, value) {
  var el = document.getElementById(id);
  if (el && typeof value === 'string') el.textContent = value;
}

function setImgSrc(id, value) {
  var el = document.getElementById(id);
  if (el && typeof value === 'string' && value) el.src = value;
}

/* --- Menu Tabs --- */
function initMenuTabs() {
  var tabs = document.querySelectorAll('.menu__tab');
  var panels = document.querySelectorAll('.menu__panel');
  if (!tabs.length || !panels.length) return;

  tabs.forEach(function (tab) {
    tab.addEventListener('click', function () {
      var category = tab.getAttribute('data-category');
      if (!category) return;

      tabs.forEach(function (t) {
        t.classList.remove('menu__tab--active');
        t.setAttribute('aria-selected', 'false');
      });
      panels.forEach(function (panel) {
        panel.classList.remove('menu__panel--active');
        panel.setAttribute('hidden', '');
      });

      tab.classList.add('menu__tab--active');
      tab.setAttribute('aria-selected', 'true');

      var activePanel = document.querySelector('.menu__panel[data-category="' + category + '"]');
      if (activePanel) {
        activePanel.classList.add('menu__panel--active');
        activePanel.removeAttribute('hidden');
      }
      tab.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
    });
  });
}

/* --- Image Modal (Zoom) --- */
function initImageModal() {
  var modal = document.getElementById('imageModal');
  var modalImage = document.getElementById('modalImage');
  var modalClose = document.getElementById('modalClose');
  var modalOverlay = document.getElementById('modalOverlay');
  if (!modal || !modalImage) return null;

  var lastFocusedElement = null;

  function openModal(src, alt) {
    lastFocusedElement = document.activeElement;
    modalImage.src = src;
    modalImage.alt = alt || 'Изображение меню';
    modal.removeAttribute('hidden');
    document.body.style.overflow = 'hidden';
    modalClose.focus();
  }

  function closeModal() {
    modal.setAttribute('hidden', '');
    modalImage.src = '';
    modalImage.alt = '';
    document.body.style.overflow = '';
    if (lastFocusedElement) {
      lastFocusedElement.focus();
      lastFocusedElement = null;
    }
  }

  modalClose.addEventListener('click', closeModal);
  modalOverlay.addEventListener('click', closeModal);
  modal.addEventListener('click', function (e) {
    if (e.target === modal || e.target.classList.contains('modal__content')) closeModal();
  });
  modalImage.addEventListener('click', function (e) { e.stopPropagation(); });

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && !modal.hasAttribute('hidden')) closeModal();
  });

  return { openModal: openModal, closeModal: closeModal };
}

/* --- Header Navigation --- */
function initHeaderNav() {
  var navLinks = document.querySelectorAll('.header__nav-link');
  var sections = document.querySelectorAll('#menu, #reviews');
  if (!navLinks.length || !sections.length) return;

  function setActiveNav(sectionId) {
    navLinks.forEach(function (link) {
      link.classList.toggle('header__nav-link--active', link.getAttribute('href') === '#' + sectionId);
    });
  }

  navLinks.forEach(function (link) {
    link.addEventListener('click', function () {
      setActiveNav(link.getAttribute('href').replace('#', ''));
    });
  });

  var observer = new IntersectionObserver(function (entries) {
    entries.forEach(function (entry) {
      if (entry.isIntersecting) setActiveNav(entry.target.id);
    });
  }, { root: null, rootMargin: '-80px 0px -50% 0px', threshold: 0 });

  sections.forEach(function (section) { observer.observe(section); });
}

/* --- Smooth Scroll for anchor links --- */
function initSmoothScroll() {
  document.querySelectorAll('a[href^="#"]').forEach(function (link) {
    link.addEventListener('click', function (e) {
      var targetId = link.getAttribute('href');
      if (!targetId || targetId === '#') return;
      var target = document.querySelector(targetId);
      if (!target) return;
      e.preventDefault();
      var headerHeight = parseInt(getComputedStyle(document.documentElement).getPropertyValue('--header-h'), 10) || 76;
      window.scrollTo({ top: target.getBoundingClientRect().top + window.pageYOffset - headerHeight, behavior: 'smooth' });
    });
  });
}

/* --- 3D-куб: авто-вращение, перетаскивание, реакция на скролл --- */
function initCube() {
  var cube = document.getElementById('cube');
  var stage = document.getElementById('stage');
  if (!cube || !stage) return;

  var rx = -16, ry = -28, vx = 0, vy = 0, dragging = false, lx = 0, ly = 0, visible = true, lastScroll = window.scrollY;

  if ('IntersectionObserver' in window) {
    new IntersectionObserver(function (e) { visible = e[0].isIntersecting; }).observe(stage);
  }
  stage.addEventListener('pointerdown', function (e) { dragging = true; lx = e.clientX; ly = e.clientY; stage.classList.add('is-drag'); });
  window.addEventListener('pointermove', function (e) {
    if (!dragging) return;
    vy = (e.clientX - lx) * 0.45; vx = -(e.clientY - ly) * 0.3;
    ry += vy; rx = Math.max(-70, Math.min(70, rx + vx));
    lx = e.clientX; ly = e.clientY;
  });
  window.addEventListener('pointerup', function () { dragging = false; stage.classList.remove('is-drag'); });
  window.addEventListener('scroll', function () {
    ry += (window.scrollY - lastScroll) * 0.25; lastScroll = window.scrollY;
  }, { passive: true });

  function frame() {
    if (visible) {
      if (!dragging) {
        vy *= 0.95; ry += vy + (REDUCED ? 0 : 0.35);
        rx += (-16 - rx) * 0.02;
      }
      cube.style.transform = 'rotateX(' + rx.toFixed(2) + 'deg) rotateY(' + ry.toFixed(2) + 'deg)';
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}
