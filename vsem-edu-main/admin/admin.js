'use strict';

/* =============================================
   ВСЕМ ЕДУ — Admin Panel Script
   Хранит весь контент сайта в state.content (структура
   как в content.json) и сохраняет его через /api/content.
   Фото загружаются через /api/upload и сразу попадают в GitHub.
   ============================================= */

var state = {
  token: localStorage.getItem('vsemEduAdminToken') || null,
  content: null
};

document.addEventListener('DOMContentLoaded', function () {
  initTabs();
  initLoginForm();

  var logoutBtn = document.getElementById('logoutBtn');
  if (logoutBtn) logoutBtn.addEventListener('click', logout);

  var addCategoryBtn = document.getElementById('addCategoryBtn');
  if (addCategoryBtn) addCategoryBtn.addEventListener('click', onAddCategory);

  var addReviewBtn = document.getElementById('addReviewBtn');
  if (addReviewBtn) addReviewBtn.addEventListener('click', onAddReview);

  var itemSave = document.getElementById('itemModalSave');
  if (itemSave) itemSave.addEventListener('click', applyItemEditor);
  document.querySelectorAll('[data-item-close]').forEach(function (node) {
    node.addEventListener('click', closeItemEditor);
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && !document.getElementById('itemModal').hidden) closeItemEditor();
  });

  document.querySelectorAll('.btn-save').forEach(function (btn) {
    btn.addEventListener('click', function () { saveContent(btn); });
  });

  if (state.token) {
    showApp();
  }
});

/* --- API helpers --- */

function apiRequest(url, method, body, auth) {
  var headers = { 'Content-Type': 'application/json' };
  if (auth && state.token) headers['Authorization'] = 'Bearer ' + state.token;

  return fetch(url, {
    method: method,
    headers: headers,
    body: body !== undefined ? JSON.stringify(body) : undefined
  }).then(function (res) {
    return res.json().catch(function () { return {}; }).then(function (data) {
      if (!res.ok) {
        var err = new Error((data && data.error) || ('Ошибка запроса: ' + res.status));
        err.status = res.status;
        throw err;
      }
      return data;
    });
  });
}

function apiGet(url) { return apiRequest(url, 'GET'); }
function apiPost(url, body, auth) { return apiRequest(url, 'POST', body, auth); }

/* --- Auth / screens --- */

function initLoginForm() {
  document.getElementById('loginForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var password = document.getElementById('passwordInput').value;
    var errorEl = document.getElementById('loginError');
    var submitBtn = e.target.querySelector('button[type="submit"]');
    errorEl.hidden = true;

    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = 'Вход…';
    }

    apiPost('/api/login', { password: password }, false).then(function (data) {
      if (!data || !data.token) {
        throw new Error('Сервер не вернул токен. Обновите страницу и попробуйте снова.');
      }

      state.token = data.token;

      try {
        localStorage.setItem('vsemEduAdminToken', state.token);
      } catch (storageErr) {
        console.warn('localStorage недоступен:', storageErr);
      }

      showApp();
    }).catch(function (err) {
      errorEl.textContent = err.message || 'Ошибка входа';
      errorEl.hidden = false;
    }).finally(function () {
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.textContent = 'Войти';
      }
    });
  });
}

function showApp() {
  var loginScreen = document.getElementById('loginScreen');
  var appScreen = document.getElementById('appScreen');

  if (loginScreen) {
    loginScreen.hidden = true;
    loginScreen.style.display = 'none';
  }

  if (appScreen) {
    appScreen.hidden = false;
    appScreen.removeAttribute('hidden');
    appScreen.style.display = '';
  }

  if (!state.content) loadAndRenderContent();
}

function logout() {
  state.token = null;
  state.content = null;

  try {
    localStorage.removeItem('vsemEduAdminToken');
  } catch (storageErr) {
    console.warn('localStorage недоступен:', storageErr);
  }

  var loginScreen = document.getElementById('loginScreen');
  var appScreen = document.getElementById('appScreen');

  if (appScreen) {
    appScreen.hidden = true;
    appScreen.style.display = 'none';
  }

  if (loginScreen) {
    loginScreen.hidden = false;
    loginScreen.removeAttribute('hidden');
    loginScreen.style.display = '';
  }
}

function loadAndRenderContent() {
  apiGet('/api/content').then(function (data) {
    state.content = data;
    normalizeMenu(state.content);
    try {
      renderAll();
    } catch (renderErr) {
      showToast((renderErr && renderErr.message) || 'Ошибка отображения админки', 'error');
    }
  }).catch(function (err) {
    showToast(err.message || 'Не удалось загрузить контент сайта', 'error');
  });
}

/* --- Tabs --- */

function initTabs() {
  document.querySelectorAll('.app-tab').forEach(function (tab) {
    tab.addEventListener('click', function () {
      document.querySelectorAll('.app-tab').forEach(function (t) { t.classList.remove('app-tab--active'); });
      document.querySelectorAll('.tab-panel').forEach(function (p) { p.classList.remove('tab-panel--active'); });
      tab.classList.add('app-tab--active');
      var target = document.querySelector('.tab-panel[data-tab="' + tab.getAttribute('data-tab') + '"]');
      if (target) target.classList.add('tab-panel--active');
    });
  });
}

/* --- Path helpers --- */

function getPath(obj, path) {
  return path.split('.').reduce(function (o, k) { return o ? o[k] : undefined; }, obj);
}

function setPath(obj, path, value) {
  var keys = path.split('.');
  var last = keys.pop();
  var target = keys.reduce(function (o, k) {
    if (!o[k]) o[k] = {};
    return o[k];
  }, obj);
  target[last] = value;
}

function toAbsolute(path) {
  if (!path) return '';
  return path.charAt(0) === '/' ? path : '/' + path;
}

/* --- Render everything --- */

function renderAll() {
  bindInput('f-phone', 'settings.phone');
  bindInput('f-hours', 'settings.hours');
  bindInput('f-delivery', 'settings.deliveryFrom');
  bindInput('f-instagram', 'settings.instagramUrl');
  bindInput('f-wa-number', 'settings.whatsappNumber');
  bindInput('f-wa-btn', 'settings.whatsappButtonText');
  bindInput('f-wa-message', 'settings.whatsappMessage');
  bindInput('f-hero-title', 'hero.title');
  bindInput('f-hero-subtitle', 'hero.subtitle');
  bindInput('f-hero-btn', 'hero.buttonText');
  bindInput('f-footer-copyright', 'footer.copyright');
  bindInput('f-menu-title', 'menu.title');
  bindInput('f-menu-subtitle', 'menu.subtitle');
  bindInput('f-reviews-title', 'reviews.title');
  bindInput('f-reviews-subtitle', 'reviews.subtitle');
  bindInput('f-reviews-btn', 'reviews.buttonText');

  var heroRow = document.getElementById('hero-image-row');
  heroRow.innerHTML = '';
  createImageField(heroRow, { path: 'hero.image', label: 'Фото главного экрана' });

  var logosRow = document.getElementById('logos-row');
  logosRow.innerHTML = '';
  createImageField(logosRow, { path: 'header.logo', label: 'Логотип в шапке' });
  createImageField(logosRow, { path: 'footer.logo', label: 'Логотип в футере' });

  renderCategoriesList();
  renderReviewsList();
}

function bindInput(id, path) {
  var el = document.getElementById(id);
  if (!el) return;
  var value = getPath(state.content, path);
  el.value = typeof value === 'string' ? value : '';
  el.addEventListener('input', function () {
    setPath(state.content, path, el.value);
  });
}

/* --- Image upload (compression + API) --- */

function compressImage(file) {
  return new Promise(function (resolve, reject) {
    if (!file.type || file.type.indexOf('image/') !== 0) {
      reject(new Error('Выберите файл изображения'));
      return;
    }

    var reader = new FileReader();
    reader.onload = function () {
      var img = new Image();
      img.onload = function () {
        var maxDim = 1600;
        var w = img.width;
        var h = img.height;
        if (w > maxDim || h > maxDim) {
          if (w > h) { h = Math.round(h * maxDim / w); w = maxDim; }
          else { w = Math.round(w * maxDim / h); h = maxDim; }
        }

        var canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        var ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, w, h);

        function tryQuality(q) {
          canvas.toBlob(function (blob) {
            if (!blob) { reject(new Error('Не удалось обработать изображение')); return; }
            if (blob.size > 1.5 * 1024 * 1024 && q > 0.4) {
              tryQuality(q - 0.15);
              return;
            }
            var blobReader = new FileReader();
            blobReader.onload = function () {
              var base64 = String(blobReader.result).split(',')[1];
              resolve({ dataBase64: base64, ext: 'jpg' });
            };
            blobReader.onerror = function () { reject(new Error('Не удалось обработать изображение')); };
            blobReader.readAsDataURL(blob);
          }, 'image/jpeg', q);
        }

        tryQuality(0.85);
      };
      img.onerror = function () { reject(new Error('Не удалось прочитать изображение')); };
      img.src = String(reader.result);
    };
    reader.onerror = function () { reject(new Error('Не удалось прочитать файл')); };
    reader.readAsDataURL(file);
  });
}

function uploadImageFile(file, filenameBase) {
  return compressImage(file).then(function (result) {
    var filename = (filenameBase || 'photo').replace(/[^a-zA-Z0-9-_]+/g, '-') + '.' + result.ext;
    return apiPost('/api/upload', { filename: filename, dataBase64: result.dataBase64 }, true);
  }).then(function (data) { return data.path; });
}

/* --- Generic single-image field (hero, logos) --- */

function createImageField(container, opts) {
  var wrap = document.createElement('div');
  wrap.className = 'image-field';

  var labelEl = document.createElement('span');
  labelEl.className = 'image-field__label';
  labelEl.textContent = opts.label;

  var previewWrap = document.createElement('div');
  previewWrap.className = 'image-field__preview-wrap';

  var currentVal = getPath(state.content, opts.path);
  var img = null;
  if (currentVal) {
    img = document.createElement('img');
    img.src = toAbsolute(currentVal);
    previewWrap.appendChild(img);
  } else {
    previewWrap.classList.add('is-empty');
  }

  var fileInput = document.createElement('input');
  fileInput.type = 'file';
  fileInput.accept = 'image/*';

  var actions = document.createElement('div');
  actions.className = 'image-field__actions';

  var uploadBtn = document.createElement('button');
  uploadBtn.type = 'button';
  uploadBtn.className = 'btn btn-outline btn-sm';
  uploadBtn.textContent = currentVal ? 'Заменить' : 'Загрузить';
  uploadBtn.addEventListener('click', function () { fileInput.click(); });

  fileInput.addEventListener('change', function () {
    var file = fileInput.files[0];
    if (!file) return;
    previewWrap.classList.add('is-uploading');

    uploadImageFile(file, opts.path.replace(/\./g, '-')).then(function (path) {
      setPath(state.content, opts.path, path);
      previewWrap.classList.remove('is-uploading', 'is-empty');
      if (!img) {
        img = document.createElement('img');
        previewWrap.appendChild(img);
      }
      img.src = toAbsolute(path);
      uploadBtn.textContent = 'Заменить';
      showToast('Фото загружено. Не забудьте сохранить изменения.', 'success');
    }).catch(function (err) {
      previewWrap.classList.remove('is-uploading');
      showToast(err.message || 'Ошибка загрузки фото', 'error');
    }).finally(function () {
      fileInput.value = '';
    });
  });

  actions.appendChild(uploadBtn);
  wrap.appendChild(labelEl);
  wrap.appendChild(previewWrap);
  wrap.appendChild(actions);
  wrap.appendChild(fileInput);
  container.appendChild(wrap);
}

/* --- Menu categories management --- */

function renderCategoriesList() {
  var listEl = document.getElementById('categoriesList');
  listEl.innerHTML = '';
  var categories = state.content.menu.categories;

  categories.forEach(function (cat, catIdx) {
    var card = document.createElement('div');
    card.className = 'category-card';

    var head = document.createElement('div');
    head.className = 'category-card__head';

    var titleInput = document.createElement('input');
    titleInput.type = 'text';
    titleInput.value = cat.title;
    titleInput.placeholder = 'Название категории';
    titleInput.addEventListener('input', function () { cat.title = titleInput.value; });

    var orderWrap = document.createElement('div');
    orderWrap.className = 'category-card__order';

    var upBtn = createIconBtn('↑', 'Переместить выше', function () {
      if (catIdx === 0) return;
      categories.splice(catIdx, 1);
      categories.splice(catIdx - 1, 0, cat);
      renderCategoriesList();
    });
    upBtn.disabled = catIdx === 0;

    var downBtn = createIconBtn('↓', 'Переместить ниже', function () {
      if (catIdx === categories.length - 1) return;
      categories.splice(catIdx, 1);
      categories.splice(catIdx + 1, 0, cat);
      renderCategoriesList();
    });
    downBtn.disabled = catIdx === categories.length - 1;

    var delBtn = createIconBtn('✕', 'Удалить категорию', function () {
      if (!confirm('Удалить категорию «' + cat.title + '» вместе со всеми фото?')) return;
      categories.splice(catIdx, 1);
      renderCategoriesList();
    }, true);

    orderWrap.appendChild(upBtn);
    orderWrap.appendChild(downBtn);
    orderWrap.appendChild(delBtn);

    head.appendChild(titleInput);
    head.appendChild(orderWrap);

    var grid = document.createElement('div');
    grid.className = 'items-grid';

    (cat.items || []).forEach(function (item) {
      grid.appendChild(createMenuItemCard(cat, item));
    });

    var addCard = document.createElement('button');
    addCard.type = 'button';
    addCard.className = 'item-card item-card--add';
    addCard.textContent = '+ Добавить блюдо';
    addCard.addEventListener('click', function () {
      openItemEditor(cat, null);
    });
    grid.appendChild(addCard);

    card.appendChild(head);
    card.appendChild(grid);
    listEl.appendChild(card);
  });

  if (!categories.length) {
    var empty = document.createElement('p');
    empty.className = 'hint-text';
    empty.textContent = 'Категорий пока нет. Добавьте первую с помощью кнопки выше.';
    listEl.appendChild(empty);
  }
}

function createMenuItemCard(cat, item) {
  var card = document.createElement('div');
  card.className = 'item-card' + (item.inStock === false ? ' is-off' : '');

  var preview = document.createElement('div');
  preview.className = 'item-card__preview' + (item.image ? '' : ' is-empty');

  var img = null;
  if (item.image) {
    img = document.createElement('img');
    img.src = toAbsolute(item.image);
    preview.appendChild(img);
  }

  var fileInput = document.createElement('input');
  fileInput.type = 'file';
  fileInput.accept = 'image/*';

  preview.addEventListener('click', function () { fileInput.click(); });

  fileInput.addEventListener('change', function () {
    var file = fileInput.files[0];
    if (!file) return;
    preview.classList.add('is-uploading');

    uploadImageFile(file, (item.id || cat.id || 'item') + '-' + Date.now()).then(function (path) {
      item.image = path;
      preview.classList.remove('is-uploading', 'is-empty');
      if (!img) {
        img = document.createElement('img');
        preview.insertBefore(img, preview.firstChild);
      }
      img.src = toAbsolute(path);
      showToast('Фото загружено. Не забудьте сохранить изменения.', 'success');
    }).catch(function (err) {
      preview.classList.remove('is-uploading');
      showToast(err.message || 'Ошибка загрузки фото', 'error');
    }).finally(function () {
      fileInput.value = '';
    });
  });

  var title = document.createElement('div');
  title.className = 'item-card__title';
  title.textContent = item.title || item.alt || 'Без названия';

  var meta = document.createElement('div');
  meta.className = 'item-card__meta';
  meta.textContent = itemMetaText(item);

  var stockLabel = document.createElement('label');
  stockLabel.className = 'item-card__stock';
  var stockBox = document.createElement('input');
  stockBox.type = 'checkbox';
  stockBox.checked = item.inStock !== false;
  stockBox.addEventListener('change', function () {
    item.inStock = stockBox.checked;
    card.classList.toggle('is-off', !stockBox.checked);
    meta.textContent = itemMetaText(item);
  });
  stockLabel.appendChild(stockBox);
  stockLabel.appendChild(document.createTextNode(' В наличии'));

  var actions = document.createElement('div');
  actions.className = 'item-card__actions';

  var editBtn = document.createElement('button');
  editBtn.type = 'button';
  editBtn.className = 'btn btn-outline btn-sm';
  editBtn.textContent = 'Изменить';
  editBtn.addEventListener('click', function () { openItemEditor(cat, item); });

  var removeBtn = document.createElement('button');
  removeBtn.type = 'button';
  removeBtn.className = 'item-card__remove';
  removeBtn.textContent = 'Удалить';
  removeBtn.addEventListener('click', function () {
    if (!confirm('Удалить «' + (item.title || 'блюдо') + '»?')) return;
    var idx = cat.items.indexOf(item);
    if (idx > -1) cat.items.splice(idx, 1);
    renderCategoriesList();
  });

  actions.appendChild(editBtn);
  actions.appendChild(removeBtn);

  card.appendChild(preview);
  card.appendChild(title);
  card.appendChild(meta);
  card.appendChild(stockLabel);
  card.appendChild(actions);
  card.appendChild(fileInput);
  return card;
}

function itemMetaText(item) {
  var opts = item.options || [];
  var prices = opts.map(function (o) { return Number(o.price) || 0; });
  var min = prices.length ? Math.min.apply(null, prices) : 0;
  var parts = [];
  if (item.inStock === false) parts.push('СТОП-ЛИСТ');
  if (opts.length > 1) parts.push(opts.length + ' поз. · от ' + min.toLocaleString('ru-RU') + ' ₸');
  else parts.push(min ? min.toLocaleString('ru-RU') + ' ₸' : 'цена не задана');
  if (item.badge) parts.push(item.badge);
  return parts.join(' · ');
}

/* Приводит старые записи меню к новой структуре (id, options, inStock) */
function normalizeMenu(content) {
  ((content.menu && content.menu.categories) || []).forEach(function (cat) {
    cat.items = cat.items || [];
    cat.items.forEach(function (item) {
      if (!item.id) item.id = 'item-' + Math.random().toString(36).slice(2, 9);
      if (item.title === undefined) item.title = item.alt || '';
      if (item.inStock === undefined) item.inStock = true;
      if (!Array.isArray(item.options) || !item.options.length) {
        item.options = [{ optionId: item.id + '-1', name: item.title, description: '', price: Number(item.price) || 0, inStock: true }];
      }
      item.options.forEach(function (o, i) {
        if (!o.optionId) o.optionId = item.id + '-' + (i + 1);
        if (o.inStock === undefined) o.inStock = true;
      });
    });
  });
}

/* --- Редактор карточки блюда (модальное окно) --- */

var editor = { cat: null, item: null, draft: null, catId: null };

function newOption(card) {
  return {
    optionId: card.id + '-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5),
    name: '',
    description: '',
    group: '',
    price: 0,
    inStock: true
  };
}

function openItemEditor(cat, item) {
  editor.cat = cat;
  editor.item = item || null;
  editor.catId = cat.id;
  editor.draft = item
    ? JSON.parse(JSON.stringify(item))
    : { id: 'item-' + Date.now().toString(36), title: '', alt: '', image: '', badge: '', description: '', inStock: true, options: [] };
  if (!editor.draft.options.length) editor.draft.options.push(newOption(editor.draft));

  document.getElementById('itemModalTitle').textContent = item ? 'Редактирование блюда' : 'Новое блюдо';
  renderItemEditor();
  document.getElementById('itemModal').hidden = false;
  document.body.style.overflow = 'hidden';
  var first = document.querySelector('#itemModalBody input[type="text"]');
  if (first) first.focus();
}

function closeItemEditor() {
  var modal = document.getElementById('itemModal');
  if (!modal || modal.hidden) return;
  modal.hidden = true;
  document.body.style.overflow = '';
  editor.draft = null;
}

function editorField(labelText, control, wide) {
  var label = document.createElement('label');
  if (wide) label.className = 'form-grid__wide';
  label.appendChild(document.createTextNode(labelText));
  label.appendChild(control);
  return label;
}

function editorInput(type, value, onInput) {
  var input = document.createElement('input');
  input.type = type;
  input.value = value === undefined || value === null ? '' : value;
  input.addEventListener('input', function () { onInput(input.value); });
  return input;
}

function renderItemEditor() {
  var d = editor.draft;
  var body = document.getElementById('itemModalBody');
  body.innerHTML = '';

  /* Блок 1: карточка на сайте */
  var sec1 = document.createElement('div');
  sec1.className = 'editor-sec';
  var h1 = document.createElement('h3');
  h1.textContent = 'Карточка на сайте';
  sec1.appendChild(h1);

  var top = document.createElement('div');
  top.className = 'editor-top';

  var preview = document.createElement('div');
  preview.className = 'item-card__preview editor-photo' + (d.image ? '' : ' is-empty');
  if (d.image) {
    var pimg = document.createElement('img');
    pimg.src = toAbsolute(d.image);
    preview.appendChild(pimg);
  }
  var fileInput = document.createElement('input');
  fileInput.type = 'file';
  fileInput.accept = 'image/*';
  preview.addEventListener('click', function () { fileInput.click(); });
  fileInput.addEventListener('change', function () {
    var file = fileInput.files[0];
    if (!file) return;
    preview.classList.add('is-uploading');
    uploadImageFile(file, d.id + '-' + Date.now()).then(function (path) {
      d.image = path;
      showToast('Фото загружено. Не забудьте сохранить изменения.', 'success');
      renderItemEditor();
    }).catch(function (err) {
      preview.classList.remove('is-uploading');
      showToast(err.message || 'Ошибка загрузки фото', 'error');
    }).finally(function () { fileInput.value = ''; });
  });

  var grid = document.createElement('div');
  grid.className = 'form-grid editor-grid';
  grid.appendChild(editorField('Название карточки', editorInput('text', d.title, function (v) { d.title = v; }), true));

  var catSelect = document.createElement('select');
  state.content.menu.categories.forEach(function (c) {
    var o = document.createElement('option');
    o.value = c.id;
    o.textContent = c.title;
    if (c.id === editor.catId) o.selected = true;
    catSelect.appendChild(o);
  });
  catSelect.addEventListener('change', function () { editor.catId = catSelect.value; });
  grid.appendChild(editorField('Категория', catSelect));

  var badgeSelect = document.createElement('select');
  ['', 'Хит', 'Шеф рекомендует', 'Новинка'].forEach(function (b) {
    var o = document.createElement('option');
    o.value = b;
    o.textContent = b || '— без бейджа —';
    if ((d.badge || '') === b) o.selected = true;
    badgeSelect.appendChild(o);
  });
  badgeSelect.addEventListener('change', function () { d.badge = badgeSelect.value; });
  grid.appendChild(editorField('Бейдж на фото', badgeSelect));

  var desc = document.createElement('textarea');
  desc.rows = 2;
  desc.value = d.description || '';
  desc.placeholder = 'Например: состав набора или короткое описание (необязательно)';
  desc.addEventListener('input', function () { d.description = desc.value; });
  grid.appendChild(editorField('Описание карточки', desc, true));

  var stockLabel = document.createElement('label');
  stockLabel.className = 'editor-stock form-grid__wide';
  var stockBox = document.createElement('input');
  stockBox.type = 'checkbox';
  stockBox.checked = d.inStock !== false;
  stockBox.addEventListener('change', function () { d.inStock = stockBox.checked; });
  stockLabel.appendChild(stockBox);
  stockLabel.appendChild(document.createTextNode(' Карточка в наличии (снять = «Стоп-лист», блюдо нельзя заказать)'));
  grid.appendChild(stockLabel);

  top.appendChild(preview);
  top.appendChild(fileInput);
  top.appendChild(grid);
  sec1.appendChild(top);
  body.appendChild(sec1);

  /* Блок 2: позиции внутри карточки */
  var sec2 = document.createElement('div');
  sec2.className = 'editor-sec';
  var head2 = document.createElement('div');
  head2.className = 'card-header-row';
  var h2 = document.createElement('h3');
  h2.textContent = 'Позиции и цены';
  var addOpt = document.createElement('button');
  addOpt.type = 'button';
  addOpt.className = 'btn btn-outline btn-sm';
  addOpt.textContent = '+ Добавить позицию';
  addOpt.addEventListener('click', function () {
    d.options.push(newOption(d));
    renderOptionRows(optsWrap);
  });
  head2.appendChild(h2);
  head2.appendChild(addOpt);
  sec2.appendChild(head2);

  var hint = document.createElement('p');
  hint.className = 'hint-text';
  hint.textContent = 'Одна позиция — гость добавит блюдо в корзину одним нажатием. Несколько позиций (размеры, блюда на одном фото) — гость выберет их в окне. Группа — необязательный заголовок раздела внутри окна (например, «Рис снаружи»).';
  sec2.appendChild(hint);

  var optsWrap = document.createElement('div');
  optsWrap.className = 'opt-rows';
  sec2.appendChild(optsWrap);
  body.appendChild(sec2);
  renderOptionRows(optsWrap);
}

function renderOptionRows(wrap) {
  var d = editor.draft;
  wrap.innerHTML = '';
  d.options.forEach(function (o, idx) {
    var row = document.createElement('div');
    row.className = 'opt-row' + (o.inStock === false ? ' is-off' : '');

    var group = editorInput('text', o.group || '', function (v) { o.group = v; });
    group.placeholder = 'Группа';
    var name = editorInput('text', o.name, function (v) { o.name = v; });
    name.placeholder = 'Название (например, 30 см)';
    var descr = editorInput('text', o.description || '', function (v) { o.description = v; });
    descr.placeholder = 'Состав (необязательно)';
    var price = editorInput('number', o.price || '', function (v) { o.price = Number(v) || 0; });
    price.placeholder = 'Цена, ₸';
    price.min = '0';
    price.step = '50';

    var stockWrap = document.createElement('label');
    stockWrap.className = 'opt-row__stock';
    var stock = document.createElement('input');
    stock.type = 'checkbox';
    stock.checked = o.inStock !== false;
    stock.addEventListener('change', function () {
      o.inStock = stock.checked;
      row.classList.toggle('is-off', !stock.checked);
    });
    stockWrap.appendChild(stock);
    stockWrap.appendChild(document.createTextNode(' в наличии'));

    var del = document.createElement('button');
    del.type = 'button';
    del.className = 'icon-btn icon-btn--danger';
    del.textContent = '✕';
    del.title = 'Удалить позицию';
    del.addEventListener('click', function () {
      if (d.options.length === 1) { showToast('В карточке должна быть хотя бы одна позиция', 'error'); return; }
      d.options.splice(idx, 1);
      renderOptionRows(wrap);
    });

    [group, name, descr, price, stockWrap, del].forEach(function (n) { row.appendChild(n); });
    wrap.appendChild(row);
  });
}

function applyItemEditor() {
  var d = editor.draft;
  d.title = (d.title || '').trim();
  d.description = (d.description || '').trim();
  if (!d.title) { showToast('Укажите название карточки', 'error'); return; }
  if (!d.image) { showToast('Добавьте фото карточки', 'error'); return; }

  for (var i = 0; i < d.options.length; i++) {
    var o = d.options[i];
    o.name = (o.name || '').trim();
    o.description = (o.description || '').trim();
    o.group = (o.group || '').trim();
    if (!o.group) delete o.group;
    if (!o.name) { showToast('Укажите название у каждой позиции', 'error'); return; }
    if (!(Number(o.price) > 0)) { showToast('Укажите цену для «' + o.name + '»', 'error'); return; }
  }

  d.alt = d.title;
  var target = state.content.menu.categories.filter(function (c) { return c.id === editor.catId; })[0];
  if (!target) { showToast('Выберите категорию', 'error'); return; }

  if (editor.item) {
    var from = editor.cat;
    var idx = from.items.indexOf(editor.item);
    if (from === target && idx > -1) {
      target.items[idx] = d;
    } else {
      if (idx > -1) from.items.splice(idx, 1);
      target.items.push(d);
    }
  } else {
    target.items = target.items || [];
    target.items.push(d);
  }

  closeItemEditor();
  renderCategoriesList();
  showToast('Карточка обновлена. Не забудьте сохранить изменения.', 'success');
}

function createIconBtn(symbol, title, onClick, danger) {
  var btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'icon-btn' + (danger ? ' icon-btn--danger' : '');
  btn.textContent = symbol;
  btn.title = title;
  btn.addEventListener('click', onClick);
  return btn;
}

function onAddCategory() {
  var title = prompt('Название новой категории меню:');
  if (!title) return;
  var id = slugify(title) + '-' + Date.now().toString(36);
  state.content.menu.categories.push({ id: id, title: title, items: [] });
  renderCategoriesList();
}

function slugify(text) {
  var map = {
    'а': 'a', 'б': 'b', 'в': 'v', 'г': 'g', 'д': 'd', 'е': 'e', 'ё': 'e', 'ж': 'zh', 'з': 'z',
    'и': 'i', 'й': 'y', 'к': 'k', 'л': 'l', 'м': 'm', 'н': 'n', 'о': 'o', 'п': 'p', 'р': 'r',
    'с': 's', 'т': 't', 'у': 'u', 'ф': 'f', 'х': 'h', 'ц': 'c', 'ч': 'ch', 'ш': 'sh', 'щ': 'sch',
    'ъ': '', 'ы': 'y', 'ь': '', 'э': 'e', 'ю': 'yu', 'я': 'ya'
  };
  return text
    .toLowerCase()
    .split('')
    .map(function (ch) { return map[ch] !== undefined ? map[ch] : ch; })
    .join('')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'category';
}

/* --- Reviews management --- */

function renderReviewsList() {
  var listEl = document.getElementById('reviewsList');
  listEl.innerHTML = '';
  var images = state.content.reviews.images;

  images.forEach(function (src, idx) {
    var thumb = document.createElement('div');
    thumb.className = 'review-thumb' + (src ? '' : ' is-empty');

    var img = null;
    if (src) {
      img = document.createElement('img');
      img.src = toAbsolute(src);
      thumb.appendChild(img);
    }

    var fileInput = document.createElement('input');
    fileInput.type = 'file';
    fileInput.accept = 'image/*';

    thumb.addEventListener('click', function (e) {
      if (e.target.classList.contains('review-thumb__remove')) return;
      fileInput.click();
    });

    fileInput.addEventListener('change', function () {
      var file = fileInput.files[0];
      if (!file) return;
      thumb.classList.add('is-uploading');

      uploadImageFile(file, 'review-' + (idx + 1) + '-' + Date.now()).then(function (path) {
        images[idx] = path;
        thumb.classList.remove('is-uploading', 'is-empty');
        if (!img) {
          img = document.createElement('img');
          thumb.insertBefore(img, thumb.firstChild);
        }
        img.src = toAbsolute(path);
        showToast('Фото загружено. Не забудьте сохранить изменения.', 'success');
      }).catch(function (err) {
        thumb.classList.remove('is-uploading');
        showToast(err.message || 'Ошибка загрузки фото', 'error');
      }).finally(function () {
        fileInput.value = '';
      });
    });

    var removeBtn = document.createElement('button');
    removeBtn.type = 'button';
    removeBtn.className = 'review-thumb__remove';
    removeBtn.textContent = '✕';
    removeBtn.title = 'Удалить';
    removeBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      images.splice(idx, 1);
      renderReviewsList();
    });

    thumb.appendChild(fileInput);
    thumb.appendChild(removeBtn);
    listEl.appendChild(thumb);
  });

  if (!images.length) {
    var empty = document.createElement('p');
    empty.className = 'hint-text';
    empty.textContent = 'Отзывов пока нет. Добавьте первый с помощью кнопки выше.';
    listEl.appendChild(empty);
  }
}

function onAddReview() {
  state.content.reviews.images = state.content.reviews.images || [];
  state.content.reviews.images.push('');
  renderReviewsList();
}

/* --- Save --- */

function saveContent(btn) {
  setSaveStatus('Сохранение…');
  btn.disabled = true;

  apiPost('/api/content', state.content, true).then(function () {
    setSaveStatus('Сохранено ✓ (сайт обновится за ~30–60 сек)', 'success');
    showToast('Изменения сохранены. Сайт обновится автоматически в течение минуты.', 'success');
  }).catch(function (err) {
    setSaveStatus('Ошибка сохранения', 'error');
    showToast(err.message || 'Не удалось сохранить изменения', 'error');
    if (err.status === 401) logout();
  }).finally(function () {
    btn.disabled = false;
  });
}

/* --- UI feedback --- */

var toastTimer = null;
function showToast(message, type) {
  var el = document.getElementById('toast');
  el.textContent = message;
  el.className = 'toast' + (type ? ' toast--' + type : '');
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(function () { el.hidden = true; }, 4500);
}

function setSaveStatus(text, type) {
  var el = document.getElementById('saveStatus');
  el.textContent = text;
  el.className = 'save-status' + (type ? ' save-status--' + type : '');
  setTimeout(function () {
    if (el.textContent === text) el.textContent = '';
  }, 6000);
}
