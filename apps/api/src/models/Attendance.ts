import { Schema, model } from 'mongoose';

const attendanceSchema = new Schema(
  {
    employeeId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    date: {
      type: String, // format YYYY-MM-DD
      required: true,
    },
    checkInTime: {
      type: Date,
      required: true,
    },
    checkOutTime: {
      type: Date,
      default: null,
    },
    gpsCheckIn: {
      latitude: { type: Number, required: true },
      longitude: { type: Number, required: true },
    },
    gpsCheckOut: {
      latitude: Number,
      longitude: Number,
    },
  },
  {
    timestamps: true,
  }
);

// Prevent duplicate logs for the same day
attendanceSchema.index({ employeeId: 1, date: 1 }, { unique: true });

export const Attendance = model('Attendance', attendanceSchema);
export default Attendance;
