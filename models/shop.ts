import { addressSchema } from "./user";
import { fileInfoSchema } from "./artwork";
import type { Address } from "@/lib/types";
import { Schema, model, models, type Model } from "mongoose";
import { statuses } from "@/lib/admin-types";
import type { CartItem, Product } from "@/lib/types";

const required = { type: String, required: true };
const integer = {
  type: Number,
  required: true,
  min: 1,
  validate: Number.isSafeInteger,
};
const variant = {
  sku: required,
  price: integer,
  days: integer,
  options: { type: Map, of: String, required: true },
};
import type { Category } from "@/lib/admin-types";
const categorySchema = new Schema<Category>(
  {
    id: { ...required, unique: true },
    title: { ...required, unique: true },
  },
  { timestamps: true, id: false },
);
export const Categories =
  (models.Category as Model<Category>) ||
  model<Category>("Category", categorySchema);

type Listing = Product & { active: boolean; revision: number };
const productSchema = new Schema<Listing>(
  {
    slug: { ...required, unique: true },
    title: required,
    description: required,
    category: required,
    revision: { type: Number, default: 0 },
    active: { type: Boolean, default: false },
    images: { type: [String], default: undefined },
    pricing: {
      type: new Schema(
        {
          base: { ...integer, min: 0 },
          rules: [
            new Schema(
              {
                field: required,
                value: required,
                kind: {
                  type: String,
                  enum: ["fixed", "percent", "multiplier"],
                  required: true,
                },
                amount: { type: Number, required: true },
              },
              { _id: false },
            ),
          ],
        },
        { _id: false },
      ),
      default: undefined,
    },
    fields: {
      type: [
        new Schema(
          {
            name: required,
            values: [String],
            display: {
              type: String,
              enum: ["buttons", "select"],
              required: true,
            },
            hint: String,
          },
          { _id: false },
        ),
      ],
      default: undefined,
    },
    variants: [
      new Schema(
        {
          ...variant,
          active: { type: Boolean, default: true },
          price: { ...integer, min: 0 },
        },
        { _id: false, minimize: false },
      ),
    ],
  },
  { timestamps: true, minimize: false },
);
productSchema.index({ images: 1 });
productSchema.index({ "variants.sku": 1 }, { unique: true });
productSchema
  .path("variants")
  .validate(
    (items: Product["variants"]) =>
      items.length > 0 &&
      new Set(items.map((v) => v.sku)).size === items.length,
  );

export const Products =
  (models.Product as Model<Listing>) ||
  model<Listing>("Product", productSchema);

// A cart becomes an order in one atomic update, also on standalone MongoDB.
type Purchase = {
  authority?: string;
  requestedAt?: Date;
  paidRef?: string;
  paidAt?: Date;
  tracking?: string;
  review?: string;
  owner: string;
  status: "cart" | keyof typeof statuses;
  revision: number;
  items: CartItem[];
  number?: string;
  total?: number;
  customer?: { name: string; phone: string };
  address?: Address;
  filesConfirmedAt?: Date;
  submittedAt?: Date;
};
const purchaseSchema = new Schema<Purchase>(
  {
    authority: { type: String, unique: true, sparse: true },
    requestedAt: Date,
    paidRef: String,
    paidAt: Date,
    tracking: String,
    review: String,
    owner: required,
    status: {
      type: String,
      enum: ["cart", ...Object.keys(statuses)],
      default: "cart",
    },
    revision: { type: Number, default: 0 },
    items: [
      new Schema(
        {
          ...variant,
          title: required,
          slug: required,
          files: { type: [fileInfoSchema], default: undefined },
        },
        { _id: false },
      ),
    ],
    number: { type: String, unique: true, sparse: true },
    total: integer,
    customer: { name: String, phone: String },
    submittedAt: Date,
    address: addressSchema,
    filesConfirmedAt: Date,
  },
  { timestamps: true, minimize: false },
);
purchaseSchema.index({ "items.files.id": 1 });
purchaseSchema.index({ owner: 1, submittedAt: -1 });
purchaseSchema.path("total").required(false);
purchaseSchema.index(
  { owner: 1, status: 1 },
  { unique: true, partialFilterExpression: { status: "cart" } },
);
export const Purchases =
  (models.Purchase as Model<Purchase>) ||
  model<Purchase>("Purchase", purchaseSchema);
