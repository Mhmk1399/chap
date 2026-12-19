import { Schema, model, models, type Model } from "mongoose";
import { billingSchema } from "./billing";
import type { Billing } from "@/lib/types";
import { deliverySchema } from "./delivery";
import type { CartItem, Address, Delivery } from "@/lib/types";
import { itemSchema, required, integer } from "./line-item";
import { contactSchema } from "./contact";
import { addressSchema } from "./user";

// A checkout claim freezes one cart revision until its order is durable.
export type CheckoutClaim = {
  number: string;
  customer: { name: string; phone: string };
  address?: Address;
  delivery?: Delivery;
  billing?: Billing;
  submittedAt: Date;
  filesConfirmedAt?: Date;
  total: number;
};
const claim = new Schema<CheckoutClaim>(
  {
    number: required,
    customer: { type: contactSchema, required: true },
    total: integer,
    address: addressSchema,
    delivery: deliverySchema,
    billing: billingSchema,
    submittedAt: { type: Date, required: true },
    filesConfirmedAt: Date,
  },
  { _id: false },
);
type Basket = {
  owner: string;
  revision: number;
  items: CartItem[];
  checkout?: CheckoutClaim;
};
const schema = new Schema<Basket>(
  {
    owner: { ...required, unique: true },
    revision: { type: Number, default: 0, required: true },
    items: [itemSchema],
    checkout: claim,
  },
  { timestamps: true, minimize: false },
);
schema.index({ "items.files.id": 1 });
if (
  process.env.NODE_ENV === "development" &&
  models.Cart &&
  !models.Cart.schema.path("checkout.billing.kind")
)
  models.Cart.db.deleteModel("Cart");
export const Cart =
  (models.Cart as Model<Basket>) || model<Basket>("Cart", schema);
export const editable = { checkout: { $exists: false } };
