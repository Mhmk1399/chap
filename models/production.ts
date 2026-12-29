import { Schema } from "mongoose";
export const claimSchema = new Schema(
  { userId: String, name: String, startedAt: String },
  { _id: false },
);
const fields = {
  roleKey: String,
  title: { type: String, required: true },
  description: String,
};
export const productionStep = new Schema(fields, { _id: false });
export const productionJob = new Schema(
  {
    sku: String,
    steps: [
      new Schema(
        {
          ...fields,
          claim: claimSchema,
          note: String,
          completedAt: String,
          by: String,
        },
        { _id: false },
      ),
    ],
  },
  { _id: false },
);
