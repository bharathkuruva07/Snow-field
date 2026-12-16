/* ==========================================================================
   Snow Field Pizza Point — Menu Override Store, Admin Auth & Location Engine
   ========================================================================== */
(function (global) {
  'use strict';

  const OVERRIDES_KEY = 'sf_kurnool_menu_overrides_v1';
  const REALTIME_CHANNEL = 'sf_kurnool_realtime_v1';
  const ADMIN_PASS_KEY = 'sf_admin_pass_hash_v1';
  const ADMIN_SESSION_KEY = 'sf_admin_session_v1';
  const DEFAULT_PASS = 'snowfield2004';
  const PASS_SALT = 'SF-ADMIN-2004-KURNOOL';

  const bc = typeof global.BroadcastChannel === 'function' ? new global.BroadcastChannel(REALTIME_CHANNEL) : null;
  const listeners = new Set();

  function publishMenuUpdate(reason = 'menu-updated') {
    const payload = { type: 'menu-updated', reason, at: Date.now() };
    try {
      bc?.postMessage(payload);
    } catch {
      // ignore broadcast errors
    }
    listeners.forEach((fn) => {
      try { fn(payload); } catch { /* ignore */ }
    });
  }

  function subscribeMenuUpdates(callback) {
    if (typeof callback !== 'function') return () => {};
    listeners.add(callback);
    const onStorage = (e) => {
      if (e.key === OVERRIDES_KEY) callback({ type: 'menu-updated', reason: 'storage', at: Date.now() });
    };
    const onBc = (e) => {
      if (e.data?.type === 'menu-updated') callback(e.data);
    };
    global.addEventListener?.('storage', onStorage);
    bc?.addEventListener('message', onBc);
    return () => {
      listeners.delete(callback);
      global.removeEventListener?.('storage', onStorage);
      bc?.removeEventListener('message', onBc);
    };
  }

  // Snow Field Pizza Point — U-Con Plaza, Park Rd, Kurnool, AP 518001
  const VENUE_COORDS = {
    lat: 15.8281,
    lng: 78.0373,
    label: 'U-Con Plaza, Park Rd, Kurnool',
  };

  async function hashSecret(text) {
    const payload = `${PASS_SALT}:${String(text)}`;
    if (global.crypto?.subtle && global.TextEncoder) {
      const buf = await global.crypto.subtle.digest('SHA-256', new TextEncoder().encode(payload));
      return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
    }
    let h = 2166136261;
    for (let i = 0; i < payload.length; i++) {
      h ^= payload.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return ('00000000' + (h >>> 0).toString(16)).slice(-8);
  }

  function getOverrides() {
    try {
      const raw = localStorage.getItem(OVERRIDES_KEY);
      if (!raw) return { edits: {}, added: [], deleted: [] };
      const parsed = JSON.parse(raw);
      return {
        edits: parsed.edits || {},
        added: Array.isArray(parsed.added) ? parsed.added : [],
        deleted: Array.isArray(parsed.deleted) ? parsed.deleted : [],
      };
    } catch {
      return { edits: {}, added: [], deleted: [] };
    }
  }

  function saveOverrides(ov, reason = 'save') {
    ov.updatedAt = Date.now();
    try {
      localStorage.setItem(OVERRIDES_KEY, JSON.stringify(ov));
    } catch (err) {
      if (err && (err.name === 'QuotaExceededError' || err.code === 22)) {
        throw new Error('Browser storage is full. Use smaller photos or reset unused local edits before saving.');
      }
      throw new Error('Could not save menu changes to browser storage.');
    }
    publishMenuUpdate(reason);
  }

  function resetOverrides() {
    localStorage.removeItem(OVERRIDES_KEY);
    publishMenuUpdate('reset');
  }

  async function loadMergedMenu(opts = {}) {
    const includeUnavailable = Boolean(opts.includeUnavailable);
    const res = await fetch('data/menu.json');
    if (!res.ok) throw new Error('Failed to load menu.json');
    const base = await res.json();
    const ov = getOverrides();
    const deletedSet = new Set(ov.deleted || []);

    const categories = [];
    const items = [];

    for (const cat of base.categories) {
      const mergedCat = {
        ...cat,
        subcategories: [],
        item_count: 0,
      };
      for (const sub of cat.subcategories) {
        const mergedItems = [];
        for (const rawItem of sub.items) {
          if (deletedSet.has(rawItem.id)) continue;
          const edit = ov.edits[rawItem.id] || {};
          const merged = {
            ...rawItem,
            ...edit,
            available: edit.available !== false,
          };
          if (!includeUnavailable && !merged.available) continue;
          mergedItems.push(merged);
          items.push(merged);
        }
        if (mergedItems.length > 0) {
          mergedCat.subcategories.push({ ...sub, items: mergedItems });
          mergedCat.item_count += mergedItems.length;
        }
      }
      if (mergedCat.item_count > 0 || includeUnavailable) {
        categories.push(mergedCat);
      }
    }

    // Append admin-uploaded items into matching or new category
    for (const custom of ov.added || []) {
      if (deletedSet.has(custom.id)) continue;
      const edit = ov.edits[custom.id] || {};
      const item = {
        ...custom,
        ...edit,
        isCustom: true,
        available: edit.available !== false && custom.available !== false,
      };
      if (!includeUnavailable && !item.available) continue;

      items.push(item);
      let catObj = categories.find((c) => c.slug === item.category_slug);
      if (!catObj) {
        catObj = {
          category: item.category || 'Kitchen Specials',
          slug: item.category_slug || 'kitchen-specials',
          cover_image: item.image || 'assets/images/categories/special-pizzas.webp',
          item_count: 0,
          subcategories: [{ subcategory: item.subcategory || 'Chef Specials', items: [] }],
        };
        categories.push(catObj);
      }
      let subObj = catObj.subcategories.find((s) => s.subcategory === item.subcategory);
      if (!subObj) {
        subObj = { subcategory: item.subcategory || item.category, items: [] };
        catObj.subcategories.push(subObj);
      }
      subObj.items.unshift(item);
      catObj.item_count += 1;
    }

    return {
      ...base,
      total_items: items.length,
      categories,
      items,
      overrides: ov,
    };
  }

  function upsertItemEdit(id, patch) {
    const ov = getOverrides();
    const customIdx = ov.added.findIndex((i) => i.id === id);
    if (customIdx !== -1) {
      ov.added[customIdx] = { ...ov.added[customIdx], ...patch };
    } else {
      ov.edits[id] = { ...(ov.edits[id] || {}), ...patch };
    }
    saveOverrides(ov);
    return ov;
  }

  function addCustomItem(newItem) {
    const ov = getOverrides();
    const id = newItem.id || `sf-custom-${Date.now().toString(36)}`;
    const record = {
      id,
      name: String(newItem.name || '').trim(),
      category: newItem.category || 'Special Pizzas',
      category_slug: newItem.category_slug || 'special-pizzas',
      subcategory: newItem.subcategory || newItem.category || 'Chef Specials',
      price: Number(newItem.price) || 0,
      swiggy_price: newItem.swiggy_price ? Number(newItem.swiggy_price) : null,
      dietary: newItem.dietary || 'veg',
      bestseller: Boolean(newItem.bestseller),
      bestseller_note: newItem.bestseller_note || null,
      image: newItem.image || 'assets/images/dishes/sf-006.jpg',
      available: true,
    };
    ov.added.unshift(record);
    saveOverrides(ov);
    return record;
  }

  function deleteOrHideItem(id, isCustom) {
    const ov = getOverrides();
    if (isCustom) {
      ov.added = ov.added.filter((i) => i.id !== id);
      delete ov.edits[id];
    } else {
      if (!ov.deleted.includes(id)) ov.deleted.push(id);
    }
    saveOverrides(ov);
  }

  // Image compression helper for admin uploads (fits cleanly in localStorage)
  function compressImageFile(file, maxDim = 560, quality = 0.82) {
    return new Promise((resolve, reject) => {
      if (!file) return reject(new Error('No file selected'));
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Could not read file'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('Invalid image file'));
        img.onload = () => {
          const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
          const w = Math.max(1, Math.round(img.width * scale));
          const h = Math.max(1, Math.round(img.height * scale));
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, w, h);
          let out = canvas.toDataURL('image/webp', quality);
          if (!out.startsWith('data:image/webp')) {
            out = canvas.toDataURL('image/jpeg', quality);
          }
          resolve(out);
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  // Admin Auth
  const AdminAuth = {
    async verify(username, passcode) {
      const user = String(username || '').trim().toLowerCase();
      if (user !== 'admin') return false;
      const storedHash = localStorage.getItem(ADMIN_PASS_KEY);
      const expectedHash = storedHash || (await hashSecret(DEFAULT_PASS));
      const givenHash = await hashSecret(String(passcode || ''));
      return givenHash === expectedHash;
    },
    async login(username, passcode) {
      const ok = await this.verify(username, passcode);
      if (ok) {
        sessionStorage.setItem(ADMIN_SESSION_KEY, JSON.stringify({ user: 'admin', at: Date.now() }));
      }
      return ok;
    },
    isAuthenticated() {
      try {
        const raw = sessionStorage.getItem(ADMIN_SESSION_KEY);
        if (!raw) return false;
        const parsed = JSON.parse(raw);
        return parsed?.user === 'admin';
      } catch {
        return false;
      }
    },
    logout() {
      sessionStorage.removeItem(ADMIN_SESSION_KEY);
    },
    async changePasscode(newPasscode) {
      const clean = String(newPasscode || '').trim();
      if (clean.length < 6) throw new Error('Passcode must be at least 6 characters.');
      const h = await hashSecret(clean);
      localStorage.setItem(ADMIN_PASS_KEY, h);
    },
  };

  // Location Access Helper
  function haversineKm(lat1, lng1, lat2, lng2) {
    const R = 6371;
    const toRad = (d) => (d * Math.PI) / 180;
    const dLat = toRad(lat2 - lat1);
    const dLng = toRad(lng2 - lng1);
    const a =
      Math.sin(dLat / 2) ** 2 +
      Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
    return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  function requestLocation() {
    return new Promise((resolve, reject) => {
      if (!global.navigator?.geolocation) {
        return reject(new Error('Location services are not supported by this browser.'));
      }
      global.navigator.geolocation.getCurrentPosition(
        (pos) => {
          const lat = Number(pos.coords.latitude.toFixed(6));
          const lng = Number(pos.coords.longitude.toFixed(6));
          const accuracy = Math.round(pos.coords.accuracy || 0);
          const distanceKm = haversineKm(lat, lng, VENUE_COORDS.lat, VENUE_COORDS.lng);
          resolve({
            lat,
            lng,
            accuracy,
            distanceKm,
            atVenue: distanceKm <= 0.35,
            inKurnool: distanceKm <= 12,
            pinUrl: `https://maps.google.com/?q=${lat},${lng}`,
            directionsUrl: `https://www.google.com/maps/dir/?api=1&origin=${lat},${lng}&destination=${VENUE_COORDS.lat},${VENUE_COORDS.lng}`,
          });
        },
        (err) => {
          const msg =
            err.code === 1
              ? 'Location permission denied. Enable location access in your browser to attach a GPS pin.'
              : err.code === 3
              ? 'Location request timed out. Please try again outdoors or enter landmark manually.'
              : 'Could not determine your GPS coordinates right now.';
          reject(new Error(msg));
        },
        { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
      );
    });
  }

  global.SnowFieldStore = {
    VENUE_COORDS,
    getOverrides,
    saveOverrides,
    resetOverrides,
    loadMergedMenu,
    upsertItemEdit,
    addCustomItem,
    deleteOrHideItem,
    compressImageFile,
    subscribeMenuUpdates,
    publishMenuUpdate,
    AdminAuth,
    requestLocation,
    haversineKm,
  };
})(typeof window !== 'undefined' ? window : globalThis);
