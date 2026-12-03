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
let carol;
let aliceAgent;
let bobAgent;
let carolAgent;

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
  carol = await User.create({
    email: 'carol@ajaia.test',
    name: 'Carol Diaz',
    passwordHash,
  });

  aliceAgent = request.agent(app);
  bobAgent = request.agent(app);
  carolAgent = request.agent(app);

  const aliceLogin = await aliceAgent
    .post('/api/auth/login')
    .send({ email: alice.email, password });
  expect(aliceLogin.status).toBe(200);

  const bobLogin = await bobAgent
    .post('/api/auth/login')
    .send({ email: bob.email, password });
  expect(bobLogin.status).toBe(200);

  const carolLogin = await carolAgent
    .post('/api/auth/login')
    .send({ email: carol.email, password });
  expect(carolLogin.status).toBe(200);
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

  it('6. enforces viewer vs editor role-based sharing permissions', async () => {
    const createRes = await aliceAgent
      .post('/api/docs')
      .send({ title: 'Role Spec' });
    expect(createRes.status).toBe(201);
    const docId = createRes.body.id;

    const shareViewer = await aliceAgent
      .post(`/api/docs/${docId}/share`)
      .send({ email: carol.email, role: 'viewer' });
    expect(shareViewer.status).toBe(200);
    expect(shareViewer.body.sharedWith).toHaveLength(1);
    expect(shareViewer.body.sharedWith[0]).toMatchObject({
      email: carol.email,
      role: 'viewer',
    });

    const carolGet = await carolAgent.get(`/api/docs/${docId}`);
    expect(carolGet.status).toBe(200);
    expect(carolGet.body.role).toBe('viewer');
    expect(carolGet.body.canEdit).toBe(false);
    expect(carolGet.body.canComment).toBe(false);
    expect(carolGet.body.isOwner).toBe(false);

    const carolList = await carolAgent.get('/api/docs');
    expect(carolList.status).toBe(200);
    expect(carolList.body.shared).toHaveLength(1);
    expect(carolList.body.shared[0].role).toBe('viewer');

    const carolPatchBlocked = await carolAgent
      .patch(`/api/docs/${docId}`)
      .send({ content: '<p>Unauthorized viewer edit</p>' });
    expect(carolPatchBlocked.status).toBe(403);

    const carolCommentBlocked = await carolAgent
      .post(`/api/docs/${docId}/comments`)
      .send({ type: 'comment', body: 'Viewer cannot comment' });
    expect(carolCommentBlocked.status).toBe(403);

    const upgradeCommenter = await aliceAgent
      .post(`/api/docs/${docId}/share`)
      .send({ email: carol.email, role: 'commenter' });
    expect(upgradeCommenter.status).toBe(200);
    expect(upgradeCommenter.body.sharedWith[0].role).toBe('commenter');

    const carolCommenterGet = await carolAgent.get(`/api/docs/${docId}`);
    expect(carolCommenterGet.status).toBe(200);
    expect(carolCommenterGet.body.role).toBe('commenter');
    expect(carolCommenterGet.body.canEdit).toBe(false);
    expect(carolCommenterGet.body.canComment).toBe(true);

    const commenterPatchBlocked = await carolAgent
      .patch(`/api/docs/${docId}`)
      .send({ content: '<p>Commenter cannot edit directly</p>' });
    expect(commenterPatchBlocked.status).toBe(403);

    const carolShareBlocked = await carolAgent
      .post(`/api/docs/${docId}/share`)
      .send({ email: bob.email });
    expect(carolShareBlocked.status).toBe(403);

    const carolDeleteBlocked = await carolAgent.delete(`/api/docs/${docId}`);
    expect(carolDeleteBlocked.status).toBe(403);

    const upgradeEditor = await aliceAgent
      .post(`/api/docs/${docId}/share`)
      .send({ email: carol.email, role: 'editor' });
    expect(upgradeEditor.status).toBe(200);
    expect(upgradeEditor.body.sharedWith).toHaveLength(1);
    expect(upgradeEditor.body.sharedWith[0].role).toBe('editor');

    const carolPatchAllowed = await carolAgent
      .patch(`/api/docs/${docId}`)
      .send({ content: '<p>Editor edit succeeded</p>' });
    expect(carolPatchAllowed.status).toBe(200);
    expect(carolPatchAllowed.body.canEdit).toBe(true);
    expect(carolPatchAllowed.body.content).toBe('<p>Editor edit succeeded</p>');

    const downgradeViewer = await aliceAgent
      .post(`/api/docs/${docId}/share`)
      .send({ email: carol.email, role: 'viewer' });
    expect(downgradeViewer.status).toBe(200);
    expect(downgradeViewer.body.sharedWith[0].role).toBe('viewer');

    const carolPatchAfterDowngrade = await carolAgent
      .patch(`/api/docs/${docId}`)
      .send({ content: '<p>Blocked again</p>' });
    expect(carolPatchAfterDowngrade.status).toBe(403);
  });

  it('7. detects concurrent edits with expectedUpdatedAt (409) and allows force overwrite', async () => {
    const createRes = await aliceAgent
      .post('/api/docs')
      .send({ title: 'Concurrency Doc' });
    expect(createRes.status).toBe(201);
    const docId = createRes.body.id;

    const shareRes = await aliceAgent
      .post(`/api/docs/${docId}/share`)
      .send({ email: bob.email, role: 'editor' });
    expect(shareRes.status).toBe(200);
    const staleUpdatedAt = shareRes.body.updatedAt;

    // Bob saves a valid update matching expectedUpdatedAt
    const bobSave = await bobAgent
      .patch(`/api/docs/${docId}`)
      .send({ content: '<p>Bob version</p>', expectedUpdatedAt: staleUpdatedAt });
    expect(bobSave.status).toBe(200);
    expect(bobSave.body.updatedAt).not.toBe(staleUpdatedAt);

    // Alice tries to save using her stale timestamp -> 409 Conflict
    const aliceStaleSave = await aliceAgent
      .patch(`/api/docs/${docId}`)
      .send({ content: '<p>Alice stale version</p>', expectedUpdatedAt: staleUpdatedAt });
    expect(aliceStaleSave.status).toBe(409);

    // Verify Bob's content was NOT overwritten
    const afterConflict = await aliceAgent.get(`/api/docs/${docId}`);
    expect(afterConflict.status).toBe(200);
    expect(afterConflict.body.content).toBe('<p>Bob version</p>');

    // Alice force-overwrites by omitting expectedUpdatedAt
    const aliceForceSave = await aliceAgent
      .patch(`/api/docs/${docId}`)
      .send({ content: '<p>Alice intentional overwrite</p>' });
    expect(aliceForceSave.status).toBe(200);
    expect(aliceForceSave.body.content).toBe('<p>Alice intentional overwrite</p>');
  });

  it('8. exports document to clean Markdown and blocks unauthorized access', async () => {
    const createRes = await aliceAgent
      .post('/api/docs')
      .send({ title: 'Release Notes' });
    const docId = createRes.body.id;

    await aliceAgent.patch(`/api/docs/${docId}`).send({
      content:
        '<h2>Highlights</h2><p><strong>Fast</strong>, <em>clean</em>, <u>clear</u>.</p><ul><li><p>Item one</p></li><li><p>Item two</p></li></ul>',
    });

    const exportRes = await aliceAgent.get(`/api/docs/${docId}/export?format=md`);
    expect(exportRes.status).toBe(200);
    expect(exportRes.headers['content-type']).toContain('text/markdown');
    expect(exportRes.headers['content-disposition']).toContain('release-notes.md');
    expect(exportRes.text).toContain('# Release Notes');
    expect(exportRes.text).toContain('## Highlights');
    expect(exportRes.text).toContain('**Fast**, *clean*, <u>clear</u>.');
    expect(exportRes.text).toContain('- Item one\n- Item two');

    const bobDenied = await bobAgent.get(`/api/docs/${docId}/export?format=md`);
    expect(bobDenied.status).toBe(404);

    const badFormat = await aliceAgent.get(`/api/docs/${docId}/export?format=txt`);
    expect(badFormat.status).toBe(400);
  });

  it('9. saves and restores document version snapshots and blocks viewer restore', async () => {
    const createRes = await aliceAgent
      .post('/api/docs')
      .send({ title: 'Versioned Spec' });
    const docId = createRes.body.id;

    await aliceAgent.patch(`/api/docs/${docId}`).send({
      content: '<p>Version One Content</p>',
    });
    const snapRes = await aliceAgent
      .post(`/api/docs/${docId}/versions`)
      .send({ label: 'Milestone v1' });
    expect(snapRes.status).toBe(201);
    const v1Id = snapRes.body.versions[0].id;
    expect(snapRes.body.versions[0].label).toBe('Milestone v1');

    await aliceAgent.patch(`/api/docs/${docId}`).send({
      title: 'Versioned Spec v2',
      content: '<p>Version Two Content</p>',
    });

    await aliceAgent
      .post(`/api/docs/${docId}/share`)
      .send({ email: carol.email, role: 'viewer' });
    const viewerRestore = await carolAgent.post(`/api/docs/${docId}/versions/${v1Id}/restore`);
    expect(viewerRestore.status).toBe(403);

    const restored = await aliceAgent.post(`/api/docs/${docId}/versions/${v1Id}/restore`);
    expect(restored.status).toBe(200);
    expect(restored.body.title).toBe('Versioned Spec');
    expect(restored.body.content).toBe('<p>Version One Content</p>');

    const listVersions = await aliceAgent.get(`/api/docs/${docId}/versions`);
    expect(listVersions.status).toBe(200);
    expect(listVersions.body.versions.some((v) => v.label === 'Before restore')).toBe(true);
  });

  it('10. supports comments and suggestion mode with accept/resolve/delete rules', async () => {
    const createRes = await aliceAgent
      .post('/api/docs')
      .send({ title: 'Review Draft' });
    const docId = createRes.body.id;
    await aliceAgent.patch(`/api/docs/${docId}`).send({
      content: '<p>Ship on Friday morning.</p>',
    });

    await aliceAgent
      .post(`/api/docs/${docId}/share`)
      .send({ email: carol.email, role: 'viewer' });
    await aliceAgent
      .post(`/api/docs/${docId}/share`)
      .send({ email: bob.email, role: 'editor' });

    // Viewer cannot post comments or suggestions
    const viewerPostBlocked = await carolAgent.post(`/api/docs/${docId}/comments`).send({
      type: 'comment',
      body: 'Viewer comment blocked',
    });
    expect(viewerPostBlocked.status).toBe(403);

    // Upgrade Carol to commenter -> can post comments & suggestions
    await aliceAgent
      .post(`/api/docs/${docId}/share`)
      .send({ email: carol.email, role: 'commenter' });

    const carolSuggestion = await carolAgent.post(`/api/docs/${docId}/comments`).send({
      type: 'suggestion',
      quotedText: 'Friday morning',
      suggestedText: 'Thursday afternoon',
      body: 'Gives QA buffer',
    });
    expect(carolSuggestion.status).toBe(201);
    const suggestionId = carolSuggestion.body.id;

    // Commenter cannot accept their own suggestion
    const commenterAccept = await carolAgent
      .patch(`/api/docs/${docId}/comments/${suggestionId}`)
      .send({ status: 'accepted' });
    expect(commenterAccept.status).toBe(403);

    // Editor cannot delete another user's comment
    const bobDeleteCarol = await bobAgent.delete(`/api/docs/${docId}/comments/${suggestionId}`);
    expect(bobDeleteCarol.status).toBe(403);

    // Editor accepts suggestion -> updates document content cleanly
    const accepted = await bobAgent
      .patch(`/api/docs/${docId}/comments/${suggestionId}`)
      .send({ status: 'accepted' });
    expect(accepted.status).toBe(200);
    expect(accepted.body.comment.status).toBe('accepted');
    expect(accepted.body.doc.content).toBe('<p>Ship on Thursday afternoon.</p>');

    // Commenter can add and delete their own general comment
    const noteRes = await carolAgent.post(`/api/docs/${docId}/comments`).send({
      type: 'comment',
      body: 'Looks great now!',
    });
    expect(noteRes.status).toBe(201);
    const delOwn = await carolAgent.delete(`/api/docs/${docId}/comments/${noteRes.body.id}`);
    expect(delOwn.status).toBe(204);
  });
});
