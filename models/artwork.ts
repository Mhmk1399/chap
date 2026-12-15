import { Schema, models, model, type Model } from "mongoose";
import type { PrintFile } from "@/lib/types";
const required = { type: String, required: true };
export const fileInfoSchema = new Schema<PrintFile>(
  {
    id: required,
    name: required,
    specs: String,
    size: { type: Number, required: true },
    side: { type: String, enum: ["front", "back"], required: true },
  },
  { _id: false },
);
type PrivateFile = {
  _id: string;
  owner: string;
  bytes: Buffer;
  mime: string;
  name: string;
};
const fileSchema = new Schema<PrivateFile>(
  {
    _id: required,
    owner: required,
    bytes: { type: Buffer, required: true },
    mime: required,
    name: required,
  },
  { timestamps: true },
);
export const Artworks =
  (models.Artwork as Model<PrivateFile>) ||
  model<PrivateFile>("Artwork", fileSchema);
