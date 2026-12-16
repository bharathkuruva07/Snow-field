# Snow Field Pizza Point — Product Architecture (Strict 3-Surface Model)

## 1. Surface Separation & Visibility Boundaries

The application enforces strict isolation between three distinct operational surfaces on the same static origin:

| Surface | Route(s) | Discoverability | Purpose |
|---|---|---|---|
| **1. Public Web Storefront** | `index.html`, `menu.html`, `our-story.html`, `order.html` | Public navigation & search engines | Browse 139+ dishes with real kitchen photography, switch Light/Dark themes, place **Counter Takeaway** or **Family Table Reservations** via WhatsApp, or redirect to official delivery partners (**Swiggy** & **Zomato**). **Zero** references or links to Table QR ordering or the Admin Portal, and **zero** self-delivery or price-comparison claims. |
| **2. Physical Table QR Surface** | `table.html?table=<N>&sig=<HMAC>` | **Undisclosed** on web; accessed solely by scanning physical signed QR plaques on tables | Locked to the specific table number encoded in the signed URL. Guests see the live menu and send **Table Dine-In** orders straight to Kitchen WhatsApp. Fails closed if signature is missing or tampered. |
| **3. Owner Admin Portal** | `admin.html` | **Undisclosed** on public pages; accessed directly by owner + login gate | SHA-256 passcode authentication (`sessionStorage` session). Manage dish photos, prices, availability, upload new dishes, and generate/print/download **Signed Table QR Plaques** (`table.html?table=N&sig=...`). |

---

## 2. Cryptographic Table QR Architecture (`assets/js/qr.js` + `table.html`)

- **Signing Scheme:** Each physical table `N` (`1 <= N <= 50`) is signed deterministically via WebCrypto `SHA-256` over `${QR_SECRET_SALT}:T${N}` producing a 12-hex-character uppercase signature (`sig`).
- **Fail-Closed Verification:** When `table.html` loads:
  1. Validates `table` is an integer in `[1, 50]` and `sig` is present.
  2. Recomputes expected signature and compares strictly.
  3. **If invalid or missing:** Menu and ordering controls remain **hidden/disabled** (`#table-blocked-view` shown) so unauthorized or spoofed URLs cannot inject fake table orders.
  4. **If valid:** Unlocks `#table-active-view` locked strictly to `Table #N` (no table-number switcher exposed to diners).
- **QR Plaque Generation (Admin-Only):** `admin.html` renders spec-compliant Byte-mode ECC-M SVG QR codes for Tables 1–12 (plus any custom table 1–50) with print-ready plaques and SVG download.

---

## 3. Real-Time Menu & Cart Sync Architecture (`assets/js/store.js`)

To guarantee immediate updates across open customer/table sessions without page reloads:

1. **Mutation Source (`admin.html`):** Every item upload, photo replacement (canvas-compressed WebP/JPEG data URL), price edit, or visibility toggle writes to `localStorage` (`sf_kurnool_menu_overrides_v1`) with a monotonic `_updatedAt` timestamp.
2. **Real-Time Broadcast (`BroadcastChannel` + `storage` event):**
   - `SnowFieldStore.publishMenuUpdate()` emits a message on `BroadcastChannel('sf_kurnool_realtime_v1')` and triggers cross-tab `storage` events.
   - Open tabs (`index.html`, `menu.html`, `order.html`, `table.html`) subscribe via `SnowFieldStore.subscribeMenuUpdates()`.
3. **Live Reconciliation:** On receiving an update event, open tabs re-merge `data/menu.json` + overrides, re-render visible dish cards/counts in place, synchronize cart item prices/names (and remove items marked hidden/unavailable), and show a subtle live-sync indicator.

---

## 4. Strict Validation & Location Access

- **Guest Validation (`order.html` & `table.html`):**
  - Counter Takeaway requires a valid 10-digit Indian mobile number (`^[6-9]\d{9}$`) and non-empty guest name; Family Table Reservations additionally validate date, time, and party size.
  - Empty order bags cannot submit (`submit` disabled + guard check).
  - Home delivery is routed directly to official partners **Swiggy** and **Zomato** via verified outbound links (`target="_blank" rel="noopener noreferrer"`).
- **Geolocation (`navigator.geolocation`):**
  - **Takeaway (`order.html`):** Computes Haversine distance to U-Con Plaza, Park Rd, Kurnool (`15.8281, 78.0373`) and provides turn-by-turn Maps directions.
  - **Table QR (`table.html`):** Optional proximity check verifies whether the diner is within `350 m` of U-Con Plaza and attaches proximity status to the kitchen ticket.
- **WhatsApp-Only Dispatch:** Counter Takeaway, Family Table Reservations, and Signed Table QR orders route exclusively to `https://wa.me/919700880266?text=...` with ticket ID (`SF-XXXX`), verified service type, and itemized direct pricing totals.
