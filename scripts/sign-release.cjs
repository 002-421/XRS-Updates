'use strict';
const fs=require('node:fs/promises');const path=require('node:path');const {execFileSync}=require('node:child_process');
const {sign}=require('sigstore');const p=require('../protocol.cjs');
async function main(){
  p.check(process.env.GITHUB_ACTIONS==='true'&&process.env.GITHUB_REPOSITORY===p.REPOSITORY&&process.env.GITHUB_REF==='refs/heads/main','PUBLICATION_IDENTITY');
  const tag=process.env.RELEASE_TAG;p.check(/^apps-[A-Za-z0-9._-]{1,90}$/.test(tag||''),'PUBLICATION_TAG');
  const candidate=JSON.parse(await fs.readFile(path.join('candidates',tag+'.json'),'utf8'));
  p.check(candidate.schemaVersion===1&&Array.isArray(candidate.entries)&&candidate.entries.length>0&&candidate.entries.length<=2,'PUBLICATION_CANDIDATE');
  // The by-tag endpoint excludes unpublished drafts. Enumerate the repository's
  // authenticated releases and require exactly one matching unpublished draft.
  const releases=JSON.parse(execFileSync('gh',['api','repos/'+p.REPOSITORY+'/releases?per_page=100'],{encoding:'utf8'}));
  const matches=releases.filter(release=>release.tag_name===tag);
  p.check(matches.length===1&&matches[0].draft===true,'PUBLICATION_IMMUTABLE');
  const release=matches[0];
  const expected=candidate.entries.map(e=>e.filename).sort();
  p.check(JSON.stringify(release.assets.map(a=>a.name).sort())===JSON.stringify(expected),'PUBLICATION_ASSET_ALLOWLIST');
  await fs.mkdir('delivery',{recursive:true});
  execFileSync('gh',['release','download',tag,'--repo',p.REPOSITORY,'--dir','delivery'],{stdio:'inherit'});
  const sums=[];
  for(const entry of candidate.entries){
    p.check(['desktop','server'].includes(entry.product)&&['stable','prerelease'].includes(entry.channel),'PUBLICATION_PRODUCT');
    const data=await fs.readFile(path.join('delivery',entry.filename));
    const manifest={schemaVersion:1,type:'xrs-application-update',product:entry.product,channel:entry.channel,version:entry.version,minimumVersion:entry.minimumVersion,sequence:entry.sequence,platform:'win32-x64',sharedCore:entry.sharedCore,dataSchema:1,serverApi:3,databaseSchema:3,publishedAt:new Date().toISOString(),expiresAt:new Date(Date.now()+60*86400000).toISOString(),notes:entry.notes,artifact:{url:'https://github.com/'+p.REPOSITORY+'/releases/download/'+tag+'/'+entry.filename,sha256:entry.sha256,size:entry.size},rollback:{version:entry.previousVersion,localPrevious:true,dataSchema:1,databaseSchema:3}};
    p.validateManifest(manifest);p.verifyArtifact(data,manifest);
    p.check(path.basename(new URL(manifest.artifact.url).pathname)===entry.filename,'PUBLICATION_FILENAME');
    p.check(/^[a-f0-9]{40}$/.test(entry.sourceCommit)&&Number.isSafeInteger(entry.windowsRun)&&entry.windowsRun>0,'PUBLICATION_PROVENANCE');
    if(entry.product==='desktop'){
      // The exact archive is inspected, not merely its claimed extension.
      execFileSync(process.platform==='win32'?'python':'python3',['scripts/audit-package.py',path.join('delivery',entry.filename)],{stdio:'inherit'});
    }else{
      const directory=path.join('delivery','inspect-server');await fs.mkdir(directory,{recursive:true});
      execFileSync('7z',['x','-y','-o'+directory,path.join('delivery',entry.filename)],{stdio:'ignore'});
      execFileSync(process.platform==='win32'?'python':'python3',['scripts/audit-package.py',directory],{stdio:'inherit'});
    }
    const bundle=await sign(p.bytes(manifest),{timeout:20000,retry:2});
    const envelope={manifest,bundle};p.verifyEnvelope(envelope,{product:entry.product,channel:entry.channel});
    // Authenticating altered bytes must fail in the same real signing job.
    let rejected=false;try{p.verifyEnvelope({...envelope,manifest:{...manifest,notes:manifest.notes+' altered'}});}catch{rejected=true;}p.check(rejected,'SIGNATURE_TAMPER_ACCEPTED');
    const filename=entry.product+'-'+entry.channel+'.json';await fs.writeFile(path.join('delivery',filename),JSON.stringify(envelope,null,2)+'\n');
    sums.push(entry.sha256+'  '+entry.filename);
    execFileSync('gh',['release','upload',tag,path.join('delivery',filename),'--repo',p.REPOSITORY],{stdio:'inherit'});
  }
  await fs.writeFile('delivery/SHA256SUMS.txt',sums.join('\n')+'\n');
  execFileSync('gh',['release','upload',tag,'delivery/SHA256SUMS.txt','--repo',p.REPOSITORY],{stdio:'inherit'});
  execFileSync('gh',['release','edit',tag,'--repo',p.REPOSITORY,'--draft=false','--prerelease','--latest=false'],{stdio:'inherit'});
  // Anonymous HTTPS verifies every actual artifact before a channel PR is made.
  const {download}=require('../client.cjs');
  for(const entry of candidate.entries){const envelope=JSON.parse(await fs.readFile(path.join('delivery',entry.product+'-'+entry.channel+'.json'),'utf8'));p.verifyArtifact(await download(envelope.manifest.artifact.url,entry.size),envelope.manifest);}
  console.log('Published signed packages. Activate channels only through a separately checked PR.');
}
main().catch(e=>{const code=e.code||e.message;console.error(typeof code==='string'&&/^[A-Z_]{3,70}$/.test(code)?code:'SIGNING_OR_PUBLICATION_FAILED');process.exitCode=1;});
