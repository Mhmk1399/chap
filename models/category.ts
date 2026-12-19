import { Schema, model, models, type Model } from "mongoose";
import { required } from "./line-item";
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
