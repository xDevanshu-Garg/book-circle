import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import { connect } from './db.js';
import routes from './routes.js';
import authRoutes, { ensureAdmin } from './auth.js';
import memberRoutes from './member.js';
import { importChat } from './service.js';
import { Post } from './models.js';

const app = express();
app.use(cors());
app.use(express.json({ limit: '10mb' }));
app.use('/api/auth', authRoutes);
app.use('/api/me', memberRoutes);
app.use('/api', routes);
app.use((err, req, res, next) => {
  console.error(err);
  // Duplicate key (e.g. two people with the same name) is a user error, not a crash
  res.status(err.code === 11000 ? 409 : 400).json({ error: err.code === 11000 ? 'That already exists' : err.message });
});

await connect();

// First run with an empty DB: load the sample posts so there is something to look at.
if (!(await Post.estimatedDocumentCount())) {
  const file = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../data/posts.txt');
  if (fs.existsSync(file)) console.log('Imported sample posts:', await importChat(fs.readFileSync(file, 'utf8')));
}

await ensureAdmin();

const port = process.env.PORT || 4000;
app.listen(port, () => console.log(`API on http://localhost:${port}`));
