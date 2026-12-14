import { Schema, model, models, type Model } from "mongoose";

type Media = {
  _id: string;
  uploader: string;
  expires?: Date;
  claim?: string;
  full: Buffer;
  thumb: Buffer;
};

const mediaSchema = new Schema<Media>(
  {
    _id: { type: String, required: true },
    uploader: { type: String, required: true },
    expires: { type: Date, expires: 0 },
    claim: String,
    full: { type: Buffer, required: true },
    thumb: { type: Buffer, required: true },
  },
  { versionKey: false },
);
export const Images =
  (models.ProductImage as Model<Media>) ||
  model<Media>("ProductImage", mediaSchema);
