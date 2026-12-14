const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {execFileSync}=require('node:child_process');
const p=require('../protocol.cjs'),{verifyTransfer}=require('../scripts/stage-release.cjs');
const tag='apps-synthetic-staging';
function fixture(t,{hiddenSource=false,privateAncestor=false}={}){
  const cwd=fs.mkdtempSync(path.join(os.tmpdir(),'xrs-transfer-test-'));t.after(()=>fs.rmSync(cwd,{recursive:true,force:true}));
  const git=(...args)=>execFileSync('git',args,{cwd,encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
  git('init');git('config','user.name','Synthetic Test');git('config','user.email','test@example.invalid');
  const save=message=>{git('add','-A');git('commit','-m',message);return git('rev-parse','HEAD');};
  if(privateAncestor){fs.writeFileSync(path.join(cwd,'private-source.ts'),'synthetic forbidden history');save('private predecessor');fs.unlinkSync(path.join(cwd,'private-source.ts'));}
  const entries=[['desktop','0.5.3','XRS-Desktop-Setup-0.5.3.zip'],['server','0.3.3','XRS-Server-Setup-0.3.3.exe']].map(([product,version,filename])=>{const bytes=Buffer.from('SYNTHETIC APPROVED '+product);return {product,version,filename,size:bytes.length,sha256:p.digest(bytes),bytes};});
  fs.writeFileSync(path.join(cwd,entries[0].filename),entries[0].bytes);
  if(hiddenSource)fs.writeFileSync(path.join(cwd,'source.ts'),'synthetic forbidden source');
  const rootCommit=save('approved first package');
  if(hiddenSource)fs.unlinkSync(path.join(cwd,'source.ts'));
  fs.writeFileSync(path.join(cwd,entries[1].filename),entries[1].bytes);
  const commit=save('approved second package');
  return {cwd,git,save,candidate:{schemaVersion:1,entries:entries.map(({bytes,...entry})=>entry),transfer:{ref:'refs/heads/delivery/'+tag,rootCommit,commit}}};
}
test('verified two-package orphan transfer returns the exact approved bytes',t=>{const f=fixture(t);const packages=verifyTransfer(f.candidate,tag,f.cwd);assert.equal(packages.size,2);for(const entry of f.candidate.entries)assert.equal(p.digest(packages.get(entry.filename)),entry.sha256);});
test('a clean final tree cannot hide source files in transfer history',t=>{const f=fixture(t,{hiddenSource:true});assert.throws(()=>verifyTransfer(f.candidate,tag,f.cwd),/STAGING_TREE/);});
test('package substitution and symlinks are rejected before upload',t=>{const f=fixture(t);const changed=structuredClone(f.candidate);changed.entries[1].sha256='a'.repeat(64);assert.throws(()=>verifyTransfer(changed,tag,f.cwd),/UPDATE_PACKAGE_HASH/);const file=path.join(f.cwd,f.candidate.entries[1].filename);fs.unlinkSync(file);fs.symlinkSync(f.candidate.entries[0].filename,file);f.git('add','-A');f.git('commit','--amend','--no-edit');f.candidate.transfer.commit=f.git('rev-parse','HEAD');assert.throws(()=>verifyTransfer(f.candidate,tag,f.cwd),/STAGING_TREE/);});
test('a shallow boundary cannot disguise private ancestors as an orphan root',t=>{const f=fixture(t,{privateAncestor:true});fs.writeFileSync(path.join(f.cwd,'.git','shallow'),f.candidate.transfer.rootCommit+'\n');assert.throws(()=>verifyTransfer(f.candidate,tag,f.cwd),/STAGING_HISTORY/);});
test('Desktop-only transfer requires exactly one orphan with only the reviewed ZIP',t=>{
  for(const options of [{},{hiddenSource:true},{privateAncestor:true}]){
    const f=fixture(t,options),single=f.candidate;
    single.entries=single.entries.slice(0,1);
    assert.throws(()=>verifyTransfer(single,tag,f.cwd),/STAGING_HISTORY/);
    single.transfer.commit=single.transfer.rootCommit;
    if(options.hiddenSource||options.privateAncestor)assert.throws(()=>verifyTransfer(single,tag,f.cwd),/STAGING_TREE|STAGING_HISTORY/);
    else{
      const data=verifyTransfer(single,tag,f.cwd),[entry]=single.entries;
      assert.equal(data.size,1);assert.equal(p.digest(data.get(entry.filename)),entry.sha256);
      entry.sha256='b'.repeat(64);assert.throws(()=>verifyTransfer(single,tag,f.cwd),/UPDATE_PACKAGE_HASH/);
    }
  }
});
