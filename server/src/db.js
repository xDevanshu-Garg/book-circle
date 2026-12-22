import mongoose from 'mongoose';

// Uses MONGO_URI if set. Otherwise starts an in-memory MongoDB so the project
// runs with zero setup (data is lost when the process stops).
export async function connect() {
  let uri = process.env.MONGO_URI;
  if (!uri) {
    const { MongoMemoryServer } = await import('mongodb-memory-server');
    const mem = await MongoMemoryServer.create();
    uri = mem.getUri('book-circle');
    console.log('No MONGO_URI set, using in-memory MongoDB');
  }
  await mongoose.connect(uri);
  return uri;
}
