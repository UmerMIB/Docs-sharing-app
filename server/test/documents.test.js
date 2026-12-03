import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { app } from '../src/app.js';
import { User } from '../src/models/User.js';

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

describe('Documents API', () => {
  it('1. rejects unauthenticated GET /api/docs with 401', async () => {
    const res = await request(app).get('/api/docs');
    expect(res.status).toBe(401);
    expect(res.body.error?.message).toBeTruthy();
  });

  it('2. isolates private docs and handles sharing rules via /share', async () => {
    const createRes = await aliceAgent
      .post('/api/docs')
      .send({ title: 'Project Plan' });
    expect(createRes.status).toBe(201);
    expect(createRes.body.title).toBe('Project Plan');
    expect(createRes.body.isOwner).toBe(true);
    const docId = createRes.body.id;

    const bobDenied = await bobAgent.get(`/api/docs/${docId}`);
    expect(bobDenied.status).toBe(404);

    const selfShare = await aliceAgent
      .post(`/api/docs/${docId}/share`)
      .send({ email: alice.email });
    expect(selfShare.status).toBe(400);

    const unknownShare = await aliceAgent
      .post(`/api/docs/${docId}/share`)
      .send({ email: 'missing@ajaia.test' });
    expect(unknownShare.status).toBe(404);

    const shareRes = await aliceAgent
      .post(`/api/docs/${docId}/share`)
      .send({ email: bob.email });
    expect(shareRes.status).toBe(200);
    expect(shareRes.body.sharedWith).toHaveLength(1);
    expect(shareRes.body.sharedWith[0].email).toBe(bob.email);

    const duplicateShare = await aliceAgent
      .post(`/api/docs/${docId}/share`)
      .send({ email: bob.email });
    expect(duplicateShare.status).toBe(200);
    expect(duplicateShare.body.sharedWith).toHaveLength(1);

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

  it('3. prevents editor from sharing/deleting (403) and revokes access on unshare (404)', async () => {
    const createRes = await aliceAgent
      .post('/api/docs')
      .send({ title: 'Shared Draft' });
    expect(createRes.status).toBe(201);
    const docId = createRes.body.id;

    const shareRes = await aliceAgent
      .post(`/api/docs/${docId}/share`)
      .send({ email: bob.email });
    expect(shareRes.status).toBe(200);

    const bobShare = await bobAgent
      .post(`/api/docs/${docId}/share`)
      .send({ email: alice.email });
    expect(bobShare.status).toBe(403);

    const bobUnshare = await bobAgent.delete(`/api/docs/${docId}/share/${bob._id}`);
    expect(bobUnshare.status).toBe(403);

    const bobDelete = await bobAgent.delete(`/api/docs/${docId}`);
    expect(bobDelete.status).toBe(403);

    const aliceUnshare = await aliceAgent.delete(`/api/docs/${docId}/share/${bob._id}`);
    expect(aliceUnshare.status).toBe(200);
    expect(aliceUnshare.body.sharedWith).toEqual([]);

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

  it('5. imports .md and .txt buffers and rejects unsupported extensions', async () => {
    const mdRes = await aliceAgent
      .post('/api/docs/import')
      .attach('file', Buffer.from('# Hello\n\nWorld', 'utf8'), 'notes.md');
    expect(mdRes.status).toBe(201);
    expect(mdRes.body.title).toBe('notes');
    expect(mdRes.body.content).toContain('<h1>Hello</h1>');
    expect(mdRes.body.content).toContain('<p>World</p>');

    const txtRes = await aliceAgent
      .post('/api/docs/import')
      .attach('file', Buffer.from('Line 1\nLine 2 & <tag>\n\nPara 2', 'utf8'), 'plain.txt');
    expect(txtRes.status).toBe(201);
    expect(txtRes.body.title).toBe('plain');
    expect(txtRes.body.content).toBe('<p>Line 1<br />Line 2 &amp; &lt;tag&gt;</p><p>Para 2</p>');

    const exeRes = await aliceAgent
      .post('/api/docs/import')
      .attach('file', Buffer.from('MZ', 'utf8'), 'malware.exe');
    expect(exeRes.status).toBe(400);
    expect(exeRes.body.error?.message).toBeTruthy();
  });
});
