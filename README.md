# Roseluxe Collection

Online store for clothes and shoes.

## What's here

- **Shop** (`/`): product grid. Product photos go in `public/images/` and are listed in `data/products.json` (`image` field, e.g. `/images/wrap-dress.jpg`).
- **Customer requests** (`/request`): shoppers send a custom order, size question, availability question, return or other request. They get a reference (e.g. `RQ-0001`) and a private link where they can print their request and see your response.
- **Admin** (`/admin/requests`): list and filter requests by status, open one, **print it** (clean print sheet), and **upload a response**: a message plus an optional file (PDF, image, Word, Excel or text, up to 10 MB). The customer sees the message and can download the file from their link.

## Run it

```bash
npm install
ADMIN_PASSWORD=choose-a-password npm start
```

Open http://localhost:3000. The admin pages ask for a login: any username, and the password from `ADMIN_PASSWORD`.

Requests and uploaded files are saved in `storage/` (or the folder in `DATA_DIR`). Back up that folder. Hosting needs a server with a persistent disk (for example a small VPS, Render or Railway with a volume).

## Tests

```bash
npm test
```
