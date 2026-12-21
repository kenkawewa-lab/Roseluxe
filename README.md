# Roseluxe Collection

Online store for clothes and shoes.

## What's here

- **Shop**: home page with featured items, Clothes and Shoes categories, filters by type (Dresses, Boots, ...) and price sorting.
- **Product pages** with size picker and quantity.
- **Cart** kept in a cookie (prices always come from the catalog on the server), with delivery chosen at checkout.
- **Delivery options** with their prices are in `data/shipping.json`: free pickup at Business Plaza, 3rd Floor, B301, and delivery zones across Nairobi and Kenya. Edit that file to change a zone or price. The shopper picks one at checkout, and pickup needs no address.
- **Checkout** that saves the order with contact and delivery details. The customer gets an order number (e.g. `RL-1001`) and a private link to check its status. Online payment is not connected yet: the checkout tells customers you will contact them to confirm payment.
- **Admin** at `/admin/orders`: list orders, filter by status, open an order and change its status (New, Paid, Shipped, Delivered, Cancelled).

## Adding products and photos

Products are in `data/products.json`. Each has an `id`, `name`, `category` (`clothes` or `shoes`), `type`, `price`, `sizes`, `description`, `image` (large photo), `thumb` (small photo for the shop grid and cart), `alt` (photo description) and optionally `images` (extra views shown on the product page). Shoe photos are in `public/images/shoes/` (1200px WebP) and `public/images/shoes/thumbs/` (600px JPG). Products without a photo show a "Photo coming soon" placeholder. Set `"featured": true` to show a product on the home page. Restart the server after editing.

## Settings

Environment variables: `ADMIN_PASSWORD` (required for admin), `PORT` (default 3000), `CURRENCY` (default `KES`), `LOCALE` (default `en-KE`), `DATA_DIR` (where orders are saved when not using Vercel Blob, default `storage/`), `BLOB_READ_WRITE_TOKEN` (set automatically on Vercel when a Blob store is connected; orders are then saved there).

## Run it

```bash
npm install
ADMIN_PASSWORD=choose-a-password npm start
```

Open http://localhost:3000. The admin pages ask for a login: any username, and the password from `ADMIN_PASSWORD`.

Locally, orders are saved in `storage/orders.json`.

## Hosting on Vercel

The project is linked to Vercel and deploys on every push. Vercel has no lasting disk, so orders are kept in a private Vercel Blob store connected to the project (file `orders/orders.json`). In the Vercel project settings, set `ADMIN_PASSWORD` under Environment Variables, then redeploy.

On a server with a persistent disk (a VPS, or Render or Railway with a volume), leave `BLOB_READ_WRITE_TOKEN` unset and orders go to `DATA_DIR` as above.

## Tests

```bash
npm test
```
