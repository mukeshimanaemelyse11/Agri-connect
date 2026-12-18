# AgriConnect Rwanda API

Backend-only REST API for connecting agricultural product sellers and buyers. Built with Node.js, Express, and MySQL. The API uses JWT bearer tokens and role-based authorization for `farmer`, `buyer`, and `admin` accounts.

## Requirements

- Node.js 20 or newer
- MySQL 8.0 or newer

## Run locally

1. Create a MySQL database and a dedicated application user. For example:

   ```sql
   CREATE DATABASE agriconnect CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
   CREATE USER 'agriconnect_app'@'localhost' IDENTIFIED BY 'use-a-unique-password';
   GRANT SELECT, INSERT, UPDATE, DELETE, CREATE, ALTER, INDEX, REFERENCES
     ON agriconnect.* TO 'agriconnect_app'@'localhost';
   FLUSH PRIVILEGES;
   ```

2. Copy `.env.example` to `.env`. Set a unique `JWT_SECRET` (at least 32 characters), the MySQL connection values, and a strong `ADMIN_PASSWORD`.
3. Install packages and prepare the database:

   ```sh
   npm install
   npm run db:migrate
   npm run db:seed
   ```

4. Start the API:

   ```sh
   npm run dev
   ```

The API is available at `http://localhost:3000/api/v1`. Interactive Swagger UI is at `http://localhost:3000/api-docs`; the OpenAPI JSON is at `http://localhost:3000/api-docs.json`. `GET /api/v1/health/live` checks the process; `GET /api/v1/health/ready` also checks the database.

## Main endpoints

| Method | Path | Access |
|---|---|---|
| POST | `/api/v1/auth/register` | Public; `farmer` or `buyer` |
| POST | `/api/v1/auth/login` | Public |
| GET/PATCH | `/api/v1/users/me` | Authenticated |
| GET/PUT | `/api/v1/users/me/farmer-profile` | Authenticated farmer |
| GET/POST | `/api/v1/categories` | Public read; admin write |
| GET/POST | `/api/v1/products` | Public read; farmer create |
| GET/PATCH/DELETE | `/api/v1/products/:id` | Public read; owning farmer writes |
| POST | `/api/v1/products/:id/image` | Owning farmer; JPEG/PNG/WebP, 5 MB max |
| POST/GET | `/api/v1/orders` | Buyer creates; buyer/farmer lists their orders |
| GET/PATCH | `/api/v1/orders/:id` | Buyer or assigned farmer |
| PATCH | `/api/v1/orders/:id/cancel` | Buyer; pending orders only |
| PATCH | `/api/v1/orders/:id/status` | Assigned farmer |
| POST | `/api/v1/payments/orders/:id` | Buyer; accepted or processing order |
| GET | `/api/v1/reviews/products/:id` | Public |
| POST | `/api/v1/reviews` | Buyer with completed purchase |
| GET/PATCH | `/api/v1/admin/*` | Admin |

Use the token returned by registration or login in the request header:

```http
Authorization: Bearer <token>
```

JSON responses use `{ "success": true, "data": ... }`; errors use `{ "success": false, "error": { "message": "...", "details": [...] } }`. Validation errors return `422`, authentication errors `401`, authorization errors `403`, conflicts `409`, missing resources `404`, successful creation `201`, and successful deletion `204`.

## Database design

`src/db/schema.sql` creates eight related InnoDB tables: `users`, `farmer_profiles`, `categories`, `products`, `orders`, `order_items`, `payments`, and `reviews`. Foreign keys, unique constraints, indexes, enumerated statuses, and checks enforce relational integrity. Product stock is reserved inside a transaction when an order is placed and restored if a pending order is cancelled or rejected.

```mermaid
erDiagram
  USERS ||--o| FARMER_PROFILES : has
  USERS ||--o{ PRODUCTS : lists
  CATEGORIES ||--o{ PRODUCTS : classifies
  USERS ||--o{ ORDERS : buys
  USERS ||--o{ ORDERS : fulfills
  ORDERS ||--|{ ORDER_ITEMS : contains
  PRODUCTS ||--o{ ORDER_ITEMS : ordered_as
  ORDERS ||--o| PAYMENTS : paid_by
  ORDERS ||--o{ REVIEWS : supports
  PRODUCTS ||--o{ REVIEWS : receives
  USERS ||--o{ REVIEWS : writes

  USERS {
    bigint id PK
    varchar email UK
    enum role
    enum status
  }
  FARMER_PROFILES {
    bigint user_id PK, FK
    varchar farm_name
    varchar district
    boolean is_verified
  }
  CATEGORIES {
    bigint id PK
    varchar name UK
    boolean is_active
  }
  PRODUCTS {
    bigint id PK
    bigint farmer_id FK
    bigint category_id FK
    decimal price
    int quantity
  }
  ORDERS {
    bigint id PK
    bigint buyer_id FK
    bigint farmer_id FK
    decimal total_amount
    enum status
  }
  ORDER_ITEMS {
    bigint id PK
    bigint order_id FK
    bigint product_id FK
    int quantity
    decimal unit_price
  }
  PAYMENTS {
    bigint id PK
    bigint order_id FK, UK
    enum method
    enum status
  }
  REVIEWS {
    bigint id PK
    bigint order_id FK
    bigint product_id FK
    bigint buyer_id FK
    bigint farmer_id FK
    tinyint rating
  }
```

## Tests

```sh
npm test
```

The included tests cover liveness, unauthorized access, validation responses, and unknown routes without requiring a configured database. Full workflow testing requires a migrated MySQL database; the Swagger UI can be used to explore and call endpoints.

## Production notes

- Set `NODE_ENV=production`, `API_BASE_URL`, `CORS_ORIGIN`, `JWT_SECRET`, and database credentials through the hosting provider's secret/environment settings.
- Use TLS, a managed MySQL instance, database backups, and persistent storage for `UPLOAD_DIR`. Do not commit `.env` or upload secrets to source control.
- Run `npm ci`, `npm run db:migrate`, and `npm start` in the deployment environment. Seed the admin account only with a one-time strong password and rotate it after first use.
- Configure the host's public URL as `API_BASE_URL`; append `/api/v1` for the base API URL. Use `/api-docs` to demonstrate the deployed endpoints.
- Deployed backend API base url: https://app-0dda4547c08b8250.up.railway.app/api/v1
- Deployed backend API swagger url for testing: https://app-0dda4547c08b8250.up.railway.app/api-docs/
