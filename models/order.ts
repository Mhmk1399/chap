import { Schema, model, models, type Model, type Types } from "mongoose";
import { statuses } from "@/lib/admin-types";
import { productionJob } from "./production";
import { journeySchema } from "./journey";
import { billingSchema } from "./billing";
import type { Billing } from "@/lib/types";
import { deliverySchema } from "./delivery";
import type { CartItem, Address, Delivery } from "@/lib/types";
import { integer, required, itemSchema } from "./line-item";
import { addressSchema } from "./user";
import { contactSchema } from "./contact";

export type OrderRecord = {
  owner: string;
  number: string;
  customer: { name: string; phone: string };
  address?: Address;
  delivery?: Delivery;
  billing?: Billing;
  production?: import("@/lib/types").ProductionJob[];
  journeys?: import("@/lib/journey").Journey[];
  invoiceIssuedAt?: Date;
  invoicePdf?: Buffer;
  filesConfirmedAt?: Date;
  submittedAt: Date;
  items: CartItem[];
  total: number;
  revision: number;
  status: keyof typeof statuses;
  review?: string;
  shipment?: Types.ObjectId;
};
const schema = new Schema<OrderRecord>(
  {
    owner: required,
    number: { ...required, unique: true },
    customer: { type: contactSchema, required: true },
    address: addressSchema,
    delivery: deliverySchema,
    billing: billingSchema,
    production: { type: [productionJob], default: undefined },
    journeys: { type: [journeySchema], default: undefined },
    invoiceIssuedAt: Date,
    invoicePdf: { type: Buffer, select: false },
    filesConfirmedAt: Date,
    submittedAt: { type: Date, required: true },
    total: integer,
    items: {
      type: [itemSchema],
      validate: (items: CartItem[]) => items.length > 0,
      required: true,
    },
    status: {
      type: String,
      enum: Object.keys(statuses),
      default: "pending",
      required: true,
    },
    revision: { type: Number, default: 0, required: true },
    review: String,
    shipment: { type: Schema.Types.ObjectId, ref: "Shipment" },
  },
  { timestamps: true, minimize: false },
);
schema.index({ "items.files.id": 1 });
schema.index({ owner: 1, submittedAt: -1 });
schema.index({ status: 1, submittedAt: -1 });
if (
  process.env.NODE_ENV === "development" &&
  models.Order &&
  !models.Order.schema.path("journeys.steps.reviewNote")
)
  models.Order.db.deleteModel("Order");
export const Order =
  (models.Order as Model<OrderRecord>) || model<OrderRecord>("Order", schema);
