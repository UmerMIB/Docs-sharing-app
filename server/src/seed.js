import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { config, getSeedPassword } from './config.js';
import { User } from './models/User.js';
import { Document } from './models/Document.js';

const SEED_USERS = [
  { email: 'alice@ajaia.test', name: 'Alice Chen' },
  { email: 'bob@ajaia.test', name: 'Bob Patel' },
  { email: 'carol@ajaia.test', name: 'Carol Diaz' },
];

const WELCOME_TITLE = 'Welcome to Ajaia Docs';
const WELCOME_CONTENT =
  '<h1>Welcome to Ajaia Docs</h1><p>Use the toolbar above to format headings, lists, and text. Changes save automatically.</p>';

async function seed() {
  let seedPassword;
  try {
    seedPassword = getSeedPassword();
  } catch (err) {
    console.error('Seed configuration error:', err?.message || 'Missing SEED_PASSWORD');
    process.exit(1);
  }

  try {
    await mongoose.connect(config.MONGODB_URI);
    const passwordHash = await bcrypt.hash(seedPassword, 10);

    const usersByEmail = new Map();
    for (const entry of SEED_USERS) {
      const user = await User.findOneAndUpdate(
        { email: entry.email },
        { $set: { email: entry.email, name: entry.name, passwordHash } },
        { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true }
      );
      usersByEmail.set(entry.email, user);
    }

    const alice = usersByEmail.get('alice@ajaia.test');
    const bob = usersByEmail.get('bob@ajaia.test');

    const welcomeDoc = await Document.findOneAndUpdate(
      { owner: alice._id, title: WELCOME_TITLE },
      {
        $setOnInsert: {
          title: WELCOME_TITLE,
          content: WELCOME_CONTENT,
          owner: alice._id,
        },
      },
      { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true }
    );

    const hasBob = (welcomeDoc.sharedWith || []).some(
      (entry) => String(entry.user ?? entry) === String(bob._id)
    );
    if (!hasBob) {
      await Document.updateOne(
        { _id: welcomeDoc._id },
        { $push: { sharedWith: { user: bob._id, role: 'editor' } } }
      );
    }

    console.log('Seed completed: 3 users and welcome document ready.');
  } catch (err) {
    console.error('Seed failed:', err?.message || 'Unknown error');
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
}

seed();
