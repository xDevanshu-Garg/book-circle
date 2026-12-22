// Usage: npm run seed -- path/to/whatsapp-export.txt   (defaults to ../data/posts.txt)
import 'dotenv/config';
import fs from 'node:fs';
import mongoose from 'mongoose';
import { connect } from './db.js';
import { importChat } from './service.js';

const file = process.argv[2] || new URL('../../data/posts.txt', import.meta.url);
if (!process.env.MONGO_URI) {
  console.error('Set MONGO_URI to seed a real database (the in-memory DB would be thrown away).');
  process.exit(1);
}
await connect();
console.log(await importChat(fs.readFileSync(file, 'utf8')));
await mongoose.disconnect();
