import mongoose from "mongoose";

const cache = globalThis as typeof globalThis & {
  chapMongo?: Promise<typeof mongoose>;
};
export async function connect() {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error("Missing MONGODB_URI");
  cache.chapMongo ??= mongoose
    .connect(uri, { serverSelectionTimeoutMS: 4000 })
    .catch((error) => {
      delete cache.chapMongo;
      throw error;
    });
  return cache.chapMongo;
}
