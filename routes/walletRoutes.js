const express = require("express");
const mongoose = require("mongoose");
const Wallet = require("../models/Wallet");
const Transaction = require("../models/Transaction");

const router = express.Router();

/*
  POST /api/wallet/transfer

  Assignment/demo sender identification:
  - Send fromUserId in the JSON body.
  - In a real application, replace this with req.user.id from JWT auth.
*/
router.post("/transfer", async (req, res) => {
  const { fromUserId, toUserId, amount } = req.body;
  const idempotencyKey = req.get("Idempotency-Key");

  if (!idempotencyKey || !idempotencyKey.trim()) {
    return res.status(400).json({ message: "Idempotency-Key header is required" });
  }

  if (
    !mongoose.isValidObjectId(fromUserId) ||
    !mongoose.isValidObjectId(toUserId) ||
    fromUserId === toUserId
  ) {
    return res.status(400).json({ message: "Valid, different sender and receiver IDs are required" });
  }

  if (typeof amount !== "number" || !Number.isFinite(amount) || amount <= 0) {
    return res.status(400).json({ message: "Amount must be a positive number" });
  }

  // Fast path for a repeated request. The unique DB index below handles races.
  const previous = await Transaction.findOne({ idempotencyKey });
  if (previous) {
    return res.status(previous.status === "success" ? 200 : 400).json({
      message: "Previous request result",
      transaction: previous,
    });
  }

  const session = await mongoose.startSession();

  try {
    let savedTransaction;

    await session.withTransaction(async () => {
      const debit = await Wallet.updateOne(
        { userId: fromUserId, balance: { $gte: amount } },
        { $inc: { balance: -amount } },
        { session }
      );

      if (debit.modifiedCount !== 1) {
        const error = new Error("Insufficient balance or sender wallet not found");
        error.code = "INSUFFICIENT_BALANCE";
        throw error;
      }

      const credit = await Wallet.updateOne(
        { userId: toUserId },
        { $inc: { balance: amount } },
        { session }
      );

      if (credit.modifiedCount !== 1) {
        throw new Error("Receiver wallet not found");
      }

      const [transaction] = await Transaction.create(
        [{
          from: fromUserId,
          to: toUserId,
          amount,
          status: "success",
          idempotencyKey,
        }],
        { session }
      );

      savedTransaction = transaction;
    });

    return res.status(200).json({
      message: "Transfer successful",
      transaction: savedTransaction,
    });
  } catch (error) {
    // A transaction abort rolls back both wallet updates.
    if (error.code === 11000) {
      const existing = await Transaction.findOne({ idempotencyKey });
      if (existing) {
        return res.status(existing.status === "success" ? 200 : 400).json({
          message: "Previous request result",
          transaction: existing,
        });
      }
    }

    if (error.code === "INSUFFICIENT_BALANCE") {
      // Record the failed attempt outside the aborted transaction.
      try {
        const [failed] = await Transaction.create([{
          from: fromUserId,
          to: toUserId,
          amount,
          status: "failed",
          idempotencyKey,
        }]);

        return res.status(400).json({
          message: "Insufficient balance",
          transaction: failed,
        });
      } catch (saveError) {
        if (saveError.code === 11000) {
          const existing = await Transaction.findOne({ idempotencyKey });
          if (existing) {
            return res.status(existing.status === "success" ? 200 : 400).json({
              message: "Previous request result",
              transaction: existing,
            });
          }
        }
        console.error(saveError);
        return res.status(500).json({ message: "Could not save failed transaction" });
      }
    }

    console.error(error);
    return res.status(500).json({ message: "Transfer failed" });
  } finally {
    await session.endSession();
  }
});

module.exports = router;
