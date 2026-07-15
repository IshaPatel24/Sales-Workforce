import { Schema, model } from 'mongoose';

const salesLedgerSchema = new Schema(
  {
    salespersonId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    brand: {
      type: String,
      required: true,
    },
    sku: {
      type: String,
      required: true,
    },
    quantity: {
      type: Number,
      required: true,
    },
    price: {
      type: Number,
      required: true,
    },
    amount: {
      type: Number,
      required: true,
    },
    type: {
      type: String,
      enum: ['PRIMARY', 'SECONDARY'],
      default: 'PRIMARY',
    },
    date: {
      type: Date,
      default: Date.now,
    },
    // PDF performance invoice file link
    invoiceUrl: {
      type: String,
      default: null,
    },
    // For sync LWW conflict resolution
    version: { type: Number, default: 1 },
  },
  {
    timestamps: true,
  }
);

const purchaseLedgerSchema = new Schema(
  {
    purchaserId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    brand: {
      type: String,
      required: true,
    },
    sku: {
      type: String,
      required: true,
    },
    quantity: {
      type: Number,
      required: true,
    },
    price: {
      type: Number,
      required: true,
    },
    amount: {
      type: Number,
      required: true,
    },
    date: {
      type: Date,
      default: Date.now,
    },
    // For sync LWW conflict resolution
    version: { type: Number, default: 1 },
  },
  {
    timestamps: true,
  }
);

export const SalesLedger = model('SalesLedger', salesLedgerSchema);
export const PurchaseLedger = model('PurchaseLedger', purchaseLedgerSchema);
