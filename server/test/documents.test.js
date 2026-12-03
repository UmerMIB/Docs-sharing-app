import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { app } from '../src/app.js';
import { User } from '../src/models/User.js';
import { Document } from '../src/models/Document.js';

let mongoServer;
let alice;
let bob;
let aliceAgent;
let bobAgent;

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());

  const password = crypto.randomBytes(12).toString('hex');
  const passwordHash = await bcrypt.hash(password, 10);

  alice = await User.create({
    email: 'alice@ajaia.test',
    name: 'Alice Chen',
    passwordHash,
  });
  bob = await User.create({
    email: 'bob@ajaia.test',
    name: 'Bob Patel',
    passwordHash,
  });

  aliceAgent = request.agent(app);
  bobAgent = request.agent(app);

  const aliceLogin = await aliceAgent
    .post('/api/auth/login')
    .send({ email: alice.email, password });
  expect(aliceLogin.status).toBe(200);

  const bobLogin = await bobAgent
    .post('/api/auth/login')
    .send({ email: bob.email, password });
  expect(bobLogin.status).toBe(200);
}, 60_000);

afterAll(async () => {
  await mongoose.disconnect();
  if (mongoServer) {
    await mongoServer.stop();
  }
});

describe('Documents API (Wave 1)', () => {
  it('1. rejects unauthenticated GET /api/docs with 401', async () => {
    const res = await request(app).get('/api/docs');
    expect(res.status).toBe(401);
    expect(res.body.error?.message).toBeTruthy();
  });

  it('2. isolates private docs and reveals shared docs in shared list without content', async () => {
    const createRes = await aliceAgent
      .post('/api/docs')
      .send({ title: 'Project Plan' });
    expect(createRes.status).toBe(201);
    expect(createRes.body.title).toBe('Project Plan');
    expect(createRes.body.isOwner).toBe(true);
    const docId = createRes.body.id;

    const bobDenied = await bobAgent.get(`/api/docs/${docId}`);
    expect(bobDenied.status).toBe(404);

    await Document.findByIdAndUpdate(docId, { $addToSet: { sharedWith: bob._id } });

    const bobAllowed = await bobAgent.get(`/api/docs/${docId}`);
    expect(bobAllowed.status).toBe(200);
    expect(bobAllowed.body.id).toBe(docId);
    expect(bobAllowed.body.isOwner).toBe(false);

    const bobList = await bobAgent.get('/api/docs');
    expect(bobList.status).toBe(200);
    expect(bobList.body.owned).toEqual([]);
    expect(bobList.body.shared).toHaveLength(1);
    expect(bobList.body.shared[0].id).toBe(docId);
    expect(bobList.body.shared[0]).not.toHaveProperty('content');
  });

  it('3. prevents editor from deleting (403) and revokes access on unshare (404)', async () => {
    const createRes = await aliceAgent
      .post('/api/docs')
      .send({ title: 'Shared Draft' });
    expect(createRes.status).toBe(201);
    const docId = createRes.body.id;

    await Document.findByIdAndUpdate(docId, { $addToSet: { sharedWith: bob._id } });

    const bobDelete = await bobAgent.delete(`/api/docs/${docId}`);
    expect(bobDelete.status).toBe(403);

    await Document.findByIdAndUpdate(docId, { $pull: { sharedWith: bob._id } });

    const bobAfterUnshare = await bobAgent.get(`/api/docs/${docId}`);
    expect(bobAfterUnshare.status).toBe(404);
  });

  it('4. sanitizes HTML on PATCH /api/docs/:id', async () => {
    const createRes = await aliceAgent
      .post('/api/docs')
      .send({ title: 'Sanitization Test' });
    expect(createRes.status).toBe(201);
    const docId = createRes.body.id;

    const patchRes = await aliceAgent
      .patch(`/api/docs/${docId}`)
      .send({ content: '<script>alert(1)</script><h1>Title</h1><p>Safe</p>' });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.content).not.toContain('<script>');
    expect(patchRes.body.content).toBe('<h1>Title</h1><p>Safe</p>');
  });
});
