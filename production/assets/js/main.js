/* ==========================================================================
   Snow Field Pizza Point — Unified Client Engine (v4 Strict Architecture)
   Theme Toggle · Public Takeaway · Partner Redirects (Swiggy & Zomato)
   Undisclosed Signed Table QR · Real-Time Sync · WhatsApp Dispatch · Admin
   ========================================================================== */

(function () {
  'use strict';

  const WHATSAPP_NUMBER = '919700880266';
  const CART_KEY = 'sf_kurnool_cart_v1';
  const TABLE_CART_KEY = 'sf_kurnool_table_cart_v1';
  const DRAFT_KEY = 'sf_order_draft_v1';
  const THEME_KEY = 'sf_theme_v2';
  const VENUE_NAME = 'Snow Field Pizza Point (Park Rd, Kurnool)';

  const QUICK_BESTSELLERS = [
    { id: 'sf-021', name: 'Chicken Cheese Pizza', price: 160, dietary: 'non-veg', image: 'assets/images/dishes/sf-021.jpg' },
    { id: 'sf-022', name: 'Kaju Chicken Pizza', price: 190, dietary: 'non-veg', image: 'assets/images/dishes/sf-022.jpg' },
    { id: 'sf-030', name: 'Veg Cheese Pizza', price: 150, dietary: 'veg', image: 'assets/images/dishes/sf-030.jpg' },
    { id: 'sf-124', name: 'Lava Cake with Ice-cream', price: 160, dietary: 'veg', image: 'assets/images/dishes/sf-124.jpg' }
  ];

  let lastClearedCart = null;
  let lastTriggerEl = null;

  function applyTheme(theme, persist = true) {
    const resolved = theme === 'dark' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', resolved);
    if (persist) {
      try {
        localStorage.setItem(THEME_KEY, resolved);
      } catch {
        // ignore storage errors
      }
    }
    document.querySelectorAll('.js-theme-toggle').forEach((btn) => {
      const nextLabel = resolved === 'dark' ? 'Switch to light mode' : 'Switch to dark mode';
      btn.setAttribute('aria-pressed', resolved === 'dark' ? 'true' : 'false');
      btn.setAttribute('aria-label', nextLabel);
      btn.setAttribute('title', nextLabel);
    });
  }

  function initThemeToggle() {
    const initial = document.documentElement.getAttribute('data-theme') || 'light';
    applyTheme(initial, false);
    document.querySelectorAll('.js-theme-toggle').forEach((btn) => {
      btn.addEventListener('click', () => {
        const current = document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
        applyTheme(current === 'dark' ? 'light' : 'dark', true);
      });
    });
  }

  const isTablePage = () => document.body.classList.contains('page-table');
  const activeCartStorageKey = () => (isTablePage() ? TABLE_CART_KEY : CART_KEY);

  let cart = loadCart();
  let allMenuItems = [];
  let menuCategories = [];
  let activeGeo = null;

  function loadCart() {
    try {
      const raw = localStorage.getItem(activeCartStorageKey());
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  }

  function saveCart(nextCart) {
    try {
      localStorage.setItem(activeCartStorageKey(), JSON.stringify(nextCart));
    } catch {
      // ignore quota error
    }
  }

  function clearCartWithUndo() {
    if (cart.length === 0) return;
    lastClearedCart = cart.map((c) => ({ ...c }));
    cart = [];
    saveCart(cart);
    syncAllCartUI();
  }

  function restoreClearedCart() {
    if (!lastClearedCart || !lastClearedCart.length) return;
    cart = lastClearedCart;
    lastClearedCart = null;
    saveCart(cart);
    syncAllCartUI();
  }

  function readDraft() {
    try {
      const raw = sessionStorage.getItem(DRAFT_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  }

  function writeDraft(patch) {
    try {
      const prev = readDraft();
      sessionStorage.setItem(DRAFT_KEY, JSON.stringify({ ...prev, ...patch }));
    } catch {
      // ignore storage errors
    }
  }

  function openWhatsAppAndRenderTicket({ targetEl, waUrl, badgeText, titleText, metaHtml }) {
    let popupOpened = false;
    try {
      const win = window.open(waUrl, '_blank', 'noopener');
      popupOpened = Boolean(win);
    } catch {
      popupOpened = false;
    }

    if (!targetEl) return;
    targetEl.hidden = false;
    targetEl.innerHTML = `
      <div class="qr-plaque-box" style="grid-template-columns: minmax(0, 1fr); margin-top: 14px;">
        <div style="display: flex; flex-direction: column; gap: 8px;">
          <span class="qr-verify-badge">${escapeHtml(badgeText)}</span>
          <strong style="font-size: 0.96rem;">${escapeHtml(titleText)}</strong>
          <p style="font-size: 0.84rem; color: var(--ink-muted);">${metaHtml}</p>
          <div class="step-2-callout" role="status">
            <strong>Step 2 of 2:</strong> Tap <em>Send</em> inside WhatsApp so our Park Road kitchen receives your order.${popupOpened ? '' : ' (Your browser blocked auto-opening—tap the WhatsApp button below.)'}
          </div>
          <div style="display: flex; flex-wrap: wrap; gap: 8px; align-items: center;">
            <a href="${escapeHtml(waUrl)}" target="_blank" rel="noopener" class="btn btn-primary btn-sm">Open Pre-Filled WhatsApp Message</a>
            <button type="button" class="btn btn-outline btn-sm js-clear-after-order">Clear Bag &amp; Start New</button>
          </div>
        </div>
      </div>
    `;
    targetEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function validateIndianPhone(raw) {
    const digits = String(raw || '').replace(/\D/g, '');
    const normalized = digits.length === 12 && digits.startsWith('91') ? digits.slice(2) : digits;
    return /^[6-9]\d{9}$/.test(normalized) ? normalized : null;
  }

  function showLiveToast(msg) {
    let toast = document.getElementById('sf-live-toast');
    if (!toast) {
      toast = document.createElement('div');
      toast.id = 'sf-live-toast';
      toast.className = 'live-toast';
      toast.setAttribute('role', 'status');
      document.body.appendChild(toast);
    }
    toast.textContent = msg;
    toast.hidden = false;
    clearTimeout(toast._timer);
    toast._timer = setTimeout(() => { toast.hidden = true; }, 2600);
  }

  function reconcileCartWithMenu() {
    if (!allMenuItems.length || !cart.length) return;
    let changed = false;
    const next = [];
    for (const c of cart) {
      const live = allMenuItems.find((m) => m.id === c.id);
      if (!live) {
        changed = true; // removed/hidden by admin
        continue;
      }
      if (live.price !== c.price || live.name !== c.name || live.image !== c.image) {
        next.push({
          ...c,
          name: live.name,
          price: Number(live.price),
          image: live.image || c.image,
        });
        changed = true;
      } else {
        next.push(c);
      }
    }
    if (changed) {
      cart = next;
      saveCart(cart);
    }
  }

  function getCartTotals() {
    let count = 0;
    let subtotal = 0;
    for (const item of cart) {
      count += item.qty;
      subtotal += item.price * item.qty;
    }
    return { count, subtotal };
  }

  function pulseCartTrigger() {
    document.querySelectorAll('.cart-trigger').forEach((el) => {
      el.classList.remove('is-pulsing');
      void el.offsetWidth;
      el.classList.add('is-pulsing');
    });
  }

  function addItemToCart(itemObj) {
    const existing = cart.find((c) => c.id === itemObj.id);
    if (existing) {
      existing.qty += 1;
    } else {
      cart.push({
        id: itemObj.id,
        name: itemObj.name,
        price: Number(itemObj.price),
        dietary: itemObj.dietary || 'veg',
        image: itemObj.image || '',
        qty: 1
      });
    }
    saveCart(cart);
    pulseCartTrigger();
    syncAllCartUI();
  }

  function updateItemQty(id, delta) {
    const idx = cart.findIndex((c) => c.id === id);
    if (idx === -1) return;
    cart[idx].qty += delta;
    if (cart[idx].qty <= 0) {
      cart.splice(idx, 1);
    }
    saveCart(cart);
    syncAllCartUI();
  }

  function getItemQty(id) {
    const found = cart.find((c) => c.id === id);
    return found ? found.qty : 0;
  }

  function renderActionControl(item) {
    const qty = getItemQty(item.id);
    if (qty > 0) {
      return `
        <div class="qty-stepper" data-item-id="${escapeHtml(item.id)}">
          <button type="button" class="qty-dec" aria-label="Decrease quantity of ${escapeHtml(item.name)}">−</button>
          <span class="tabular">${qty}</span>
          <button type="button" class="qty-inc" aria-label="Increase quantity of ${escapeHtml(item.name)}">+</button>
        </div>
      `;
    }
    return `<button type="button" class="add-btn" data-add-id="${escapeHtml(item.id)}">+ Add</button>`;
  }

  function renderCartDrawer() {
    const drawerBody = document.getElementById('cart-drawer-body');
    const drawerFoot = document.getElementById('cart-drawer-foot');
    if (!drawerBody || !drawerFoot) return;

    const { count, subtotal } = getCartTotals();

    if (cart.length === 0) {
      drawerBody.innerHTML = `
        <div style="padding: 20px 0; text-align: center; display: flex; flex-direction: column; gap: 12px; align-items: center;">
          <p class="lead" style="font-size: 0.94rem;">Your ${isTablePage() ? 'table order' : 'takeaway bag'} is empty.</p>
          <p style="font-size: 0.84rem; color: var(--ink-muted);">Pick pizzas, shakes, or ice creams for ${isTablePage() ? 'table service' : 'counter pickup'}.</p>
          ${lastClearedCart?.length ? `<button type="button" class="btn btn-outline btn-sm" id="drawer-undo-clear">Undo Clear (${lastClearedCart.length} items)</button>` : ''}
          ${isTablePage() ? '' : '<a href="menu.html" class="btn btn-primary btn-sm">Browse 139-Item Menu</a>'}
        </div>
      `;
      drawerFoot.innerHTML = '';
      document.getElementById('drawer-undo-clear')?.addEventListener('click', restoreClearedCart);
      return;
    }

    drawerBody.innerHTML = cart.map((item) => `
      <div class="cart-line">
        <div class="cart-line-info">
          <strong>${escapeHtml(item.name)}</strong>
          <span class="tabular">₹${item.price} × ${item.qty} = ₹${item.price * item.qty}</span>
        </div>
        <div class="qty-stepper" data-item-id="${escapeHtml(item.id)}">
          <button type="button" class="qty-dec" aria-label="Decrease ${escapeHtml(item.name)}">−</button>
          <span class="tabular">${item.qty}</span>
          <button type="button" class="qty-inc" aria-label="Increase ${escapeHtml(item.name)}">+</button>
        </div>
      </div>
    `).join('');

    const footerCta = isTablePage()
      ? `<button type="button" class="btn btn-primary btn-block" id="drawer-scroll-table-checkout">Review &amp; Send Table Order on WhatsApp</button>`
      : `<a href="order.html" class="btn btn-primary btn-block">Proceed to Takeaway Checkout</a>`;

    drawerFoot.innerHTML = `
      <div class="summary-row">
        <span>Items (${count})</span>
        <button type="button" class="btn btn-outline btn-sm" id="drawer-clear-cart" style="min-height: 28px; padding: 0 10px; font-size: 0.74rem;">Clear Bag</button>
      </div>
      <div class="summary-row total">
        <span>Order Total</span>
        <span class="tabular">₹${subtotal}</span>
      </div>
      ${footerCta}
    `;

    document.getElementById('drawer-clear-cart')?.addEventListener('click', clearCartWithUndo);
    document.getElementById('drawer-scroll-table-checkout')?.addEventListener('click', () => {
      document.getElementById('cart-close')?.click();
      document.getElementById('table-checkout-panel')?.scrollIntoView({ behavior: 'smooth' });
    });
  }

  function findKnownItem(id) {
    return (
      allMenuItems.find((i) => i.id === id) ||
      QUICK_BESTSELLERS.find((i) => i.id === id) ||
      cart.find((i) => i.id === id) ||
      window.__SF_STATIC_ITEMS__?.[id] ||
      null
    );
  }

  function syncInlineItemControls() {
    document.querySelectorAll('[data-card-action]').forEach((slot) => {
      const id = slot.dataset.cardAction;
      const item = findKnownItem(id);
      if (item) {
        slot.innerHTML = renderActionControl(item);
      }
    });
  }

  function syncOrderPageSummary() {
    const orderCartList = document.getElementById('order-cart-list');
    const orderTotalsBox = document.getElementById('order-totals-box');
    const submitBtns = document.querySelectorAll('.js-order-submit');
    const emptyHints = document.querySelectorAll('.js-empty-bag-hint');
    if (!orderCartList || !orderTotalsBox) return;

    const { count, subtotal } = getCartTotals();

    if (cart.length === 0) {
      const quickList = allMenuItems.length
        ? QUICK_BESTSELLERS.map((q) => findKnownItem(q.id) || q)
        : QUICK_BESTSELLERS;
      orderCartList.innerHTML = `
        <div style="padding: 12px; border-radius: var(--radius-md); background: var(--bg-surface);">
          <p style="font-weight: 600; font-size: 0.86rem; margin-bottom: 8px;">Your order bag is empty. Quick-add a favourite:</p>
          <div style="display: flex; flex-wrap: wrap; gap: 6px;">
            ${quickList.map((b) => `
              <button type="button" class="filter-chip" data-quick-add="${escapeHtml(b.id)}">
                + ${escapeHtml(b.name)} (₹${b.price})
              </button>
            `).join('')}
          </div>
        </div>
      `;
      orderTotalsBox.innerHTML = `
        <div class="summary-row total"><span>Order Total</span><span class="tabular">₹0</span></div>
      `;
      submitBtns.forEach((btn) => { btn.disabled = true; });
      emptyHints.forEach((h) => { h.hidden = false; });
      return;
    }

    submitBtns.forEach((btn) => { btn.disabled = false; });
    emptyHints.forEach((h) => { h.hidden = true; });

    orderCartList.innerHTML = cart.map((item) => `
      <div class="cart-line">
        <div class="cart-line-info">
          <strong>${escapeHtml(item.name)}</strong>
          <span class="tabular">₹${item.price} each</span>
        </div>
        <div style="display: flex; align-items: center; gap: 10px;">
          <div class="qty-stepper" data-item-id="${escapeHtml(item.id)}">
            <button type="button" class="qty-dec" aria-label="Decrease ${escapeHtml(item.name)}">−</button>
            <span class="tabular">${item.qty}</span>
            <button type="button" class="qty-inc" aria-label="Increase ${escapeHtml(item.name)}">+</button>
          </div>
          <strong class="tabular" style="min-width: 48px; text-align: right; font-size: 0.9rem;">₹${item.price * item.qty}</strong>
        </div>
      </div>
    `).join('');

    orderTotalsBox.innerHTML = `
      <div class="summary-row">
        <span>Items (${count})</span>
        <button type="button" class="btn btn-outline btn-sm" data-clear-order-bag style="min-height: 28px; padding: 0 10px; font-size: 0.74rem;">Clear Bag</button>
      </div>
      <div class="summary-row total">
        <span>Total Payable at Counter</span>
        <span class="tabular">₹${subtotal}</span>
      </div>
    `;
  }

  function syncAllCartUI() {
    const { count, subtotal } = getCartTotals();
    const showDock = count > 0 && !document.body.classList.contains('page-order') && !document.body.classList.contains('page-admin');
    document.body.classList.toggle('has-cart-items', showDock);
    document.querySelectorAll('.js-cart-count').forEach((el) => {
      el.textContent = String(count);
      el.classList.toggle('is-empty', count === 0);
    });
    document.querySelectorAll('.js-cart-subtotal').forEach((el) => {
      el.textContent = `₹${subtotal}`;
    });
    renderCartDrawer();
    syncInlineItemControls();
    syncOrderPageSummary();
  }

  // Global click delegation for cart actions
  document.addEventListener('click', (e) => {
    const addBtn = e.target.closest('[data-add-id]');
    if (addBtn) {
      const item = findKnownItem(addBtn.dataset.addId);
      if (item) addItemToCart(item);
      return;
    }
    const quickAdd = e.target.closest('[data-quick-add]');
    if (quickAdd) {
      const item = findKnownItem(quickAdd.dataset.quickAdd);
      if (item) addItemToCart(item);
      return;
    }
    const dec = e.target.closest('.qty-dec');
    if (dec) {
      const wrap = dec.closest('[data-item-id]');
      if (wrap) updateItemQty(wrap.dataset.itemId, -1);
      return;
    }
    const inc = e.target.closest('.qty-inc');
    if (inc) {
      const wrap = inc.closest('[data-item-id]');
      if (wrap) updateItemQty(wrap.dataset.itemId, 1);
      return;
    }
    if (e.target.closest('[data-clear-order-bag]') || e.target.closest('.js-clear-after-order')) {
      clearCartWithUndo();
      showLiveToast('Bag cleared — ready for next order');
    }
  });

  // Drawers with full focus containment & inert handling
  function initDrawers() {
    const mobileToggle = document.getElementById('mobile-toggle');
    const mobileClose = document.getElementById('mobile-close');
    const mobileDrawer = document.getElementById('mobile-nav-drawer');
    const cartDrawer = document.getElementById('cart-drawer');
    const cartBackdrop = document.getElementById('cart-backdrop');
    const cartClose = document.getElementById('cart-close');

    if (mobileDrawer) mobileDrawer.inert = true;
    if (cartDrawer) cartDrawer.inert = true;

    function syncBodyScroll() {
      const anyOpen = mobileDrawer?.classList.contains('open') || cartDrawer?.classList.contains('open');
      document.body.style.overflow = anyOpen ? 'hidden' : '';
    }

    function openMobileDrawer(trigger) {
      if (!mobileDrawer) return;
      lastTriggerEl = trigger || document.activeElement;
      mobileDrawer.inert = false;
      mobileDrawer.classList.add('open');
      mobileDrawer.setAttribute('aria-hidden', 'false');
      mobileToggle?.setAttribute('aria-expanded', 'true');
      syncBodyScroll();
      mobileClose?.focus();
    }

    function closeMobileDrawer() {
      if (!mobileDrawer || !mobileDrawer.classList.contains('open')) return;
      mobileDrawer.classList.remove('open');
      mobileDrawer.setAttribute('aria-hidden', 'true');
      mobileDrawer.inert = true;
      mobileToggle?.setAttribute('aria-expanded', 'false');
      syncBodyScroll();
      (lastTriggerEl || mobileToggle)?.focus();
    }

    if (mobileToggle && mobileDrawer) {
      mobileToggle.addEventListener('click', (e) => openMobileDrawer(e.currentTarget));
    }
    if (mobileClose && mobileDrawer) {
      mobileClose.addEventListener('click', closeMobileDrawer);
    }

    function openCart(trigger) {
      if (!cartDrawer || !cartBackdrop) return;
      lastTriggerEl = trigger || document.activeElement;
      cartDrawer.inert = false;
      cartDrawer.classList.add('open');
      cartBackdrop.classList.add('open');
      cartDrawer.setAttribute('aria-hidden', 'false');
      syncBodyScroll();
      cartClose?.focus();
    }
    function closeCart() {
      if (!cartDrawer || !cartBackdrop || !cartDrawer.classList.contains('open')) return;
      cartDrawer.classList.remove('open');
      cartBackdrop.classList.remove('open');
      cartDrawer.setAttribute('aria-hidden', 'true');
      cartDrawer.inert = true;
      syncBodyScroll();
      lastTriggerEl?.focus();
    }

    document.querySelectorAll('.js-open-cart').forEach((btn) => btn.addEventListener('click', (e) => openCart(e.currentTarget)));
    if (cartBackdrop) cartBackdrop.addEventListener('click', closeCart);
    if (cartClose) cartClose.addEventListener('click', closeCart);
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        closeCart();
        closeMobileDrawer();
      }
    });
  }

  // Shared Menu Grid Renderer (used by menu.html and table.html)
  function createMenuBrowser(opts) {
    const { menuGrid, searchInput, catChipsEl, dietBtns, countLabel } = opts;
    if (!menuGrid) return null;
    const categoryTrigger = document.getElementById('menu-category-trigger');
    const categoryDialog = document.getElementById('menu-category-dialog');
    const categoryClose = document.getElementById('menu-category-close');

    let activeCat = opts.initialCat || 'all';
    let activeDiet = 'all';
    let searchTerm = '';
    let hasRenderedOnce = false;
    let searchTimer = null;

    function syncDietPressed() {
      dietBtns.forEach((b) => {
        const isOn = b.dataset.dietFilter === activeDiet;
        b.classList.toggle('active', isOn);
        b.setAttribute('aria-pressed', isOn ? 'true' : 'false');
      });
    }

    function renderChips() {
      if (!catChipsEl) return;
      const chipsHtml = [
        `<button type="button" class="filter-chip ${activeCat === 'all' ? 'active' : ''}" data-cat="all" aria-pressed="${activeCat === 'all' ? 'true' : 'false'}">All (${allMenuItems.length})</button>`,
        ...menuCategories.map((c) => {
          const isOn = activeCat === c.slug;
          return `<button type="button" class="filter-chip ${isOn ? 'active' : ''}" data-cat="${escapeHtml(c.slug)}" aria-pressed="${isOn ? 'true' : 'false'}">${escapeHtml(c.category)} (${c.item_count})</button>`;
        })
      ];
      catChipsEl.innerHTML = chipsHtml.join('');
    }

    function renderItems() {
      if (hasRenderedOnce) {
        menuGrid.classList.add('is-filtering');
      }
      hasRenderedOnce = true;

      let filtered = allMenuItems.filter((item) => {
        if (activeCat !== 'all' && item.category_slug !== activeCat) return false;
        if (activeDiet === 'bestseller' && !item.bestseller) return false;
        if (['veg', 'non-veg', 'egg'].includes(activeDiet) && item.dietary !== activeDiet) return false;
        if (searchTerm) {
          const hay = `${item.name} ${item.category} ${item.subcategory}`.toLowerCase();
          if (!hay.includes(searchTerm)) return false;
        }
        return true;
      });

      // Surface local bestsellers first when browsing All without a search query
      if (activeCat === 'all' && !searchTerm && activeDiet === 'all') {
        filtered = [...filtered].sort((a, b) => Number(Boolean(b.bestseller)) - Number(Boolean(a.bestseller)));
      }

      if (countLabel) {
        countLabel.textContent = `${filtered.length} of ${allMenuItems.length} dishes`;
      }

      if (filtered.length === 0) {
        menuGrid.innerHTML = `
          <div class="panel" style="grid-column: 1 / -1; text-align: center;">
            <h3>No dishes match that filter</h3>
            <p class="lead" style="margin: 6px auto 14px;">Try clearing your search or switching back to all dishes.</p>
            <button type="button" class="btn btn-outline btn-sm" id="reset-menu-filters">Show All Dishes</button>
          </div>
        `;
        document.getElementById('reset-menu-filters')?.addEventListener('click', () => {
          activeCat = 'all';
          activeDiet = 'all';
          searchTerm = '';
          if (searchInput) searchInput.value = '';
          renderChips();
          syncDietPressed();
          renderItems();
        });
        return;
      }

      menuGrid.innerHTML = filtered.map((item) => {
        const dietLabel = item.dietary === 'non-veg' ? 'Non-Veg' : item.dietary === 'egg' ? 'Contains Egg' : 'Pure Veg';
        return `
          <article class="dish-card">
            <div class="dish-media">
              <img src="${escapeHtml(item.image)}" alt="${escapeHtml(item.name)}" width="600" height="450" loading="lazy">
            </div>
            <div class="dish-body">
              <div class="dish-top">
                <div class="dish-title-group">
                  <h3>${escapeHtml(item.name)}</h3>
                  <span class="dish-sub">${escapeHtml(item.subcategory)}</span>
                </div>
                <span class="dish-dietary-label"><span class="diet-mark ${escapeHtml(item.dietary)}" aria-hidden="true"></span><span>${dietLabel}</span></span>
              </div>
              ${item.bestseller ? `<span class="dish-badge bestseller">Popular Pick</span>` : ''}
              <div class="dish-footer">
                <span class="dish-price-label">Menu price</span>
                <span class="price-now tabular">₹${item.price}</span>
              </div>
            </div>
          </article>
        `;
      }).join('');
    }

    catChipsEl?.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-cat]');
      if (!btn) return;
      activeCat = btn.dataset.cat;
      catChipsEl.querySelectorAll('.filter-chip').forEach((b) => {
        const on = b === btn;
        b.classList.toggle('active', on);
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
      renderItems();
      if (categoryDialog) {
        categoryDialog.hidden = true;
        categoryTrigger?.setAttribute('aria-expanded', 'false');
        document.body.classList.remove('menu-category-open');
      }
      const headerHeight = document.querySelector('.site-header')?.getBoundingClientRect().height || 0;
      const menuControls = document.querySelector('.menu-controls');
      const controlsHeight = menuControls && getComputedStyle(menuControls).position === 'sticky'
        ? menuControls.getBoundingClientRect().height
        : 0;
      const menuTop = menuGrid.getBoundingClientRect().top + window.scrollY;
      window.scrollTo({
        top: Math.max(0, menuTop - headerHeight - controlsHeight - 8),
        behavior: 'instant'
      });
    });

    const closeCategoryMenu = () => {
      if (!categoryDialog || categoryDialog.hidden) return;
      categoryDialog.hidden = true;
      categoryTrigger?.setAttribute('aria-expanded', 'false');
      document.body.classList.remove('menu-category-open');
      categoryTrigger?.focus();
    };

    categoryTrigger?.addEventListener('click', () => {
      if (!categoryDialog) return;
      categoryDialog.hidden = false;
      categoryTrigger.setAttribute('aria-expanded', 'true');
      document.body.classList.add('menu-category-open');
      categoryClose?.focus();
    });
    categoryClose?.addEventListener('click', closeCategoryMenu);
    categoryDialog?.addEventListener('click', (event) => {
      if (event.target === categoryDialog) closeCategoryMenu();
    });
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') closeCategoryMenu();
    });

    syncDietPressed();
    let dietToastTimer;
    const dietToast = document.getElementById('diet-filter-toast');
    dietBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        activeDiet = btn.dataset.dietFilter;
        syncDietPressed();
        renderItems();
        if (activeDiet === 'veg' && dietToast) {
          dietToast.textContent = `Pure Veg menu activated · ${countLabel?.textContent || 'Showing vegetarian dishes'}`;
          dietToast.hidden = false;
          dietToast.classList.remove('is-visible');
          void dietToast.offsetWidth;
          dietToast.classList.add('is-visible');
          clearTimeout(dietToastTimer);
          dietToastTimer = window.setTimeout(() => {
            dietToast.classList.remove('is-visible');
            dietToast.hidden = true;
          }, 1500);
        }
      });
    });

    searchInput?.addEventListener('input', (e) => {
      clearTimeout(searchTimer);
      const val = e.target.value.trim().toLowerCase();
      searchTimer = setTimeout(() => {
        searchTerm = val;
        renderItems();
      }, 100);
    });

    return {
      refresh() {
        renderChips();
        syncDietPressed();
        renderItems();
      }
    };
  }

  // Hydrate Home page signature showcase & real-time sync (Zero cart clutter on home)
  async function initHomeOverrides() {
    const showcaseGrid = document.getElementById('home-showcase-grid');
    if (!showcaseGrid || !window.SnowFieldStore) return;

    async function refreshHome(isLiveEvent = false) {
      try {
        const merged = await window.SnowFieldStore.loadMergedMenu();
        allMenuItems = merged.items;
        menuCategories = merged.categories;
        reconcileCartWithMenu();
        showcaseGrid.querySelectorAll('[data-showcase-id]').forEach((card) => {
          const id = card.dataset.showcaseId;
          const updated = allMenuItems.find((i) => i.id === id);
          if (!updated) {
            card.hidden = true;
            return;
          }
          card.hidden = false;
          const img = card.querySelector('.showcase-media img');
          const title = card.querySelector('h3');
          const priceEl = card.querySelector('.js-showcase-price');
          if (img && updated.image) img.src = updated.image;
          if (title) title.textContent = updated.name;
          if (priceEl) priceEl.textContent = `₹${updated.price}`;
        });
        syncAllCartUI();
        if (isLiveEvent) showLiveToast('Menu updated live');
      } catch {
        // static fallback intact
      }
    }

    await refreshHome(false);
    window.SnowFieldStore.subscribeMenuUpdates(() => refreshHome(true));
  }

  // Full Public Menu Page (menu.html) with Real-Time Sync
  async function initMenuPage() {
    const menuGrid = document.getElementById('menu-grid');
    if (!menuGrid || isTablePage()) return;

    const browser = createMenuBrowser({
      menuGrid,
      searchInput: document.getElementById('menu-search'),
      catChipsEl: document.getElementById('cat-chips'),
      dietBtns: document.querySelectorAll('[data-diet-filter]'),
      countLabel: document.getElementById('menu-result-count'),
      initialCat: new URLSearchParams(window.location.search).get('cat') || 'all',
    });

    async function loadAndRender(isLiveEvent = false) {
      try {
        const data = window.SnowFieldStore
          ? await window.SnowFieldStore.loadMergedMenu()
          : await (await fetch('data/menu.json')).json();
        allMenuItems = data.items || [];
        menuCategories = data.categories || [];
        reconcileCartWithMenu();
        browser.refresh();
        syncAllCartUI();
        if (isLiveEvent) showLiveToast('Live menu synced from kitchen admin');
      } catch (err) {
        menuGrid.innerHTML = `<div class="panel"><p>Could not load menu data. Please serve this site over HTTP.</p></div>`;
        console.error(err);
      }
    }

    await loadAndRender(false);
    window.SnowFieldStore?.subscribeMenuUpdates(() => loadAndRender(true));
  }

  // Location Access Shared Binder
  function bindLocationButtons() {
    document.querySelectorAll('.js-locate-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const targetScope = btn.dataset.geoScope || 'general';
        const statusEl = document.getElementById(`geo-status-${targetScope}`);
        const detailEl = document.getElementById(`geo-detail-${targetScope}`);
        const dotEl = document.getElementById(`geo-dot-${targetScope}`);
        const origLabel = btn.textContent;
        btn.disabled = true;
        btn.textContent = 'Locating...';
        try {
          const loc = await window.SnowFieldStore.requestLocation();
          activeGeo = loc;
          dotEl?.classList.add('is-active');
          const distStr = loc.distanceKm < 1
            ? `${Math.round(loc.distanceKm * 1000)} m from U-Con Plaza`
            : `${loc.distanceKm.toFixed(1)} km from U-Con Plaza`;
          if (statusEl) {
            statusEl.textContent = loc.atVenue
              ? `Verified at Snow Field (${distStr})`
              : `GPS Active · ${distStr}`;
          }
          if (detailEl) {
            detailEl.innerHTML = `Your coordinates (${loc.lat}, ${loc.lng}). <a href="${escapeHtml(loc.directionsUrl)}" target="_blank" rel="noopener">Open Maps Directions</a>`;
          }
          writeDraft({ geo: loc });
        } catch (err) {
          if (statusEl) statusEl.textContent = 'Location unavailable';
          if (detailEl) detailEl.textContent = err.message;
        } finally {
          btn.disabled = false;
          btn.textContent = origLabel;
        }
      });
    });
  }

  // Public Order Page (Counter Takeaway Pickup + Family Table Reservation + Swiggy/Zomato Redirects)
  async function initOrderPage() {
    const takeawayForm = document.getElementById('form-takeaway-order');
    if (!takeawayForm) return;

    async function syncPublicOrderMenu(isLive = false) {
      if (!window.SnowFieldStore) return;
      try {
        const merged = await window.SnowFieldStore.loadMergedMenu();
        allMenuItems = merged.items;
        reconcileCartWithMenu();
        syncAllCartUI();
        if (isLive) showLiveToast('Prices updated from menu catalog');
      } catch {
        // fallback to QUICK_BESTSELLERS
      }
    }
    await syncPublicOrderMenu(false);
    window.SnowFieldStore?.subscribeMenuUpdates(() => syncPublicOrderMenu(true));

    bindLocationButtons();

    // Restore saved draft & GPS state across order <-> menu navigation
    const draft = readDraft();
    const nameInput = takeawayForm.querySelector('[data-field="name"]');
    const phoneInput = takeawayForm.querySelector('[data-field="phone"]');
    const slotInput = takeawayForm.querySelector('[data-field="slot"]');
    const notesInput = takeawayForm.querySelector('[data-field="notes"]');
    if (nameInput && draft.name) nameInput.value = draft.name;
    if (phoneInput && draft.phone) phoneInput.value = draft.phone;
    if (slotInput && draft.slot) slotInput.value = draft.slot;
    if (notesInput && draft.notes) notesInput.value = draft.notes;
    if (draft.geo && !activeGeo) {
      activeGeo = draft.geo;
      const dot = document.getElementById('geo-dot-takeaway');
      const statusEl = document.getElementById('geo-status-takeaway');
      const detailEl = document.getElementById('geo-detail-takeaway');
      dot?.classList.add('is-active');
      const distStr = activeGeo.distanceKm < 1
        ? `${Math.round(activeGeo.distanceKm * 1000)} m from U-Con Plaza`
        : `${activeGeo.distanceKm.toFixed(1)} km from U-Con Plaza`;
      if (statusEl) statusEl.textContent = activeGeo.atVenue ? `Verified at Snow Field (${distStr})` : `GPS Active · ${distStr}`;
      if (detailEl) detailEl.innerHTML = `Your coordinates (${activeGeo.lat}, ${activeGeo.lng}). <a href="${escapeHtml(activeGeo.directionsUrl)}" target="_blank" rel="noopener">Open Maps Directions</a>`;
    }

    takeawayForm.addEventListener('input', () => {
      writeDraft({
        name: nameInput?.value || '',
        phone: phoneInput?.value || '',
        slot: slotInput?.value || 'ASAP (15–20 mins)',
        notes: notesInput?.value || ''
      });
    });

    // Accessible segmented tabs (Counter Takeaway | Reserve Family Table)
    const tabBtns = document.querySelectorAll('[data-order-tab]');
    const tabPanels = document.querySelectorAll('[data-order-panel]');
    function switchOrderTab(targetKey) {
      tabBtns.forEach((b) => {
        const active = b.dataset.orderTab === targetKey;
        b.classList.toggle('active', active);
        b.setAttribute('aria-selected', active ? 'true' : 'false');
      });
      tabPanels.forEach((p) => {
        p.hidden = p.dataset.orderPanel !== targetKey;
      });
      writeDraft({ activeTab: targetKey });
    }
    const urlTab = new URLSearchParams(window.location.search).get('tab');
    const initialTab = urlTab === 'reserve' || draft.activeTab === 'reserve' ? 'reserve' : 'takeaway';
    if (tabBtns.length) switchOrderTab(initialTab);
    tabBtns.forEach((btn) => btn.addEventListener('click', () => switchOrderTab(btn.dataset.orderTab)));

    const errBox = takeawayForm.querySelector('.js-form-error');
    takeawayForm.addEventListener('submit', (e) => {
      e.preventDefault();
      if (errBox) { errBox.hidden = true; errBox.textContent = ''; }
      if (cart.length === 0) return;

      const name = nameInput?.value.trim() || '';
      const rawPhone = phoneInput?.value.trim() || '';
      const validPhone = validateIndianPhone(rawPhone);
      const notes = notesInput?.value.trim() || '';
      const slot = slotInput?.value || 'ASAP (15–20 mins)';

      if (name.length < 2) {
        if (errBox) { errBox.hidden = false; errBox.textContent = 'Please enter your name.'; }
        nameInput?.focus();
        return;
      }
      if (!validPhone) {
        if (errBox) { errBox.hidden = false; errBox.textContent = 'Enter a valid 10-digit Indian mobile number (starting 6–9).'; }
        phoneInput?.focus();
        return;
      }

      const { subtotal } = getCartTotals();
      const ticketId = `SF-${Math.floor(1000 + Math.random() * 9000)}`;
      const modeLine = `Counter Takeaway Pickup (${slot})`;
      const extraLines = activeGeo ? `Guest Distance: ${activeGeo.distanceKm.toFixed(1)} km away\n` : '';
      const itemLines = cart.map((c) => `• ${c.qty}x ${c.name} — ₹${c.price * c.qty}`).join('\n');

      const waMessage =
        `*COUNTER TAKEAWAY ORDER — ${VENUE_NAME}*\n` +
        `Ticket: ${ticketId}\n` +
        `Service: ${modeLine}\n` +
        `Guest: ${name} (+91 ${validPhone})\n` +
        extraLines +
        `----------------------------\n` +
        `${itemLines}\n` +
        `----------------------------\n` +
        `Order Total: ₹${subtotal}` +
        (notes ? `\nKitchen Notes: ${notes}` : '');

      const waUrl = `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(waMessage)}`;
      openWhatsAppAndRenderTicket({
        targetEl: document.getElementById('order-ticket-output'),
        waUrl,
        badgeText: `WhatsApp Ticket ${ticketId}`,
        titleText: modeLine,
        metaHtml: `Counter total: <strong class="tabular">₹${subtotal}</strong> · Pay via UPI or Cash at counter pickup.`
      });
    });

    const resForm = document.getElementById('reservation-form');
    const resDateInput = document.getElementById('res-date');
    if (resDateInput) {
      const now = new Date();
      const todayIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
      resDateInput.min = todayIso;
      if (!resDateInput.value) resDateInput.value = todayIso;
    }
    if (resForm) {
      const resErr = document.getElementById('res-form-error');
      resForm.addEventListener('submit', (e) => {
        e.preventDefault();
        if (resErr) { resErr.hidden = true; resErr.textContent = ''; }

        const name = document.getElementById('res-name')?.value.trim() || '';
        const phone = validateIndianPhone(document.getElementById('res-phone')?.value.trim() || '');
        const guests = document.getElementById('res-guests')?.value || '';
        const date = document.getElementById('res-date')?.value || '';
        const time = document.getElementById('res-time')?.value || '';

        if (name.length < 2) {
          if (resErr) { resErr.hidden = false; resErr.textContent = 'Please enter the booking guest name.'; }
          return;
        }
        if (!phone) {
          if (resErr) { resErr.hidden = false; resErr.textContent = 'Enter a valid 10-digit Indian mobile number.'; }
          return;
        }
        if (!date || (resDateInput?.min && date < resDateInput.min)) {
          if (resErr) { resErr.hidden = false; resErr.textContent = 'Choose today or an upcoming date.'; }
          return;
        }
        if (!time || time < '11:00' || time > '22:00') {
          if (resErr) { resErr.hidden = false; resErr.textContent = 'Table bookings are open between 11:00 AM and 10:00 PM.'; }
          return;
        }

        const msg =
          `*TABLE RESERVATION — ${VENUE_NAME}*\n` +
          `Guest: ${name} (+91 ${phone})\nParty Size: ${guests}\nDate: ${date}\nTime: ${time}\nLocation: Shop 13 & 14, U-Con Plaza, Park Rd, Kurnool`;
        const waUrl = `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(msg)}`;
        openWhatsAppAndRenderTicket({
          targetEl: document.getElementById('res-ticket-output'),
          waUrl,
          badgeText: 'Table Request Prepared',
          titleText: `${guests} on ${date} at ${time}`,
          metaHtml: `Confirmed via WhatsApp counter desk (+91 97008 80266).`
        });
      });
    }
  }

  // Undisclosed Signed Table QR Ordering Page (table.html?table=N&sig=XXX)
  async function initTableQrPage() {
    const blockedView = document.getElementById('table-blocked-view');
    const activeView = document.getElementById('table-active-view');
    if (!blockedView || !activeView || !window.SnowFieldQR) return;

    const params = new URLSearchParams(window.location.search);
    const tableParam = params.get('table');
    const sigParam = params.get('sig');
    const tableNum = Number(tableParam);

    const verification = await window.SnowFieldQR.verifyTableSignature(tableParam, sigParam);
    if (!verification.valid) {
      blockedView.hidden = false;
      activeView.hidden = true;
      const reasonEl = document.getElementById('table-blocked-reason');
      if (reasonEl) {
        reasonEl.textContent =
          verification.reason === 'missing'
            ? 'This page requires a signed QR code from a physical dining table at Snow Field Pizza Point.'
            : verification.reason === 'invalid-table'
            ? 'The table number in this QR link is invalid.'
            : 'This Table QR signature failed cryptographic verification (tampered or expired link).';
      }
      return;
    }

    // Verified Signed Table! Lock session strictly to tableNum
    blockedView.hidden = true;
    activeView.hidden = false;

    const badge = document.getElementById('table-verified-badge');
    const title = document.getElementById('table-verified-title');
    const sigText = document.getElementById('table-verified-sig');
    if (badge) badge.textContent = `Verified Signed Table #${tableNum}`;
    if (title) title.textContent = `Table #${tableNum} — Dine-In Menu & WhatsApp Order`;
    if (sigText) sigText.textContent = `Official U-Con Plaza table plaque verified`;

    bindLocationButtons();

    const browser = createMenuBrowser({
      menuGrid: document.getElementById('table-menu-grid'),
      searchInput: document.getElementById('table-menu-search'),
      catChipsEl: document.getElementById('table-cat-chips'),
      dietBtns: document.querySelectorAll('#table-active-view [data-diet-filter]'),
      countLabel: document.getElementById('table-result-count'),
      initialCat: 'all',
    });

    async function loadTableMenu(isLive = false) {
      try {
        const data = await window.SnowFieldStore.loadMergedMenu();
        allMenuItems = data.items || [];
        menuCategories = data.categories || [];
        reconcileCartWithMenu();
        browser.refresh();
        syncAllCartUI();
        if (isLive) showLiveToast(`Table #${tableNum} menu updated live`);
      } catch (err) {
        console.error(err);
      }
    }

    await loadTableMenu(false);
    window.SnowFieldStore.subscribeMenuUpdates(() => loadTableMenu(true));

    const tableForm = document.getElementById('form-table-qr-order');
    tableForm?.addEventListener('submit', (e) => {
      e.preventDefault();
      if (cart.length === 0) return;

      const name = document.getElementById('table-guest-name')?.value.trim() || 'Table Guest';
      const rawPhone = document.getElementById('table-guest-phone')?.value.trim() || '';
      const notes = document.getElementById('table-guest-notes')?.value.trim() || '';
      const errBox = document.getElementById('table-form-error');
      if (errBox) { errBox.hidden = true; errBox.textContent = ''; }

      if (rawPhone && !validateIndianPhone(rawPhone)) {
        if (errBox) { errBox.hidden = false; errBox.textContent = 'If provided, enter a valid 10-digit Indian mobile number.'; }
        return;
      }

      const { subtotal } = getCartTotals();
      const ticketId = `SF-T${tableNum}-${Math.floor(100 + Math.random() * 900)}`;
      const itemLines = cart.map((c) => `• ${c.qty}x ${c.name} — ₹${c.price * c.qty}`).join('\n');
      const geoLine = activeGeo
        ? `Table Proximity: ${activeGeo.distanceKm.toFixed(2)} km from U-Con Plaza (${activeGeo.pinUrl})\n`
        : '';

      const waMessage =
        `*SIGNED TABLE QR ORDER — ${VENUE_NAME}*\n` +
        `Ticket: ${ticketId}\n` +
        `Table: #${tableNum} (Verified SIG:${verification.expected})\n` +
        `Guest: ${name}${rawPhone ? ` (+91 ${validateIndianPhone(rawPhone)})` : ''}\n` +
        geoLine +
        `----------------------------\n` +
        `${itemLines}\n` +
        `----------------------------\n` +
        `Order Total: ₹${subtotal}` +
        (notes ? `\nKitchen Notes: ${notes}` : '');

      const waUrl = `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(waMessage)}`;
      openWhatsAppAndRenderTicket({
        targetEl: document.getElementById('table-ticket-output'),
        waUrl,
        badgeText: `Table #${tableNum} Ticket ${ticketId}`,
        titleText: `Table #${tableNum} Dine-In Order`,
        metaHtml: `Order total: <strong class="tabular">₹${subtotal}</strong> · Pay at counter or request UPI scanner.`
      });
    });
  }

  // Undisclosed Admin Portal Engine (admin.html)
  async function initAdminPage() {
    const loginView = document.getElementById('admin-login-view');
    const dashView = document.getElementById('admin-dashboard-view');
    if (!loginView || !dashView || !window.SnowFieldStore) return;

    const { AdminAuth, loadMergedMenu, upsertItemEdit, addCustomItem, deleteOrHideItem, compressImageFile, resetOverrides } = window.SnowFieldStore;

    const loginForm = document.getElementById('admin-login-form');
    const loginErr = document.getElementById('admin-login-error');
    const logoutBtn = document.getElementById('admin-logout-btn');

    let adminData = null;
    let activeAdminTab = 'items';
    let adminSearch = '';
    let adminCat = 'all';
    let adminShowAll = false;
    let editingItemId = null;
    let confirmResetArmed = false;

    const passInput = document.getElementById('admin-passcode');
    const togglePassBtn = document.getElementById('toggle-admin-pass');
    togglePassBtn?.addEventListener('click', () => {
      if (!passInput) return;
      const isHidden = passInput.type === 'password';
      passInput.type = isHidden ? 'text' : 'password';
      togglePassBtn.textContent = isHidden ? 'Hide' : 'Show';
      togglePassBtn.setAttribute('aria-pressed', isHidden ? 'true' : 'false');
    });

    function setInlineError(id, msg) {
      const el = document.getElementById(id);
      if (!el) return;
      if (!msg) {
        el.hidden = true;
        el.textContent = '';
      } else {
        el.hidden = false;
        el.textContent = msg;
      }
    }

    async function renderDashboard() {
      loginView.hidden = true;
      dashView.hidden = false;
      adminData = await loadMergedMenu({ includeUnavailable: true });

      const countStat = document.getElementById('admin-total-count');
      const customStat = document.getElementById('admin-custom-count');
      if (countStat) countStat.textContent = String(adminData.items.length);
      if (customStat) customStat.textContent = String((adminData.overrides?.added || []).length);

      const catSelect = document.getElementById('new-item-category');
      const filterSelect = document.getElementById('admin-cat-filter');
      if (catSelect && !catSelect.dataset.ready) {
        catSelect.innerHTML = adminData.categories.map((c) =>
          `<option value="${escapeHtml(c.slug)}" data-cat-name="${escapeHtml(c.category)}">${escapeHtml(c.category)}</option>`
        ).join('');
        catSelect.dataset.ready = '1';
      }
      if (filterSelect) {
        const prev = filterSelect.value || 'all';
        filterSelect.innerHTML = `<option value="all">All Categories (${adminData.items.length})</option>` +
          adminData.categories.map((c) => `<option value="${escapeHtml(c.slug)}">${escapeHtml(c.category)} (${c.item_count})</option>`).join('');
        filterSelect.value = prev;
      }

      renderAdminItemsList();
      await renderQrStudio();
    }

    function renderAdminItemsList() {
      const listEl = document.getElementById('admin-items-list');
      if (!listEl || !adminData) return;

      const filtered = adminData.items.filter((item) => {
        if (adminCat !== 'all' && item.category_slug !== adminCat) return false;
        if (adminSearch) {
          const hay = `${item.name} ${item.category} ${item.subcategory}`.toLowerCase();
          if (!hay.includes(adminSearch)) return false;
        }
        return true;
      });

      const limit = adminShowAll ? filtered.length : 40;
      const visible = filtered.slice(0, limit);

      listEl.innerHTML = visible.map((item) => {
        const isEditing = editingItemId === item.id;
        return `
          <div class="admin-item-row" data-admin-id="${escapeHtml(item.id)}">
            <img class="admin-thumb" src="${escapeHtml(item.image)}" alt="${escapeHtml(item.name)}">
            <div class="admin-item-meta">
              <strong>${escapeHtml(item.name)} ${item.isCustom ? '<span class="dish-badge">Custom</span>' : ''} ${!item.available ? '<span class="dish-badge bestseller">Hidden</span>' : ''}</strong>
              <span class="tabular">₹${item.price} · ${escapeHtml(item.category)} · ${escapeHtml(item.dietary)}${item.bestseller ? ' · Bestseller' : ''}</span>
            </div>
            <div class="admin-row-actions">
              <label class="btn btn-outline btn-sm" style="cursor:pointer;">
                Change Photo
                <input type="file" accept="image/*" class="js-admin-photo-input" data-id="${escapeHtml(item.id)}" hidden>
              </label>
              <button type="button" class="btn btn-outline btn-sm js-admin-edit-row" data-id="${escapeHtml(item.id)}">${isEditing ? 'Close' : 'Edit'}</button>
              <button type="button" class="btn btn-outline btn-sm js-admin-toggle-avail" data-id="${escapeHtml(item.id)}">${item.available ? 'Hide' : 'Show'}</button>
              ${item.isCustom ? `<button type="button" class="btn btn-outline btn-sm js-admin-delete" data-id="${escapeHtml(item.id)}">Delete</button>` : ''}
            </div>
            ${isEditing ? `
              <form class="js-admin-inline-form" data-id="${escapeHtml(item.id)}" style="grid-column: 1 / -1; padding-top: 10px; border-top: 1px solid var(--border); display: flex; flex-direction: column; gap: 10px;">
                <div class="form-grid">
                  <div class="form-group" style="margin-bottom:0;">
                    <label>Dish Name</label>
                    <input type="text" class="form-control js-edit-name" value="${escapeHtml(item.name)}" required>
                  </div>
                  <div class="form-group" style="margin-bottom:0;">
                    <label>Price (₹)</label>
                    <input type="number" class="form-control js-edit-price" value="${item.price}" min="10" required>
                  </div>
                </div>
                <div class="form-grid">
                  <div class="form-group" style="margin-bottom:0;">
                    <label>Dietary Classification</label>
                    <select class="form-control js-edit-dietary">
                      <option value="veg" ${item.dietary === 'veg' ? 'selected' : ''}>Pure Veg</option>
                      <option value="non-veg" ${item.dietary === 'non-veg' ? 'selected' : ''}>Non-Veg</option>
                      <option value="egg" ${item.dietary === 'egg' ? 'selected' : ''}>Contains Egg</option>
                    </select>
                  </div>
                  <div class="form-group" style="margin-bottom:0; justify-content: flex-end;">
                    <label style="display:inline-flex; align-items:center; gap:8px; cursor:pointer; min-height:42px;">
                      <input type="checkbox" class="js-edit-bestseller" ${item.bestseller ? 'checked' : ''}> Popular Bestseller
                    </label>
                  </div>
                </div>
                <div style="display:flex; gap:8px; flex-wrap:wrap;">
                  <button type="submit" class="btn btn-primary btn-sm">Save Changes</button>
                  <button type="button" class="btn btn-outline btn-sm js-admin-edit-cancel">Cancel</button>
                </div>
              </form>
            ` : ''}
          </div>
        `;
      }).join('') + (filtered.length > limit ? `
        <div style="display:flex; align-items:center; justify-content:space-between; gap:10px; flex-wrap:wrap; margin-top:8px;">
          <span class="lead">Showing ${visible.length} of ${filtered.length} dishes</span>
          <button type="button" class="btn btn-outline btn-sm" id="admin-show-all-btn">Show All ${filtered.length} Dishes</button>
        </div>
      ` : '');
    }

    async function buildQrCardHtml(t) {
      const built = await window.SnowFieldQR.buildSignedTableUrl(t);
      const svg = window.SnowFieldQR.renderQrSvg(built.url, { label: `Table ${t} Signed QR`, margin: 2 });
      return `
        <div class="qr-studio-card">
          <strong style="font-size: 0.95rem;">Table #${t}</strong>
          <div class="qr-svg-frame">${svg}</div>
          <span class="qr-sig-code">SIG: ${built.sig}</span>
          <div style="display: flex; gap: 6px; flex-wrap: wrap; justify-content: center;">
            <a href="table.html?table=${t}&sig=${built.sig}" target="_blank" rel="noopener" class="btn btn-primary btn-sm">Open Table</a>
            <button type="button" class="btn btn-outline btn-sm js-download-table-qr" data-table="${t}">SVG</button>
          </div>
        </div>
      `;
    }

    async function renderQrStudio() {
      const studioGrid = document.getElementById('admin-qr-studio-grid');
      if (!studioGrid || !window.SnowFieldQR) return;
      const cards = [];
      for (let t = 1; t <= 12; t++) {
        cards.push(await buildQrCardHtml(t));
      }
      studioGrid.innerHTML = cards.join('');
    }

    // Custom Table QR generator (Tables 1..50 with inline error check)
    document.getElementById('admin-custom-qr-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const input = document.getElementById('admin-custom-table-num');
      const slot = document.getElementById('admin-custom-qr-result');
      const num = Number(input?.value);
      setInlineError('admin-custom-qr-error', '');
      if (!Number.isInteger(num) || num < 1 || num > 50 || !slot) {
        setInlineError('admin-custom-qr-error', 'Enter a whole table number from 1 to 50.');
        return;
      }
      slot.hidden = false;
      slot.innerHTML = await buildQrCardHtml(num);
    });

    document.querySelectorAll('[data-admin-tab]').forEach((tabBtn) => {
      tabBtn.addEventListener('click', () => {
        activeAdminTab = tabBtn.dataset.adminTab;
        document.querySelectorAll('[data-admin-tab]').forEach((b) => {
          const active = b === tabBtn;
          b.classList.toggle('active', active);
          b.setAttribute('aria-selected', active ? 'true' : 'false');
        });
        document.querySelectorAll('[data-admin-panel]').forEach((p) => {
          p.hidden = p.dataset.adminPanel !== activeAdminTab;
        });
      });
    });

    document.getElementById('admin-search')?.addEventListener('input', (e) => {
      adminSearch = e.target.value.trim().toLowerCase();
      adminShowAll = false;
      renderAdminItemsList();
    });

    document.getElementById('admin-cat-filter')?.addEventListener('change', (e) => {
      adminCat = e.target.value;
      adminShowAll = false;
      renderAdminItemsList();
    });

    document.getElementById('admin-items-list')?.addEventListener('change', async (e) => {
      const fileInput = e.target.closest('.js-admin-photo-input');
      if (!fileInput || !fileInput.files?.[0]) return;
      const id = fileInput.dataset.id;
      setInlineError('admin-items-error', '');
      try {
        const dataUrl = await compressImageFile(fileInput.files[0]);
        upsertItemEdit(id, { image: dataUrl });
        showLiveToast('Photo saved to local browser preview');
        await renderDashboard();
      } catch (err) {
        setInlineError('admin-items-error', err.message);
      }
    });

    document.getElementById('admin-items-list')?.addEventListener('submit', async (e) => {
      const form = e.target.closest('.js-admin-inline-form');
      if (!form) return;
      e.preventDefault();
      setInlineError('admin-items-error', '');
      const id = form.dataset.id;
      const nextName = form.querySelector('.js-edit-name')?.value.trim() || '';
      const nextPrice = Number(form.querySelector('.js-edit-price')?.value);
      const nextDiet = form.querySelector('.js-edit-dietary')?.value || 'veg';
      const nextBestseller = Boolean(form.querySelector('.js-edit-bestseller')?.checked);

      if (nextName.length < 2 || !Number.isFinite(nextPrice) || nextPrice < 10) {
        setInlineError('admin-items-error', 'Enter a valid dish name and price (>= ₹10).');
        return;
      }
      try {
        upsertItemEdit(id, { name: nextName, price: nextPrice, dietary: nextDiet, bestseller: nextBestseller });
        editingItemId = null;
        showLiveToast('Dish updated in browser preview');
        await renderDashboard();
      } catch (err) {
        setInlineError('admin-items-error', err.message);
      }
    });

    document.getElementById('admin-items-list')?.addEventListener('click', async (e) => {
      if (e.target.closest('#admin-show-all-btn')) {
        adminShowAll = true;
        renderAdminItemsList();
        return;
      }
      if (e.target.closest('.js-admin-edit-cancel')) {
        editingItemId = null;
        renderAdminItemsList();
        return;
      }
      const editBtn = e.target.closest('.js-admin-edit-row');
      if (editBtn) {
        const id = editBtn.dataset.id;
        editingItemId = editingItemId === id ? null : id;
        renderAdminItemsList();
        return;
      }
      const toggleBtn = e.target.closest('.js-admin-toggle-avail');
      if (toggleBtn) {
        const id = toggleBtn.dataset.id;
        const item = adminData.items.find((i) => i.id === id);
        if (!item) return;
        try {
          upsertItemEdit(id, { available: !item.available });
          showLiveToast('Visibility updated in browser preview');
          await renderDashboard();
        } catch (err) {
          setInlineError('admin-items-error', err.message);
        }
        return;
      }
      const delBtn = e.target.closest('.js-admin-delete');
      if (delBtn) {
        const id = delBtn.dataset.id;
        deleteOrHideItem(id, true);
        if (editingItemId === id) editingItemId = null;
        showLiveToast('Custom item removed');
        await renderDashboard();
      }
    });

    document.getElementById('admin-qr-studio-grid')?.addEventListener('click', downloadQrClick);
    document.getElementById('admin-custom-qr-result')?.addEventListener('click', downloadQrClick);

    function downloadQrClick(e) {
      const btn = e.target.closest('.js-download-table-qr');
      if (!btn) return;
      const card = btn.closest('.qr-studio-card');
      const svgEl = card?.querySelector('svg');
      if (!svgEl) return;
      const blob = new Blob([svgEl.outerHTML], { type: 'image/svg+xml' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `snowfield-table-${btn.dataset.table}-signed-qr.svg`;
      a.click();
      URL.revokeObjectURL(a.href);
    }

    let pendingUploadImage = '';
    const newPhotoInput = document.getElementById('new-item-photo');
    const newPhotoPreview = document.getElementById('new-item-preview');
    newPhotoInput?.addEventListener('change', async () => {
      if (!newPhotoInput.files?.[0]) return;
      setInlineError('admin-upload-error', '');
      try {
        pendingUploadImage = await compressImageFile(newPhotoInput.files[0]);
        if (newPhotoPreview) {
          newPhotoPreview.src = pendingUploadImage;
          newPhotoPreview.hidden = false;
        }
      } catch (err) {
        setInlineError('admin-upload-error', err.message);
      }
    });

    document.getElementById('admin-new-item-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      setInlineError('admin-upload-error', '');
      const name = document.getElementById('new-item-name').value.trim();
      const catSelect = document.getElementById('new-item-category');
      const slug = catSelect.value;
      const catName = catSelect.options[catSelect.selectedIndex]?.dataset.catName || 'Special Pizzas';
      const price = Number(document.getElementById('new-item-price').value);
      const dietary = document.getElementById('new-item-dietary').value;
      const bestseller = document.getElementById('new-item-bestseller').checked;
      const urlImage = document.getElementById('new-item-image-url')?.value.trim();

      const catObj = adminData?.categories?.find((c) => c.slug === slug);
      const fallbackImg = catObj?.cover_image || 'assets/images/dishes/sf-006.jpg';
      try {
        addCustomItem({
          name,
          category: catName,
          category_slug: slug,
          subcategory: catName,
          price,
          swiggy_price: null,
          dietary,
          bestseller,
          bestseller_note: bestseller ? 'Chef New Special' : null,
          image: pendingUploadImage || urlImage || fallbackImg
        });
      } catch (err) {
        setInlineError('admin-upload-error', err.message);
        return;
      }

      pendingUploadImage = '';
      e.target.reset();
      if (newPhotoPreview) newPhotoPreview.hidden = true;
      const statusBox = document.getElementById('admin-upload-status');
      if (statusBox) {
        statusBox.hidden = false;
        statusBox.textContent = `Saved "${name}" in browser preview (open tabs synced; export JSON to deploy).`;
      }
      showLiveToast(`Saved "${name}"`);
      await renderDashboard();
    });

    document.getElementById('admin-export-json')?.addEventListener('click', async () => {
      const merged = await loadMergedMenu({ includeUnavailable: true });
      const blob = new Blob([JSON.stringify({ ...merged, overrides: undefined, items: undefined }, null, 2)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'menu.updated.json';
      a.click();
      URL.revokeObjectURL(a.href);
      showLiveToast('Exported complete menu.updated.json');
    });

    const resetBtn = document.getElementById('admin-reset-overrides');
    resetBtn?.addEventListener('click', async () => {
      if (!confirmResetArmed) {
        confirmResetArmed = true;
        resetBtn.textContent = 'Click again to confirm reset';
        setTimeout(() => {
          confirmResetArmed = false;
          if (resetBtn) resetBtn.textContent = 'Reset Local Changes';
        }, 4000);
        return;
      }
      confirmResetArmed = false;
      resetBtn.textContent = 'Reset Local Changes';
      resetOverrides();
      showLiveToast('Local browser edits cleared');
      await renderDashboard();
    });

    document.getElementById('admin-pass-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      setInlineError('admin-pass-error', '');
      const nextPass = document.getElementById('admin-new-pass').value;
      try {
        await AdminAuth.changePasscode(nextPass);
        e.target.reset();
        const msg = document.getElementById('admin-pass-status');
        if (msg) {
          msg.hidden = false;
          msg.textContent = 'Admin passcode updated for this browser.';
        }
      } catch (err) {
        setInlineError('admin-pass-error', err.message);
      }
    });

    loginForm?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const user = document.getElementById('admin-username').value;
      const pass = document.getElementById('admin-passcode').value;
      const ok = await AdminAuth.login(user, pass);
      if (!ok) {
        if (loginErr) {
          loginErr.hidden = false;
          loginErr.textContent = 'Invalid username or passcode. Please try again.';
        }
        return;
      }
      if (loginErr) loginErr.hidden = true;
      await renderDashboard();
    });

    logoutBtn?.addEventListener('click', () => {
      AdminAuth.logout();
      dashView.hidden = true;
      loginView.hidden = false;
      loginForm?.reset();
    });

    if (AdminAuth.isAuthenticated()) {
      await renderDashboard();
    } else {
      loginView.hidden = false;
      dashView.hidden = true;
    }
  }

  function initReveals() {
    const els = document.querySelectorAll('[data-reveal]');
    if (!els.length) return;
    if (!('IntersectionObserver' in window)) {
      els.forEach((el) => el.classList.add('is-revealed'));
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-revealed');
            io.unobserve(entry.target);
          }
        }
      },
      { threshold: 0.01, rootMargin: '0px 0px 100px 0px' }
    );
    els.forEach((el) => io.observe(el));
  }

  function initIntroVideo() {
    const overlay = document.getElementById('sf-intro-video-overlay');
    const video = document.getElementById('sf-intro-video');
    if (!overlay || !video) return;

    const closeIntro = (animateLogo = true) => {
      if (overlay.hidden || overlay.classList.contains('is-exiting')) return;
      video.pause();

      const finish = () => {
        overlay.hidden = true;
        document.body.classList.remove('has-intro-video');
      };

      if (!animateLogo) {
        finish();
        return;
      }

      const headerLogo = [...document.querySelectorAll('.brand-logo img')]
        .find((image) => getComputedStyle(image).display !== 'none');
      const flightLogo = document.createElement('img');
      flightLogo.className = 'intro-logo-flight';
      flightLogo.src = headerLogo?.src || 'assets/images/brand/logo.png';
      flightLogo.alt = '';
      document.body.appendChild(flightLogo);
      overlay.classList.add('is-exiting');

      if (headerLogo) {
        const target = headerLogo.getBoundingClientRect();
        const dx = target.left + target.width / 2 - window.innerWidth / 2;
        const dy = target.top + target.height / 2 - window.innerHeight / 2;
        const scale = target.width / 140;
        flightLogo.animate([
          { transform: 'translate(-50%, -50%) scale(1)', opacity: 1 },
          { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) scale(${scale})`, opacity: 1 }
        ], { duration: 760, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'forwards' });
      }

      window.setTimeout(() => {
        finish();
        flightLogo.remove();
      }, 780);
    };

    document.body.classList.add('has-intro-video');
    video.addEventListener('ended', closeIntro, { once: true });
    video.addEventListener('error', closeIntro, { once: true });
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && !overlay.hidden) closeIntro();
    });

    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      closeIntro(false);
      return;
    }

    video.play().catch(() => {
      video.controls = true;
    });
  }

  document.addEventListener('DOMContentLoaded', () => {
    initIntroVideo();
    initThemeToggle();
    initDrawers();
    initReveals();
    initHomeOverrides();
    initMenuPage();
    initOrderPage();
    initTableQrPage();
    initAdminPage();
    syncAllCartUI();
  });
})();
