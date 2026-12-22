import { Schema } from "mongoose";
const fields = { title: { type: String, required: true }, description: String };
export const productionStep = new Schema(fields, { _id: false });
export const productionJob = new Schema(
  {
    sku: String,
    steps: [
      new Schema(
        { ...fields, note: String, completedAt: String, by: String },
        { _id: false },
      ),
    ],
  },
  { _id: false },
);
