'use strict';
// Trusted main code only. The delivery ref supplies data, never executable CI.
const fs=require('node:fs/promises');
const path=require('node:path');
const {execFileSync}=require('node:child_process');
const p=require('../protocol.cjs');
function candidateFiles(candidate,tag){
  p.check(/^apps-[A-Za-z0-9._-]{1,90}$/.test(tag||''),'STAGING_TAG');
  p.check(candidate?.schemaVersion===1&&Array.isArray(candidate.entries)&&(candidate.entries.length===2||(candidate.entries.length===1&&candidate.entries[0]?.product==='desktop')),'STAGING_CANDIDATE');
  const files=new Map();const products=new Set();
  for(const entry of candidate.entries){
    p.check(['desktop','server'].includes(entry.product)&&!products.has(entry.product),'STAGING_PRODUCT');products.add(entry.product);
    p.version(entry.version);
    const filename=entry.product==='desktop'?'XRS-Desktop-Setup-'+entry.version+'.zip':'XRS-Server-Setup-'+entry.version+'.exe';
    p.check(entry.filename===filename&&/^[a-f0-9]{64}$/.test(entry.sha256)&&Number.isSafeInteger(entry.size)&&entry.size>0&&entry.size<=500000000,'STAGING_ARTIFACT');
    files.set(filename,entry);
  }
  const transfer=candidate.transfer;
  p.check(transfer&&transfer.ref==='refs/heads/delivery/'+tag&&/^[a-f0-9]{40}$/.test(transfer.commit)&&/^[a-f0-9]{40}$/.test(transfer.rootCommit),'STAGING_TRANSFER');
  return files;
}
function verifyTransfer(candidate,tag,cwd=process.cwd()){
  const files=candidateFiles(candidate,tag),transfer=candidate.transfer;
  const git=(args,options={})=>execFileSync('git',args,{cwd,...options});
  // Inspect raw parent headers: shallow grafts must not hide private history.
  const parents=commit=>git(['cat-file','-p',commit],{encoding:'utf8'}).split('\n\n')[0].split('\n').filter(line=>line.startsWith('parent ')).map(line=>line.slice(7)).join(' ');
  p.check(parents(transfer.rootCommit)===''&&(files.size===1?transfer.commit===transfer.rootCommit:parents(transfer.commit)===transfer.rootCommit),'STAGING_HISTORY');
  const result=new Map();
  for(const commit of new Set([transfer.rootCommit,transfer.commit])){
    const rows=git(['ls-tree','-rz',commit],{encoding:'utf8'}).split('\0').filter(Boolean);
    p.check(rows.length>0&&rows.length<=files.size&&(commit!==transfer.commit||rows.length===files.size),'STAGING_TREE');
    for(const row of rows){
      const match=/^100644 blob [a-f0-9]{40}\t([^\0]+)$/.exec(row);
      p.check(match&&files.has(match[1]),'STAGING_TREE');
      const filename=match[1],entry=files.get(filename);
      p.check(Number(git(['cat-file','-s',commit+':'+filename],{encoding:'utf8'}))===entry.size,'STAGING_SIZE');
      const data=git(['show',commit+':'+filename],{maxBuffer:entry.size+1024});
      p.verifyArtifact(data,{artifact:entry});
      if(commit===transfer.commit)result.set(filename,data);
    }
  }
  return result;
}
async function main(){
  p.check(process.env.GITHUB_ACTIONS==='true'&&process.env.GITHUB_REF==='refs/heads/main'&&process.env.GITHUB_REPOSITORY===p.REPOSITORY,'STAGING_CONTEXT');
  const tag=process.env.RELEASE_TAG;
  p.check(/^apps-[A-Za-z0-9._-]{1,90}$/.test(tag||''),'STAGING_TAG');
  const candidate=JSON.parse(await fs.readFile(path.join('candidates',tag+'.json'),'utf8'));
  const files=candidateFiles(candidate,tag);
  execFileSync('git',['fetch','--no-tags','--depth=2','origin',candidate.transfer.ref],{stdio:'ignore'});
  p.check(execFileSync('git',['rev-parse','FETCH_HEAD'],{encoding:'utf8'}).trim()===candidate.transfer.commit,'STAGING_REF_MOVED');
  const packages=verifyTransfer(candidate,tag);
  const releases=JSON.parse(execFileSync('gh',['api','repos/'+p.REPOSITORY+'/releases?per_page=100'],{encoding:'utf8'}));
  const matches=releases.filter(release=>release.tag_name===tag);
  p.check(matches.length===1&&matches[0].draft===true,'STAGING_IMMUTABLE');
  const release=matches[0];
  p.check(release.assets.every(asset=>files.has(asset.name))&&new Set(release.assets.map(asset=>asset.name)).size===release.assets.length,'STAGING_ASSET_ALLOWLIST');
  await fs.mkdir('delivery',{recursive:true});
  // Audit every exact package before the first Release-asset mutation.
  for(const [filename,data] of packages){
    const file=path.join('delivery',filename);await fs.writeFile(file,data,{flag:'wx'});
    if(filename.endsWith('.zip'))execFileSync(process.platform==='win32'?'python':'python3',['scripts/audit-package.py',file],{stdio:'inherit'});
    else{
      await fs.mkdir('delivery/inspect-server');
      execFileSync('7z',['x','-y','-odelivery/inspect-server',file],{stdio:'ignore'});
      execFileSync(process.platform==='win32'?'python':'python3',['scripts/audit-package.py','delivery/inspect-server'],{stdio:'inherit'});
    }
  }
  for(const entry of candidate.entries){
    const existing=release.assets.find(asset=>asset.name===entry.filename);
    if(existing)p.check(existing.size===entry.size,'STAGING_EXISTING_SIZE');
    else execFileSync('gh',['release','upload',tag,path.join('delivery',entry.filename),'--repo',p.REPOSITORY],{stdio:'inherit'});
    const directory=path.join('delivery','verify-'+entry.product);await fs.mkdir(directory);
    execFileSync('gh',['release','download',tag,'--pattern',entry.filename,'--dir',directory,'--repo',p.REPOSITORY],{stdio:'inherit'});
    p.verifyArtifact(await fs.readFile(path.join(directory,entry.filename)),{artifact:entry});
  }
  console.log('PASS: exact audited installer bytes staged in the draft using this repository’s temporary GITHUB_TOKEN. No channel activated; Sigstore signing remains a separate trusted-main operation.');
}
if(require.main===module)main().catch(error=>{const code=error.code||error.message;console.error(typeof code==='string'&&/^[A-Z_]{3,70}$/.test(code)?code:'STAGING_FAILED');process.exitCode=1;});
module.exports={candidateFiles,verifyTransfer};
