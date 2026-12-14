import { loadEnvConfig } from "@next/env";
import { catalog } from "../lib/catalog";
import { connect } from "../lib/db";
import { Categories, Products, Purchases } from "../models/shop";
import mongoose from "mongoose";

async function seed() {
  loadEnvConfig(process.cwd(), true);
  await connect();
  await Promise.all([Categories.init(), Products.init(), Purchases.init()]);
  for (const product of catalog) {
    // Existing catalog rows use the original category name as their stable id.
    await Categories.updateOne(
      { id: product.category },
      { $setOnInsert: { id: product.category, title: product.category } },
      { upsert: true, timestamps: false },
    );
    await Products.updateOne(
      { slug: product.slug },
      { $setOnInsert: { ...product, active: true } },
      { upsert: true, runValidators: true, timestamps: false },
    );
  }
  await Products.updateMany(
    { revision: { $exists: false } },
    { $set: { revision: 0 } },
  );
  console.log(
    "Active products:",
    await Products.countDocuments({ active: true }),
  );
}
seed()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
