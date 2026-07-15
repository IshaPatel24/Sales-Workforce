import { Schema, model } from 'mongoose';

const approvalChainStepSchema = new Schema({
  step: { type: Number, required: true },
  requiredRole: { type: String, required: true },
  status: {
    type: String,
    enum: ['PENDING', 'APPROVED', 'REJECTED'],
    default: 'PENDING',
  },
  approverId: {
    type: Schema.Types.ObjectId,
    ref: 'User',
    default: null,
  },
  timestamp: { type: Date, default: null },
});

const auditTrailSchema = new Schema({
  status: { type: String, required: true },
  actorId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  remark: { type: String, default: '' },
  timestamp: { type: Date, default: Date.now },
  approvedAmount: { type: Number },
});

const expenseSchema = new Schema(
  {
    employeeId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    amount: {
      type: Number,
      required: true,
    },
    category: {
      type: String,
      required: true,
    },
    description: {
      type: String,
      default: '',
    },
    receiptUrl: {
      type: String,
      default: null,
    },
    status: {
      type: String,
      enum: ['PENDING', 'APPROVED', 'REJECTED'],
      default: 'PENDING',
    },
    approvalChain: [approvalChainStepSchema],
    auditTrail: [auditTrailSchema],
    // For sync LWW conflict resolution
    version: { type: Number, default: 1 },
  },
  {
    timestamps: true,
  }
);

export const Expense = model('Expense', expenseSchema);
export default Expense;
