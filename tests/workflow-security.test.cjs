'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const workflow=name=>fs.readFileSync('.github/workflows/'+name+'.yml','utf8');
test('public CI and delivery use disposable hosted runners and pinned actions',()=>{
 for(const name of ['validate','stage-release','sign-release']){
  const s=workflow(name);
  assert.deepEqual([...s.matchAll(/^\s*runs-on:\s*(.+)$/gm)].map(m=>m[1]),['ubuntu-24.04']);
  assert.doesNotMatch(s,/self-hosted|pull_request_target|workflow_run|repository_dispatch|actions\/(?:cache|download-artifact)/);
  const actions=[...s.matchAll(/^\s*- uses:\s*(.+)$/gm)].map(m=>m[1]);
  assert.ok(actions.length>=2);
  for(const action of actions)assert.match(action,/^actions\/(checkout|setup-node|upload-artifact)@[a-f0-9]{40}$/);
  assert.match(s,/persist-credentials: false/);
  assert.doesNotMatch(s,/\$\{\{\s*secrets\.|cache:\s*npm/);
  assert.match(s,/npm ci --ignore-scripts/);
 }
});
test('pull requests have no write or OIDC permissions and cannot trigger publication',()=>{
 const s=workflow('validate');
 assert.match(s,/on:\n  pull_request:\n  push:\n    branches: \[main\]/);
 assert.match(s,/permissions:\n  contents: read/);
 assert.doesNotMatch(s,/\bwrite\b|id-token|GH_TOKEN|sign-release\.cjs|stage-release\.cjs/);
});
test('publication executes the immutable dispatch revision from trusted main only',()=>{
 for(const name of ['stage-release','sign-release']){
  const s=workflow(name);
  assert.match(s,/on:\n  workflow_dispatch:/);
  assert.doesNotMatch(s,/^  (pull_request|push|workflow_run|pull_request_target):/m);
  assert.ok(s.includes("github.repository == '002-421/XRS-Updates' && github.event_name == 'workflow_dispatch' && github.ref == 'refs/heads/main'"));
  assert.ok(s.includes('ref: ${{ github.sha }}'));
  assert.match(s,/contents: write/);
  assert.equal((s.match(/GH_TOKEN:/g)||[]).length,1);
  const command=name==='stage-release'?'stage-release':'sign-release';
  assert.ok(s.includes('run: node scripts/'+command+'.cjs\n        env:\n          GH_TOKEN: ${{ github.token }}'));
  assert.match(s,/cancel-in-progress: false/);
 }
 assert.doesNotMatch(workflow('stage-release'),/id-token/);
 assert.match(workflow('sign-release'),/id-token: write/);
});
