'use strict';

/* =============================================
   ВСЕМ ЕДУ — меню с вариантами, корзина и заказ в WhatsApp.
   Данные: content.json → menu.categories[].items[] (карточки)
   и items[].options[] (позиции с ценой и наличием).

   • Карточка с одной позицией: «В корзину» добавляет сразу,
     клик по фото открывает описание.
   • Карточка с несколькими позициями/размерами: «Выбрать»
     открывает окно (шторка на мобильных) с выбором количества.
   • Корзина хранится в localStorage браузера; цены и наличие
     всегда берутся из текущего content.json.
   ============================================= */

var VsemMenu = (function () {
  var CART_KEY = 'vsemEdu.cart.v1';
  var FORM_KEY = 'vsemEdu.form.v1';
  var MAX_QTY = 50;
  var DEFAULT_WA = '77011805553';

  var menuIndex = {};     // optionId -> { card, option, category }
  var cardsById = {};     // cardId -> card
  var settings = {};
  var cart = { items: {}, cutlery: false };

  var ui = {};            // ссылки на элементы окон
  var openCardId = null;  // карточка, открытая в окне выбора
  var lastFocus = null;
  var lockCount = 0;

  /* ---------- Утилиты ---------- */

  function el(tag, cls, text) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined && text !== null) node.textContent = text;
    return node;
  }

  function money(value) {
    return (Math.round(Number(value) || 0)).toLocaleString('ru-RU') + ' ₸';
  }

  function digits(value) {
    return String(value || '').replace(/\D/g, '');
  }

  function isSizeName(name) {
    return /\d\s*см$/i.test(name || '');
  }

  /* Подпись позиции для корзины и WhatsApp:
     «Пицца 4 Сезона (40 см)», «Ролл хот-дог: Хот-дог темпура Чикен», «Сет №1» */
  function optionLabel(card, option) {
    if (card.priceList) return option.name; // позиция из прайс-фото: название без заголовка карточки
    if (card.options.length < 2 || option.name === card.title) return card.title;
    if (isSizeName(option.name)) return card.title + ' (' + option.name + ')';
    return card.title + ': ' + option.name;
  }

  function isAvailable(entry) {
    return !!entry &&
      entry.card.inStock !== false &&
      entry.option.inStock !== false &&
      Number(entry.option.price) > 0;
  }

  function cardAvailable(card) {
    return card.inStock !== false && card.options.some(function (o) {
      return o.inStock !== false && Number(o.price) > 0;
    });
  }

  function minPrice(card) {
    var prices = card.options.map(function (o) { return Number(o.price) || 0; });
    return Math.min.apply(null, prices);
  }

  /* ---------- Индекс меню ---------- */

  function buildIndex(data) {
    menuIndex = {};
    cardsById = {};
    var n = 0;
    var categories = (data.menu && data.menu.categories) || [];
    categories.forEach(function (cat) {
      (cat.items || []).forEach(function (card) {
        n += 1;
        card.id = card.id || ('card-' + n);
        card.title = card.title || card.alt || 'Блюдо';
        card.badge = card.badge || '';
        if (card.inStock === undefined) card.inStock = true;
        if (!Array.isArray(card.options) || !card.options.length) {
          card.options = [{ name: card.title, description: '', price: Number(card.price) || 0, inStock: true }];
        }
        cardsById[card.id] = card;
        card.options.forEach(function (opt, i) {
          opt.optionId = opt.optionId || (card.id + '-' + (i + 1));
          if (opt.inStock === undefined) opt.inStock = true;
          menuIndex[opt.optionId] = { card: card, option: opt, category: cat };
        });
      });
    });
  }

  /* ---------- Корзина ---------- */

  function loadCart() {
    try {
      var raw = localStorage.getItem(CART_KEY);
      if (!raw) return;
      var saved = JSON.parse(raw);
      if (saved && saved.items && typeof saved.items === 'object') cart.items = saved.items;
      cart.cutlery = !!(saved && saved.cutlery);
    } catch (e) {
      /* localStorage недоступен — корзина работает в памяти страницы */
    }
  }

  function saveCart() {
    try { localStorage.setItem(CART_KEY, JSON.stringify(cart)); } catch (e) { /* ignore */ }
  }

  /* Убираем из корзины позиции, которых больше нет в меню */
  function pruneCart() {
    Object.keys(cart.items).forEach(function (id) {
      if (!menuIndex[id] || !(cart.items[id] > 0)) delete cart.items[id];
    });
  }

  function getQty(id) {
    return cart.items[id] || 0;
  }

  function setQty(id, qty) {
    qty = Math.max(0, Math.min(MAX_QTY, Math.floor(qty)));
    if (qty > 0) cart.items[id] = qty;
    else delete cart.items[id];
    saveCart();
    refreshAll();
  }

  function cartLines() {
    return Object.keys(cart.items).map(function (id) {
      var entry = menuIndex[id];
      return { id: id, qty: cart.items[id], entry: entry, ok: isAvailable(entry) };
    }).filter(function (line) { return !!line.entry; });
  }

  function cartTotals() {
    var result = { count: 0, sum: 0, unavailable: 0 };
    cartLines().forEach(function (line) {
      if (line.ok) {
        result.count += line.qty;
        result.sum += line.qty * Number(line.entry.option.price);
      } else {
        result.unavailable += 1;
      }
    });
    return result;
  }

  function flash(btn, text) {
    if (!btn) return;
    if (!btn.dataset.label) btn.dataset.label = btn.textContent;
    btn.textContent = text;
    btn.classList.add('is-added');
    clearTimeout(btn._flashTimer);
    btn._flashTimer = setTimeout(function () {
      btn.textContent = btn.dataset.label;
      btn.classList.remove('is-added');
    }, 1000);
  }

  /* ---------- Карточки на витрине ---------- */

  function createCard(category, card) {
    var available = cardAvailable(card);
    var single = card.options.length === 1;

    var article = el('article', 'menu__item' + (available ? '' : ' is-soldout'));
    article.setAttribute('data-card', card.id);

    var media = el('button', 'menu__media');
    media.type = 'button';
    media.setAttribute('data-action', 'open');
    media.setAttribute('data-card', card.id);
    media.setAttribute('aria-label', card.title + ' — подробнее');

    var img = el('img', 'menu__img');
    img.src = card.image;
    img.alt = card.title;
    img.loading = 'lazy';
    media.appendChild(img);

    if (card.badge) media.appendChild(el('span', 'menu__badge', card.badge));
    if (!available) media.appendChild(el('span', 'menu__soldout', 'Нет в наличии'));
    media.appendChild(el('span', 'menu__count', ''));

    var body = el('div', 'menu__body');
    body.appendChild(el('h3', 'menu__title', card.title));

    var priceText = single
      ? money(card.options[0].price)
      : 'от ' + money(minPrice(card));
    body.appendChild(el('p', 'menu__price', priceText));

    var btn = el('button', 'menu__add');
    btn.type = 'button';
    btn.setAttribute('data-card', card.id);
    if (!available) {
      btn.disabled = true;
      btn.textContent = 'Нет в наличии';
    } else if (single) {
      btn.setAttribute('data-action', 'add');
      btn.textContent = 'В корзину';
    } else {
      btn.setAttribute('data-action', 'open');
      btn.textContent = 'Выбрать';
    }
    body.appendChild(btn);

    article.appendChild(media);
    article.appendChild(body);
    return article;
  }

  /* ---------- Окно выбора позиций ---------- */

  function buildSheet() {
    var root = el('div', 'sheet');
    root.id = 'orderSheet';
    root.hidden = true;

    var overlay = el('div', 'sheet__overlay');
    overlay.setAttribute('data-close', '');

    var panel = el('div', 'sheet__panel');
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-modal', 'true');
    panel.setAttribute('aria-labelledby', 'orderSheetTitle');

    var close = el('button', 'sheet__close', '✕');
    close.type = 'button';
    close.setAttribute('data-close', '');
    close.setAttribute('aria-label', 'Закрыть');

    var scroll = el('div', 'sheet__scroll');

    var media = el('div', 'sheet__media');
    var photo = el('img');
    media.appendChild(photo);

    var head = el('div', 'sheet__head');
    var title = el('h3', 'sheet__title');
    title.id = 'orderSheetTitle';
    var badge = el('span', 'sheet__badge');
    var desc = el('p', 'sheet__desc');
    head.appendChild(title);
    head.appendChild(badge);
    head.appendChild(desc);

    var opts = el('div', 'sheet__opts');

    scroll.appendChild(media);
    scroll.appendChild(head);
    scroll.appendChild(opts);

    var footer = el('div', 'sheet__footer');
    var sum = el('div', 'sheet__sum');
    var sumLabel = el('span', 'sheet__sum-label', 'В корзине');
    var sumValue = el('strong', 'sheet__sum-value', '0 ₸');
    sum.appendChild(sumLabel);
    sum.appendChild(sumValue);
    var done = el('button', 'btn btn--primary sheet__done', 'Готово');
    done.type = 'button';
    done.setAttribute('data-close', '');
    footer.appendChild(sum);
    footer.appendChild(done);

    panel.appendChild(el('div', 'sheet__handle'));
    panel.appendChild(close);
    panel.appendChild(scroll);
    panel.appendChild(footer);
    root.appendChild(overlay);
    root.appendChild(panel);
    document.body.appendChild(root);

    ui.sheet = root;
    ui.sheetPhoto = photo;
    ui.sheetTitle = title;
    ui.sheetBadge = badge;
    ui.sheetDesc = desc;
    ui.sheetOpts = opts;
    ui.sheetSumValue = sumValue;
    ui.sheetClose = close;
  }

  function openCard(cardId) {
    var card = cardsById[cardId];
    if (!card) return;
    openCardId = cardId;

    ui.sheetPhoto.src = card.image;
    ui.sheetPhoto.alt = card.title;
    ui.sheetTitle.textContent = card.title;
    ui.sheetBadge.textContent = card.badge || '';
    ui.sheetBadge.hidden = !card.badge;
    ui.sheetDesc.textContent = card.description || '';
    ui.sheetDesc.hidden = !card.description;

    renderOptions(card);

    lastFocus = document.activeElement;
    showLayer(ui.sheet);
    refreshSheet();
    ui.sheetClose.focus();
  }

  function renderOptions(card) {
    var list = ui.sheetOpts;
    list.innerHTML = '';
    var single = card.options.length === 1;
    var lastGroup = null;

    card.options.forEach(function (opt) {
      if (opt.group && opt.group !== lastGroup) {
        list.appendChild(el('h4', 'opts__group', opt.group));
      }
      lastGroup = opt.group || null;

      var row = el('div', 'opt');
      row.setAttribute('data-option-id', opt.optionId);
      var off = !isAvailable({ card: card, option: opt });

      var info = el('div', 'opt__info');
      if (!single || opt.name !== card.title) {
        info.appendChild(el('div', 'opt__name', opt.name));
      }
      if (opt.description) info.appendChild(el('div', 'opt__desc', opt.description));

      var side = el('div', 'opt__side');
      side.appendChild(el('div', 'opt__price', money(opt.price)));
      if (off) {
        row.classList.add('is-off');
        side.appendChild(el('span', 'opt__off', 'Нет в наличии'));
      } else {
        side.appendChild(buildStepper(opt.optionId));
      }

      row.appendChild(info);
      row.appendChild(side);
      list.appendChild(row);
    });
  }

  function buildStepper(optionId) {
    var box = el('div', 'stepper');
    var minus = el('button', 'stepper__btn', '−');
    minus.type = 'button';
    minus.setAttribute('data-step', '-1');
    minus.setAttribute('aria-label', 'Убрать одну');
    var qty = el('span', 'stepper__qty', String(getQty(optionId)));
    var plus = el('button', 'stepper__btn', '+');
    plus.type = 'button';
    plus.setAttribute('data-step', '1');
    plus.setAttribute('aria-label', 'Добавить одну');
    box.appendChild(minus);
    box.appendChild(qty);
    box.appendChild(plus);
    return box;
  }

  function refreshSheet() {
    if (!ui.sheet || ui.sheet.hidden) return;
    var card = cardsById[openCardId];
    if (card) {
      ui.sheetOpts.querySelectorAll('.opt[data-option-id]').forEach(function (row) {
        var id = row.getAttribute('data-option-id');
        var qtyEl = row.querySelector('.stepper__qty');
        if (qtyEl) qtyEl.textContent = String(getQty(id));
        var minus = row.querySelector('[data-step="-1"]');
        if (minus) minus.disabled = getQty(id) === 0;
        var plus = row.querySelector('[data-step="1"]');
        if (plus) plus.disabled = getQty(id) >= MAX_QTY;
      });
    }
    ui.sheetSumValue.textContent = money(cartTotals().sum);
  }

  function closeCard() {
    if (!ui.sheet || ui.sheet.hidden) return;
    hideLayer(ui.sheet);
    openCardId = null;
    restoreFocus();
  }

  /* ---------- Окно корзины и оформление ---------- */

  function buildCart() {
    var root = el('div', 'sheet sheet--cart');
    root.id = 'cartSheet';
    root.hidden = true;

    var overlay = el('div', 'sheet__overlay');
    overlay.setAttribute('data-close-cart', '');

    var panel = el('div', 'sheet__panel');
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-modal', 'true');
    panel.setAttribute('aria-labelledby', 'cartTitle');

    var close = el('button', 'sheet__close', '✕');
    close.type = 'button';
    close.setAttribute('data-close-cart', '');
    close.setAttribute('aria-label', 'Закрыть корзину');

    var scroll = el('div', 'sheet__scroll');

    var head = el('div', 'cart__head');
    var title = el('h3', 'sheet__title', 'Корзина');
    title.id = 'cartTitle';
    var clear = el('button', 'link-btn', 'Очистить корзину');
    clear.type = 'button';
    clear.setAttribute('data-cart-clear', '');
    head.appendChild(title);
    head.appendChild(clear);

    var list = el('ul', 'cart__list');
    var empty = el('p', 'cart__empty', 'Корзина пуста. Добавьте блюда из меню.');

    var extras = el('label', 'check');
    var cutlery = el('input');
    cutlery.type = 'checkbox';
    cutlery.id = 'cartCutlery';
    extras.appendChild(cutlery);
    extras.appendChild(document.createTextNode(' Палочки и приборы'));

    var summary = el('div', 'cart__summary');
    var total = el('p', 'cart__total');
    var hint = el('p', 'hint-text cart__hint');
    summary.appendChild(total);
    summary.appendChild(hint);

    var form = el('form', 'order-form');
    form.setAttribute('novalidate', '');
    form.addEventListener('submit', function (e) { e.preventDefault(); });
    form.innerHTML = '' +
      '<h4 class="order-form__title">Данные для заказа</h4>' +
      '<label class="field">Имя *<input type="text" name="name" autocomplete="name" maxlength="60" placeholder="Как к вам обращаться"></label>' +
      '<label class="field">Телефон *<input type="tel" name="phone" autocomplete="tel" maxlength="24" placeholder="+7 701 000 00 00"></label>' +
      '<fieldset class="field field--radio"><legend>Получение</legend>' +
      '  <label><input type="radio" name="method" value="delivery" checked> Доставка</label>' +
      '  <label><input type="radio" name="method" value="pickup"> Самовывоз</label>' +
      '</fieldset>' +
      '<label class="field" data-address>Адрес доставки *<input type="text" name="address" autocomplete="street-address" maxlength="160" placeholder="Город, улица, дом, квартира"></label>' +
      '<fieldset class="field field--radio"><legend>Способ оплаты</legend>' +
      '  <label><input type="radio" name="payment" value="Kaspi перевод" checked> Kaspi перевод</label>' +
      '  <label><input type="radio" name="payment" value="Наличные"> Наличные</label>' +
      '</fieldset>' +
      '<label class="field">Комментарий к заказу<textarea name="comment" rows="2" maxlength="300" placeholder="Например: без лука, позвонить за 10 минут"></textarea></label>';

    var error = el('p', 'form-error');
    error.setAttribute('aria-live', 'polite');

    scroll.appendChild(head);
    scroll.appendChild(list);
    scroll.appendChild(empty);
    scroll.appendChild(extras);
    scroll.appendChild(summary);
    scroll.appendChild(form);
    scroll.appendChild(error);

    var footer = el('div', 'sheet__footer sheet__footer--cart');
    var checkout = el('button', 'btn btn--primary sheet__checkout', 'Оформить заказ в WhatsApp');
    checkout.type = 'button';
    footer.appendChild(checkout);

    panel.appendChild(el('div', 'sheet__handle'));
    panel.appendChild(close);
    panel.appendChild(scroll);
    panel.appendChild(footer);
    root.appendChild(overlay);
    root.appendChild(panel);
    document.body.appendChild(root);

    ui.cart = root;
    ui.cartClose = close;
    ui.cartList = list;
    ui.cartEmpty = empty;
    ui.cartCutlery = cutlery;
    ui.cartTotal = total;
    ui.cartHint = hint;
    ui.cartForm = form;
    ui.cartError = error;
    ui.cartCheckout = checkout;
    ui.cartClear = clear;
  }

  function openCart() {
    renderCart();
    restoreForm();
    ui.cartError.textContent = '';
    lastFocus = document.activeElement;
    showLayer(ui.cart);
    ui.cartClose.focus();
  }

  function closeCart() {
    if (!ui.cart || ui.cart.hidden) return;
    saveForm();
    hideLayer(ui.cart);
    restoreFocus();
  }

  function renderCart() {
    var list = ui.cartList;
    list.innerHTML = '';
    var lines = cartLines();
    var totals = cartTotals();

    ui.cartEmpty.hidden = lines.length > 0;
    ui.cartCheckout.disabled = totals.count === 0;
    ui.cartClear.hidden = lines.length === 0;
    ui.cartCutlery.checked = cart.cutlery;

    lines.forEach(function (line) {
      var li = el('li', 'cart-line' + (line.ok ? '' : ' is-off'));
      var info = el('div', 'cart-line__info');
      info.appendChild(el('div', 'cart-line__name', optionLabel(line.entry.card, line.entry.option)));
      var sub = line.ok
        ? money(line.entry.option.price) + ' × ' + line.qty + ' = ' + money(line.entry.option.price * line.qty)
        : 'Нет в наличии — удалите из корзины';
      info.appendChild(el('div', 'cart-line__sub', sub));

      var stepper = buildStepper(line.id);
      if (!line.ok) {
        stepper.hidden = true;
      } else {
        stepper.querySelector('[data-step="-1"]').disabled = false;
      }
      stepper.querySelector('.stepper__qty').textContent = String(line.qty);

      var remove = el('button', 'cart-line__remove', '✕');
      remove.type = 'button';
      remove.setAttribute('data-remove', line.id);
      remove.setAttribute('aria-label', 'Удалить позицию');

      li.appendChild(info);
      li.appendChild(stepper);
      li.appendChild(remove);
      list.appendChild(li);
    });

    ui.cartTotal.textContent = 'Итого: ' + money(totals.sum);
    var deliveryText = settings.deliveryFrom ? ('Доставка: ' + settings.deliveryFrom) : '';
    var hoursText = settings.hours ? ('режим работы ' + settings.hours) : '';
    ui.cartHint.textContent = [deliveryText, hoursText].filter(Boolean).join(' • ');
    if (totals.unavailable) {
      ui.cartTotal.textContent += ' (без позиций, которых нет в наличии)';
    }
  }

  function formValues() {
    var f = ui.cartForm;
    return {
      name: f.elements.name.value,
      phone: f.elements.phone.value,
      method: (f.querySelector('input[name="method"]:checked') || {}).value || 'delivery',
      address: f.elements.address.value,
      payment: (f.querySelector('input[name="payment"]:checked') || {}).value || 'Kaspi перевод',
      comment: f.elements.comment.value
    };
  }

  function applyAddressVisibility() {
    var isDelivery = formValues().method === 'delivery';
    var field = ui.cartForm.querySelector('[data-address]');
    if (field) field.hidden = !isDelivery;
  }

  function saveForm() {
    try { localStorage.setItem(FORM_KEY, JSON.stringify(formValues())); } catch (e) { /* ignore */ }
  }

  function restoreForm() {
    var saved = null;
    try { saved = JSON.parse(localStorage.getItem(FORM_KEY) || 'null'); } catch (e) { saved = null; }
    if (!saved) { applyAddressVisibility(); return; }
    var f = ui.cartForm;
    f.elements.name.value = saved.name || '';
    f.elements.phone.value = saved.phone || '';
    f.elements.address.value = saved.address || '';
    f.elements.comment.value = saved.comment || '';
    f.querySelectorAll('input[name="method"]').forEach(function (r) { r.checked = r.value === (saved.method || 'delivery'); });
    f.querySelectorAll('input[name="payment"]').forEach(function (r) { r.checked = r.value === (saved.payment || 'Kaspi перевод'); });
    applyAddressVisibility();
  }

  function validateOrder(values, lines, totals) {
    if (!totals.count) return 'Корзина пуста.';
    if (totals.unavailable) return 'Некоторых блюд уже нет в наличии. Удалите их из корзины.';
    if (values.name.trim().length < 2) return 'Укажите имя.';
    if (digits(values.phone).length < 10) return 'Укажите телефон в формате +7 701 000 00 00.';
    if (values.method === 'delivery' && values.address.trim().length < 5) return 'Укажите адрес доставки или выберите самовывоз.';
    return '';
  }

  function buildMessage(values, lines, totals) {
    var rows = lines.filter(function (l) { return l.ok; }).map(function (l, i) {
      var price = Number(l.entry.option.price);
      return (i + 1) + '. ' + optionLabel(l.entry.card, l.entry.option) +
        ' × ' + l.qty + ' — ' + money(price * l.qty);
    });

    var out = [];
    out.push('Здравствуйте! Хочу оформить заказ с сайта ВСЕМ ЕДУ:');
    out.push('');
    out.push.apply(out, rows);
    out.push('');
    out.push('Итого: ' + money(totals.sum));
    if (settings.deliveryFrom) out.push('Доставка: ' + settings.deliveryFrom + ' (уточним при подтверждении)');
    out.push('');
    out.push('Имя: ' + values.name.trim());
    out.push('Телефон: ' + values.phone.trim());
    if (values.method === 'delivery') {
      out.push('Получение: доставка');
      out.push('Адрес: ' + values.address.trim());
    } else {
      out.push('Получение: самовывоз');
    }
    out.push('Оплата: ' + values.payment);
    out.push('Палочки и приборы: ' + (cart.cutlery ? 'нужны' : 'не нужны'));
    if (values.comment.trim()) out.push('Комментарий: ' + values.comment.trim());
    return out.join('\n');
  }

  function checkout() {
    var values = formValues();
    var lines = cartLines();
    var totals = cartTotals();
    var error = validateOrder(values, lines, totals);
    ui.cartError.textContent = error;
    if (error) return;

    saveForm();
    var number = digits(settings.whatsappNumber) || DEFAULT_WA;
    var text = buildMessage(values, lines, totals);
    var url = 'https://wa.me/' + number + '?text=' + encodeURIComponent(text);
    window.open(url, '_blank', 'noopener');
  }

  /* ---------- Общие слои (шторки) ---------- */

  function showLayer(node) {
    node.hidden = false;
    lockCount += 1;
    document.body.style.overflow = 'hidden';
  }

  function hideLayer(node) {
    node.hidden = true;
    lockCount = Math.max(0, lockCount - 1);
    if (lockCount === 0) document.body.style.overflow = '';
  }

  function restoreFocus() {
    if (lastFocus && typeof lastFocus.focus === 'function') lastFocus.focus();
    lastFocus = null;
  }

  /* ---------- Обновление интерфейса ---------- */

  function refreshCards() {
    document.querySelectorAll('.menu__item[data-card]').forEach(function (article) {
      var card = cardsById[article.getAttribute('data-card')];
      if (!card) return;
      var count = 0;
      card.options.forEach(function (o) { count += getQty(o.optionId); });
      var badge = article.querySelector('.menu__count');
      if (badge) {
        badge.textContent = count ? ('В корзине: ' + count) : '';
        badge.hidden = !count;
      }
    });
  }

  function refreshFab() {
    if (!ui.fab) return;
    var totals = cartTotals();
    var hasLines = Object.keys(cart.items).length > 0;
    ui.fab.hidden = !hasLines;
    ui.fabCount.textContent = String(totals.count);
    ui.fabSum.textContent = money(totals.sum);
  }

  function refreshAll() {
    refreshCards();
    refreshFab();
    refreshSheet();
    if (ui.cart && !ui.cart.hidden) renderCart();
  }

  function buildFab() {
    var btn = el('button', 'cart-fab');
    btn.type = 'button';
    btn.hidden = true;
    btn.setAttribute('aria-label', 'Открыть корзину');
    var count = el('span', 'cart-fab__count', '0');
    var label = el('span', 'cart-fab__label', 'Корзина');
    var sum = el('span', 'cart-fab__sum', '0 ₸');
    btn.appendChild(count);
    btn.appendChild(label);
    btn.appendChild(sum);
    btn.addEventListener('click', openCart);
    document.body.appendChild(btn);
    ui.fab = btn;
    ui.fabCount = count;
    ui.fabSum = sum;
  }

  /* ---------- Обработчики ---------- */

  function bindEvents(panelsWrap) {
    panelsWrap.addEventListener('click', function (e) {
      var target = e.target.closest('[data-action]');
      if (!target) return;
      var cardId = target.getAttribute('data-card');
      var card = cardsById[cardId];
      if (!card) return;

      if (target.getAttribute('data-action') === 'add') {
        var optionId = card.options[0].optionId;
        setQty(optionId, getQty(optionId) + 1);
        flash(target, '✓ Добавлено');
        pulse(target.closest('.menu__item'));
      } else {
        openCard(cardId);
      }
    });

    ui.sheet.addEventListener('click', function (e) {
      if (e.target.closest('[data-close]')) { closeCard(); return; }
      var step = e.target.closest('[data-step]');
      if (!step) return;
      var row = step.closest('[data-option-id]');
      if (!row) return;
      var id = row.getAttribute('data-option-id');
      setQty(id, getQty(id) + Number(step.getAttribute('data-step')));
    });

    ui.cart.addEventListener('click', function (e) {
      if (e.target.closest('[data-close-cart]')) { closeCart(); return; }
      if (e.target.closest('[data-cart-clear]')) {
        if (!window.confirm('Очистить корзину?')) return;
        cart.items = {};
        saveCart();
        refreshAll();
        return;
      }
      var remove = e.target.closest('[data-remove]');
      if (remove) { setQty(remove.getAttribute('data-remove'), 0); return; }
      var step = e.target.closest('[data-step]');
      if (step) {
        var row = step.closest('.cart-line');
        var removeBtn = row && row.querySelector('[data-remove]');
        if (removeBtn) {
          var id = removeBtn.getAttribute('data-remove');
          setQty(id, getQty(id) + Number(step.getAttribute('data-step')));
        }
      }
    });

    ui.cartCutlery.addEventListener('change', function () {
      cart.cutlery = ui.cartCutlery.checked;
      saveCart();
    });

    ui.cartForm.addEventListener('input', function () {
      ui.cartError.textContent = '';
      applyAddressVisibility();
      saveForm();
    });
    ui.cartForm.addEventListener('change', function () {
      applyAddressVisibility();
      saveForm();
    });

    ui.cartCheckout.addEventListener('click', checkout);

    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape') return;
      if (ui.cart && !ui.cart.hidden) closeCart();
      else if (ui.sheet && !ui.sheet.hidden) closeCard();
    });
  }

  function pulse(node) {
    if (!node) return;
    node.classList.remove('is-pulse');
    void node.offsetWidth; // перезапуск анимации
    node.classList.add('is-pulse');
  }

  /* ---------- Публичный API ---------- */

  return {
    /* Создаёт карточку для сетки категории (вызывается из script.js) */
    createCard: createCard,

    /* Инициализация после загрузки content.json и рендера меню */
    init: function (data, panelsWrap) {
      if (ui.fab) { // повторный вызов: только обновляем данные и состояние
        settings = data.settings || {};
        buildIndex(data);
        pruneCart();
        refreshAll();
        return;
      }
      settings = data.settings || {};
      buildIndex(data);
      loadCart();
      pruneCart();
      saveCart();
      buildSheet();
      buildCart();
      buildFab();
      bindEvents(panelsWrap);
      refreshAll();
    }
  };
})();
