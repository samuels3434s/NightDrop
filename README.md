# NightDrop — Campus Late-Night Ordering System

A responsive web ordering system built for college late-night deliveries (**after 8:30 PM**) serving **Gokalpur to Mastana Chowk**. Powered by **React**, **Tailwind CSS**, **Firebase Firestore** (real-time shops, menus, and delivery controls), and **`localStorage`** (customer cart, saved delivery details, and order history), with **WhatsApp** checkout for order confirmation, rejection, and prepaid UPI payments.

---

## Features

### Customer Storefront (`index.html`)
- **Live Shop & Menu Browser**: Real-time sync with Firestore (`onSnapshot`) — shows which shops are open or paused instantly.
- **Multi-Shop Cart**: Add items from multiple shops across Gokalpur to Mastana Chowk in one order.
- **Dietary Filters & Search**: Search shops/items and filter by **Veg**, **Egg**, and **Non-Veg**.
- **Saved Details & Order History (`localStorage`)**: Remembers customer name, contact number, location, address, and recent orders locally.
- **WhatsApp Checkout**: Displays items subtotal + per-order delivery fee note (`As low as ₹20`) and redirects to WhatsApp with a formatted order summary for confirmation & payment.
- **Zero Admin Links**: Completely isolated from the admin interface when deployed separately.

### Private Admin Panel (`admin.html`)
- **Separate Web App / Host**: Deployable to its own private URL at `/`.
- **Password Protected**: Locked behind an admin password (configurable in Settings or via `VITE_ADMIN_DEFAULT_PASSWORD`).
- **Global Delivery Switch**:
  - **Always ON**
  - **Auto 8:30 PM IST** (automatically opens/closes between configurable IST hours, e.g. `20:30` – `02:00`)
  - **Turn OFF** (with customizable paused message)
- **Per-Shop & Per-Item Controls**: Add, edit, delete shops and menu items, toggle deliveries ON/OFF per shop, and toggle item stock.
- **Live Settings**: Edit receiver WhatsApp number, brand name, delivery fee display text, operating hours, and admin password.

---

## Tech Stack

- **Frontend**: React 19, Vite 6, Tailwind CSS v4, Lucide Icons
- **Real-time Store**: Firebase Firestore (`firebase`)
- **Client Persistence**: Browser `localStorage`
- **Hosting**: Two separate Netlify sites built from one repository (`BUILD_TARGET=storefront` and `BUILD_TARGET=admin`)

---

## Local Development

1. **Install dependencies**
   ```bash
   npm install
   ```

2. **Configure environment variables**
   Copy `.env.example` to `.env` and fill in your Firebase web app config:
   ```bash
   cp .env.example .env
   ```
   *(Without `.env`, the app automatically runs in Local Preview Mode using `localStorage` + `BroadcastChannel`.)*

3. **Start dev server**
   ```bash
   npm run dev
   ```
   - Customer Storefront: `http://localhost:5173/`
   - Admin Panel: `http://localhost:5173/admin.html`

4. **Run tests**
   ```bash
   npm test
   ```

---

## Deploying to Two Separate Netlify Sites

This repository uses [netlify.toml](netlify.toml) and [scripts/build-netlify.mjs](scripts/build-netlify.mjs) so both sites deploy cleanly from the same GitHub repo:

| Site | `BUILD_TARGET` env var | Purpose |
| :--- | :--- | :--- |
| Customer Storefront | `storefront` | Serves only `index.html` (no admin code bundled) |
| Private Admin Panel | `admin` | Serves `admin.html` renamed to `index.html` at `/` |

Required environment variables on **both** Netlify sites:
- `VITE_FIREBASE_API_KEY`
- `VITE_FIREBASE_AUTH_DOMAIN`
- `VITE_FIREBASE_PROJECT_ID`
- `VITE_FIREBASE_STORAGE_BUCKET`
- `VITE_FIREBASE_MESSAGING_SENDER_ID`
- `VITE_FIREBASE_APP_ID`
- `BUILD_TARGET` (`storefront` on customer site, `admin` on admin site)
- `VITE_STOREFRONT_URL` *(optional, on admin site — points the "View Storefront" button to your live customer URL)*

You can also generate both folders locally at once:
```bash
npm run build:split
# Outputs dist-storefront/ and dist-admin/
```
