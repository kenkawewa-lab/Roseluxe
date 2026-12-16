# Roseluxe Collection

Online store for clothes and shoes.

## What's here

- **Shop**: home page with featured items, Clothes and Shoes categories, filters by type (Dresses, Boots, ...) and price sorting.
- **Product pages** with size picker and quantity.
- **Cart** kept in a cookie (prices always come from the catalog on the server), with free shipping over a set amount.
- **Checkout** that saves the order with contact and delivery details. The customer gets an order number (e.g. `RL-1001`) and a private link to check its status. Online payment is not connected yet: the checkout tells customers you will contact them to confirm payment.
- **Admin** at `/admin/orders`: list orders, filter by status, open an order and change its status (New, Paid, Shipped, Delivered, Cancelled).

## Adding products and photos

Products are in `data/products.json`. Each has an `id`, `name`, `category` (`clothes` or `shoes`), `type`, `price`, `sizes`, `description` and `image`. Put photos in `public/images/` and set `image` to e.g. `/images/satin-wrap-dress.jpg`. Products without a photo show a "Photo coming soon" placeholder. Set `"featured": true` to show a product on the home page. Restart the server after editing.

## Settings

Environment variables: `ADMIN_PASSWORD` (required for admin), `PORT` (default 3000), `CURRENCY` (default `USD`), `LOCALE` (default `en-US`), `SHIPPING_FEE` (default 8), `FREE_SHIPPING_OVER` (default 150), `DATA_DIR` (where orders are saved, default `storage/`).

## Run it

```bash
npm install
ADMIN_PASSWORD=choose-a-password npm start
```

Open http://localhost:3000. The admin pages ask for a login: any username, and the password from `ADMIN_PASSWORD`.

Orders are saved in `storage/orders.json`. Back up that folder. Hosting needs a server with a persistent disk (for example a small VPS, or Render or Railway with a volume).

## Tests

```bash
npm test
```
