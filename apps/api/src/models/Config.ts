import { Schema, model } from 'mongoose';

const configSchema = new Schema(
  {
    key: {
      type: String,
      required: true,
      unique: true,
    },
    value: {
      type: Schema.Types.Mixed,
      required: true,
    },
    description: String,
  },
  {
    timestamps: true,
  }
);

export const Config = model('Config', configSchema);
export default Config;
