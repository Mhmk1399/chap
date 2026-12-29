import { Schema } from "mongoose";
import { fileInfoSchema } from "./artwork";
import type { CartItem } from "@/lib/types";
export const required = { type: String, required: true };
export const integer = {
  type: Number,
  required: true,
  min: 1,
  validate: Number.isSafeInteger,
};
export const variant = {
  sku: required,
  price: integer,
  days: integer,
  options: { type: Map, of: String, required: true },
};

export const itemSchema = new Schema<CartItem>(
  {
    ...variant,
    serviceFee: Number,
    quantity: { ...integer, required: false },
    title: required,
    slug: required,
    files: { type: [fileInfoSchema], default: undefined },
  },
  { _id: false, minimize: false },
);
