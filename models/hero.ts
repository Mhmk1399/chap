import { Schema, models, model, type Model } from "mongoose";
import type { Hero } from "@/lib/hero";
type Banner = Hero & {
  _id: string;
  poster?: Buffer;
  href?: string;
  alt?: string;
  image?: boolean;
  files?: Map<string, Buffer>;
};
const schema = new Schema<Banner>(
  {
    _id: String,
    revision: Number,
    slides: {
      type: [
        new Schema(
          {
            id: String,
            href: String,
            alt: String,
            title: String,
            description: String,
            buttonText: String,
            buttonHref: String,
          },
          { _id: false },
        ),
      ],
      default: undefined,
    },
    files: { type: Map, of: Buffer, select: false },
    href: String,
    alt: String,
    image: Boolean,
    poster: { type: Buffer, select: false },
  },
  { versionKey: false },
);
if (models.Hero && !models.Hero.schema.path("slides.buttonHref"))
  delete models.Hero;
export const Heroes = (models.Hero as Model<Banner>) || model("Hero", schema);
