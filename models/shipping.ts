import { Schema, models, model, type Model } from "mongoose";
import type { ShippingConfig } from "@/lib/types";
import { deliveryFields } from "./delivery";

const method = new Schema(
  {
    ...deliveryFields,
    id: { type: String, required: true },
    title: { type: String, required: true },
    active: { type: Boolean, required: true },
  },
  { _id: false, id: false },
);

const schema = new Schema<ShippingConfig & { _id: string }>(
  {
    _id: String,
    revision: { type: Number, required: true },
    methods: [method],
  },
  { versionKey: false },
);
export const Shipping =
  (models.Shipping as Model<ShippingConfig & { _id: string }>) ||
  model<ShippingConfig & { _id: string }>(
    "Shipping",
    schema,
    "shipping_settings",
  );
