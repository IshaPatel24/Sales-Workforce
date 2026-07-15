import { Schema, model } from 'mongoose';

const payoutSchema = new Schema(
  {
    employeeId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    startDate: {
      type: Date,
      required: true,
    },
    endDate: {
      type: Date,
      required: true,
    },
    attendanceDays: {
      type: Number,
      required: true,
    },
    baseSalaryPart: {
      type: Number,
      required: true,
    },
    expenseClaimsPart: {
      type: Number,
      required: true,
    },
    totalPayout: {
      type: Number,
      required: true,
    },
    status: {
      type: String,
      enum: ['PENDING', 'PAID'],
      default: 'PENDING',
    },
    generatedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
  },
  {
    timestamps: true,
  }
);

// Prevent duplicate payouts for same employee in same period
payoutSchema.index({ employeeId: 1, startDate: 1, endDate: 1 }, { unique: true });

export const Payout = model('Payout', payoutSchema);
export default Payout;
