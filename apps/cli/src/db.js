import fs from "node:fs/promises";

const DB_PATH = new URL("../db.json", import.meta.url).pathname;

export const getDB = async () => {
  try {
    return JSON.parse(await fs.readFile(DB_PATH, "utf-8"));
  } catch (error) {
    if (error.code === "ENOENT") return { notes: [] };
    throw error;
  }
};

export const saveDB = async (db) => {
  await fs.writeFile(DB_PATH, JSON.stringify(db, null, 2));
  return db;
};

export const insert = async (data) => {
  const db = await getDB();
  db.notes.push(data);
  await saveDB(db);
  return data;
};
