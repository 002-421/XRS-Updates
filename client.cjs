'use strict';
const https=require('node:https');
const fs=require('node:fs/promises');
const path=require('node:path');
const {randomUUID}=require('node:crypto');
const p=require('./protocol.cjs');
function download(url,limit,progress=()=>{},redirects=0){
  return new Promise((resolve,reject)=>{
    let target;try{target=new URL(url);}catch{return reject(Error('UPDATE_NETWORK_URL'));}
    if(target.protocol!=='https:'||!['github.com','raw.githubusercontent.com','release-assets.githubusercontent.com','objects.githubusercontent.com'].includes(target.hostname)||target.username||target.password||redirects>5)return reject(Error('UPDATE_NETWORK_URL'));
    const req=https.get(target,{timeout:20000,headers:{'User-Agent':'XRS-Signed-Updater/1','Cache-Control':'no-cache'}},res=>{
      if([301,302,303,307,308].includes(res.statusCode)&&res.headers.location){res.resume();return resolve(download(new URL(res.headers.location,target).href,limit,progress,redirects+1));}
      if(res.statusCode!==200){res.resume();return reject(Object.assign(Error(res.statusCode===404?'UPDATE_NOT_PUBLISHED':'UPDATE_SOURCE_UNAVAILABLE'),{code:res.statusCode===404?'UPDATE_NOT_PUBLISHED':'UPDATE_SOURCE_UNAVAILABLE'}));}
      const expected=Number(res.headers['content-length']||0);let size=0,ended=false;const chunks=[];
      if(expected>limit){res.resume();return reject(Error('UPDATE_SIZE'));}
      res.on('data',chunk=>{size+=chunk.length;if(size>limit)req.destroy(Error('UPDATE_SIZE'));else{chunks.push(chunk);progress({loaded:size,total:expected,percent:expected?Math.min(100,Math.round(size/expected*100)):null});}});
      res.on('error',reject);res.on('end',()=>{ended=true;if(expected&&expected!==size)reject(Error('UPDATE_TRUNCATED'));else resolve(Buffer.concat(chunks));});
      res.on('close',()=>{if(!ended)reject(Error('UPDATE_TRUNCATED'));});
    });req.on('error',reject);req.on('timeout',()=>req.destroy(Error('UPDATE_SOURCE_TIMEOUT')));
  });
}
async function writeAtomic(file,value){await fs.mkdir(path.dirname(file),{recursive:true});const temporary=file+'.'+randomUUID();try{await fs.writeFile(temporary,JSON.stringify(value),{flag:'wx',mode:0o600});await fs.rename(temporary,file);}finally{await fs.rm(temporary,{force:true});}}
async function readReceipt(file){try{return JSON.parse(await fs.readFile(file,'utf8'));}catch(e){if(e.code==='ENOENT')return undefined;throw Error('UPDATE_RECEIPT');}}
async function checkUpdate({product,channel='stable',currentVersion,stateFile,fetchBytes=download}){
  const raw=await fetchBytes(p.channelUrl(product,channel),2000000);let envelope;try{envelope=JSON.parse(raw.toString('utf8'));}catch{throw Error('UPDATE_SCHEMA');}
  const manifest=p.verifyEnvelope(envelope,{product,channel,currentVersion});
  const next=p.receipt(manifest,await readReceipt(stateFile));await writeAtomic(stateFile,next);
  return {envelope,version:manifest.version,url:manifest.artifact.url,sha256:manifest.artifact.sha256,notes:manifest.notes,channel,available:p.compare(manifest.version,currentVersion)>0,currentVersion,signature:'Sigstore: pinned Fulcio/Rekor/CT keys and exact GitHub workflow identity verified'};
}
async function downloadUpdate({envelope,product,channel='stable',currentVersion,stateFile,directory,progress,fetchBytes=download}){
  const manifest=p.verifyEnvelope(envelope,{product,channel,currentVersion});
  p.check(p.compare(manifest.version,currentVersion)>=0,'UPDATE_DOWNGRADE');
  const next=p.receipt(manifest,await readReceipt(stateFile));
  const data=await fetchBytes(manifest.artifact.url,manifest.artifact.size,progress);p.verifyArtifact(data,manifest);
  await fs.mkdir(directory,{recursive:true});const extension=product==='desktop'?'.zip':'.exe';
  const file=path.join(directory,manifest.artifact.sha256+extension);try{await fs.writeFile(file,data,{flag:'wx',mode:0o600});}catch(e){if(e.code!=='EEXIST')throw e;p.verifyArtifact(await fs.readFile(file),manifest);}
  await writeAtomic(stateFile,next);return {file,version:manifest.version,sha256:manifest.artifact.sha256};
}
async function localUpdate({manifestFile,artifactFile,product,currentVersion,stateFile}){
  const stat=await fs.lstat(manifestFile);p.check(stat.isFile()&&!stat.isSymbolicLink()&&stat.size<=2000000,'UPDATE_LOCAL_MANIFEST');
  const envelope=JSON.parse(await fs.readFile(manifestFile,'utf8'));const manifest=p.verifyEnvelope(envelope,{product,currentVersion});
  p.check(p.compare(manifest.version,currentVersion)>=0,'UPDATE_DOWNGRADE');p.receipt(manifest,await readReceipt(stateFile));
  const artifact=artifactFile||path.join(path.dirname(manifestFile),path.basename(new URL(manifest.artifact.url).pathname));
  const info=await fs.lstat(artifact);p.check(info.isFile()&&!info.isSymbolicLink()&&info.size===manifest.artifact.size,'UPDATE_LOCAL_ARTIFACT');p.verifyArtifact(await fs.readFile(artifact),manifest);
  return {envelope,version:manifest.version,sha256:manifest.artifact.sha256,notes:manifest.notes,channel:manifest.channel,available:p.compare(manifest.version,currentVersion)>0,currentVersion,file:artifact,signature:'Sigstore signature and local package verified'};
}
module.exports={download,checkUpdate,downloadUpdate,localUpdate,writeAtomic,readReceipt,verifyEnvelope:p.verifyEnvelope,verifyArtifact:p.verifyArtifact,channelUrl:p.channelUrl};
