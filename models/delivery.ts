import { Schema } from "mongoose";
import type { Delivery } from "@/lib/types";
export const deliveryFields = {
  id: String,
  title: String,
  days: { type: Number, min: 0, max: 365 },
  method: {
    type: String,
    enum: ["pickup", "post", "courier"],
    required: true,
  },
  fee: {
    type: Number,
    min: 0,
    default: null,
    validate: (v: number | null) => v === null || Number.isSafeInteger(v),
  },
};
export const deliverySchema = new Schema<Delivery>(deliveryFields, {
  _id: false,
  id: false,
});
