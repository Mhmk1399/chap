const { spawn } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const { homedir } = require("node:os");
const { setTimeout: delay } = require("node:timers/promises");
const { loadEnvConfig } = require("@next/env");
const { MongoClient } = require("mongoose").mongo;

// Read Next's development configuration without passing expanded values back to Next.
const env = { ...process.env };
loadEnvConfig(process.cwd(), true);
const uri = process.env.MONGODB_URI;
const local = "mongodb://127.0.0.1:27143/chap";
const data = path.resolve(".local/mongo");
const handoff = path.resolve(".local/mongo-handoff.pid");
let db,
  next,
  adopted,
  stopping = false;

function launch(command, args) {
  const child = spawn(command, args, { stdio: "inherit", env, detached: true });
  const finished = new Promise((resolve) => {
    child.once("error", (error) => {
      console.error(error.message);
      resolve(1);
    });
    child.once("exit", (code) => resolve(code ?? 1));
  });
  return { child, finished };
}

async function stop() {
  if (stopping) return;
  stopping = true;
  if (next) {
    next.child.kill("SIGTERM");
    await next.finished;
  }
  if (db) {
    db.child.kill("SIGTERM");
    await db.finished;
  } else if (adopted) {
    try {
      process.kill(adopted, "SIGTERM");
      for (let i = 0; i < 150; i++) {
        await delay(100);
        process.kill(adopted, 0);
      }
      console.warn("MongoDB is still shutting down.");
    } catch (error) {
      if (error.code !== "ESRCH") throw error;
    }
  }
}

async function probe() {
  const client = new MongoClient(local, { serverSelectionTimeoutMS: 350 });
  try {
    await client.connect();
    const admin = client.db("admin");
    const { pid } = await admin.command({ serverStatus: 1 });
    const { parsed } = await admin.command({ getCmdLineOpts: 1 });
    if (parsed.storage?.dbPath !== data)
      throw new Error("Port 27143 belongs to another database.");
    return pid;
  } catch (error) {
    if (error.name === "MongoServerSelectionError") return null;
    throw error;
  } finally {
    await client.close();
  }
}

async function main() {
  if (!uri) throw new Error("Missing MONGODB_URI in .env.local");
  if (uri === local) {
    fs.mkdirSync(data, { recursive: true });
    const pid = await probe();
    if (stopping) return;
    if (pid) {
      // Only take ownership of the one pre-existing standalone project process.
      if (
        !fs.existsSync(handoff) ||
        fs.readFileSync(handoff, "utf8").trim() !== String(pid)
      )
        throw new Error(
          "MongoDB is already running. Stop the previous dev session first.",
        );
      fs.unlinkSync(handoff);
      adopted = pid;
    } else {
      fs.rmSync(handoff, { force: true });
      const cached = path.join(
        homedir(),
        ".cache/mongodb-binaries/mongod-x64-darwin-7.0.24",
      );
      const binary =
        process.env.MONGOD_BINARY ||
        (fs.existsSync(cached) ? cached : "mongod");
      db = launch(binary, [
        "--dbpath",
        data,
        "--bind_ip",
        "127.0.0.1",
        "--port",
        "27143",
        "--logpath",
        path.resolve(".local/mongodb.log"),
        "--logappend",
      ]);
      db.finished.then(() => {
        if (!stopping) {
          console.error("MongoDB stopped. Check .local/mongodb.log");
          process.exitCode = 1;
          void stop();
        }
      });
      const deadline = Date.now() + 30000;
      while (!stopping && (await probe()) !== db.child.pid) {
        if (Date.now() > deadline)
          throw new Error("MongoDB startup timed out.");
        await delay(150);
      }
    }
    if (stopping) return;
    console.log("MongoDB ready on 127.0.0.1:27143");
  }
  next = launch(process.execPath, [
    require.resolve("next/dist/bin/next"),
    "dev",
    "--webpack",
    ...process.argv.slice(2),
  ]);
  const code = await next.finished;
  if (!stopping) process.exitCode = code;
}
for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) process.on(signal, stop);
main()
  .catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  })
  .finally(stop);
