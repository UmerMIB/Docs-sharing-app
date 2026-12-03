import mongoose from 'mongoose';
import { config } from './config.js';
import { app } from './app.js';

async function start() {
  try {
    await mongoose.connect(config.MONGODB_URI);
    app.listen(config.PORT, () => {
      console.log(`Server listening on http://localhost:${config.PORT}`);
    });
  } catch (err) {
    console.error('Failed to start server:', err?.message || 'Unknown error');
    process.exit(1);
  }
}

start();
