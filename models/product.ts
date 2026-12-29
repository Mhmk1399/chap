import { Schema, model, models, type Model } from "mongoose";
import { productionStep } from "./production";
import { stepSchema } from "./journey";
import type { Product } from "@/lib/types";
import { required, integer, variant } from "./line-item";
type Listing = Product & { active: boolean; revision: number };
const priceRule = new Schema(
  {
    field: required,
    value: required,
    kind: {
      type: String,
      enum: ["unit", "order", "fixed", "percent", "multiplier"],
      required: true,
    },
    amount: { type: Number, required: true },
  },
  { _id: false },
);
const productSchema = new Schema<Listing>(
  {
    slug: { ...required, unique: true },
    title: required,
    productionSteps: { type: [productionStep], default: undefined },
    steps: { type: [stepSchema], default: undefined },
    description: required,
    category: required,
    revision: { type: Number, default: 0 },
    active: { type: Boolean, default: false },
    images: { type: [String], default: undefined },
    pricing: {
      type: new Schema(
        {
          base: { ...integer, min: 0 },
          rules: [priceRule],
          runField: String,
          runs: {
            type: [
              new Schema(
                {
                  value: required,
                  base: { ...integer, min: 1 },
                  rules: [priceRule],
                },
                { _id: false },
              ),
            ],
            default: undefined,
          },
        },
        { _id: false },
      ),
      default: undefined,
    },
    printRuns: {
      type: new Schema(
        {
          name: required,
          values: [String],
          position: { type: Number, required: true, min: 0 },
          hint: String,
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
          flatFee: Number,
          runValue: String,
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

// Next dev may still hold the previous schema after a hot reload.
if (
  process.env.NODE_ENV === "development" &&
  models.Product &&
  !models.Product.schema.path("variants.flatFee")
)
  models.Product.db.deleteModel("Product");
export const Products =
  (models.Product as Model<Listing>) ||
  model<Listing>("Product", productSchema);
