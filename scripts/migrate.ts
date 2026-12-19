// Applies pending migrations to DATA_DIR/app.db. The server also does this when it opens the database.
import { closeDb, dbFile, getDb } from "../src/server/db";

getDb();
closeDb();
console.log(`Database ready at ${dbFile()}`);
