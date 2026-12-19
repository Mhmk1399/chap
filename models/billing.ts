import { Schema } from "mongoose";
import type { Billing } from "@/lib/types";
export const billingSchema = new Schema<Billing>(
  {
    kind: { type: String, enum: ["individual", "company"], required: true },
    official: { type: Boolean, required: true },
    name: { type: String, required: true },
    nationalId: String,
    economicCode: String,
    registration: String,
    postalCode: String,
    address: String,
  },
  { _id: false },
);
