# Wallet Transfer API

Node.js + Express + MongoDB (Mongoose) assignment project.

## Features
- Wallet model with one wallet per user and non-negative balance.
- Transaction model with `success` / `failed` status.
- MongoDB session transaction: debit and credit commit together or roll back together.
- `Idempotency-Key` header prevents a repeated key from transferring twice.
- Insufficient balance returns HTTP 400.

## Requirements
- Node.js 18+
- MongoDB Atlas or a MongoDB replica set. MongoDB standalone servers do not support multi-document transactions.

## Setup
```bash
npm install
```

Copy `.env.example` to `.env` and replace `MONGODB_URL` with your MongoDB Atlas replica-set connection string.

```bash
npm run dev
```

Server: `http://localhost:5000`

## Transfer endpoint

`POST http://localhost:5000/api/wallet/transfer`

Headers:
```http
Content-Type: application/json
Idempotency-Key: transfer-unique-001
```

JSON body:
```json
{
  "fromUserId": "SENDER_USER_OBJECT_ID",
  "toUserId": "RECEIVER_USER_OBJECT_ID",
  "amount": 200
}
```

**Sender note:** The assignment specifies `{ toUserId, amount }`. This starter project accepts `fromUserId` too so it can be tested without an authentication system. In a real app, remove `fromUserId` from the body and get the sender ID from the authenticated user, e.g. `req.user.id`.

Both sender and receiver must already have Wallet documents. The `userId` values must refer to existing User documents in your application.

## Test idempotency
Send the same request twice with the exact same `Idempotency-Key`. The second request returns the stored first result and does not transfer again. Use a new key for a new transfer.

## Important
- Create two test users and their Wallet documents before testing.
- Ensure the MongoDB connection points to a replica set (Atlas supports transactions on eligible clusters).
- Never commit `.env` or database credentials to GitHub.
- For production, add JWT authentication, request validation, rate limiting, and stronger idempotency-key scoping per authenticated sender.
