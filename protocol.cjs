'use strict';
// Public updater protocol. No private application code or signing key belongs here.
const {createHash}=require('node:crypto');
const {Verifier,toTrustMaterial,toSignedEntity}=require('@sigstore/verify');
const {bundleFromJSON}=require('@sigstore/bundle');
const {TrustedRoot}=require('@sigstore/protobuf-specs');
const trustedRoot=require('./trusted-root.json');
const REPOSITORY='002-421/XRS-Updates';
const IDENTITY='https://github.com/'+REPOSITORY+'/.github/workflows/sign-release.yml@refs/heads/main';
const CHANNEL_BASE='https://raw.githubusercontent.com/'+REPOSITORY+'/main/channels/';
const ISSUER='https://token.actions.githubusercontent.com';
function fail(code){throw Object.assign(new Error(code),{code});}
function check(value,code){if(!value)fail(code);}
function canonical(value){
  if(Array.isArray(value))return '['+value.map(canonical).join(',')+']';
  if(value&&typeof value==='object')return '{'+Object.keys(value).sort().map(k=>JSON.stringify(k)+':'+canonical(value[k])).join(',')+'}';
  return JSON.stringify(value);
}
const bytes=value=>Buffer.from(canonical(value),'utf8');
const digest=value=>createHash('sha256').update(value).digest('hex');
function version(value){check(typeof value==='string'&&/^\d{1,5}\.\d{1,5}\.\d{1,5}$/.test(value),'UPDATE_VERSION');return value.split('.').map(Number);}
function compare(a,b){const x=version(a),y=version(b);for(let i=0;i<3;i++)if(x[i]!==y[i])return x[i]-y[i];return 0;}
function artifactUrl(value,product,revision){
  let url;try{url=new URL(value);}catch{fail('UPDATE_ARTIFACT_URL');}
  check(url.protocol==='https:'&&url.hostname==='github.com'&&!url.username&&!url.password&&!url.search&&!url.hash,'UPDATE_ARTIFACT_URL');
  const file=product==='desktop'?'XRS-Desktop-Setup-'+revision+'.zip':'XRS-Server-Setup-'+revision+'.exe';
  check(new RegExp('^/002-421/XRS-Updates/releases/download/[A-Za-z0-9._-]{1,100}/'+file.replaceAll('.','\\.')+'$').test(url.pathname),'UPDATE_ARTIFACT_URL');
  return url.href;
}
function validateManifest(m,{product,channel,currentVersion,now=Date.now(),allowExpired=false}={}){
  check(m&&typeof m==='object'&&!Array.isArray(m)&&m.schemaVersion===1&&m.type==='xrs-application-update','UPDATE_SCHEMA');
  check(['desktop','server'].includes(m.product)&&['stable','prerelease'].includes(m.channel),'UPDATE_CHANNEL');
  if(product)check(product===m.product,'UPDATE_PRODUCT');if(channel)check(channel===m.channel,'UPDATE_CHANNEL');
  version(m.version);version(m.minimumVersion);
  check(Number.isSafeInteger(m.sequence)&&m.sequence>0,'UPDATE_SEQUENCE');
  check(m.platform==='win32-x64'&&version(m.sharedCore)[0]===1&&m.dataSchema===1&&m.serverApi===3&&m.databaseSchema===3,'UPDATE_COMPATIBILITY');
  const published=Date.parse(m.publishedAt),expires=Date.parse(m.expiresAt);
  check(Number.isFinite(published)&&Number.isFinite(expires)&&published<=now+300000&&expires>published&&expires-published<=90*86400000,'UPDATE_DATE');
  if(!allowExpired)check(expires>now,'UPDATE_EXPIRED');
  check(typeof m.notes==='string'&&m.notes.length<=20000,'UPDATE_NOTES');
  check(m.artifact&&/^[a-f0-9]{64}$/.test(m.artifact.sha256)&&Number.isSafeInteger(m.artifact.size)&&m.artifact.size>0&&m.artifact.size<=500000000,'UPDATE_ARTIFACT');
  artifactUrl(m.artifact.url,m.product,m.version);
  check(m.rollback&&m.rollback.localPrevious===true&&m.rollback.dataSchema===1&&m.rollback.databaseSchema===3,'UPDATE_ROLLBACK');
  version(m.rollback.version);check(compare(m.rollback.version,m.version)<0,'UPDATE_ROLLBACK');
  if(currentVersion){version(currentVersion);check(compare(currentVersion,m.minimumVersion)>=0,'UPDATE_MINIMUM_VERSION');}
  return m;
}
function exact(value){return '^'+value.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'$';}
function verifySignature(payload,bundle){
  try{
    const entity=toSignedEntity(bundleFromJSON(bundle),payload);
    // Both inclusion proofs and SCTs are mandatory; no online trust discovery,
    // public-key-only signatures, or caller-selected identity is accepted.
    check(entity.key.$case==='certificate','UPDATE_SIGNATURE');
    return new Verifier(toTrustMaterial(TrustedRoot.fromJSON(trustedRoot)),{ctlogThreshold:1,tlogThreshold:1,timestampThreshold:1}).verify(entity,{
      subjectAlternativeName:exact(IDENTITY),extensions:{issuer:ISSUER}
    });
  }catch{fail('UPDATE_SIGNATURE');}
}
function verifyEnvelope(envelope,options={}){
  check(envelope&&envelope.manifest&&envelope.bundle,'UPDATE_SIGNATURE');
  verifySignature(bytes(envelope.manifest),envelope.bundle);
  return validateManifest(envelope.manifest,options);
}
function verifyArtifact(data,manifest){check(data.length===manifest.artifact.size&&digest(data)===manifest.artifact.sha256,'UPDATE_PACKAGE_HASH');return true;}
function receipt(manifest,previous){
  const hash=digest(bytes(manifest));
  if(previous){
    check(previous.product===manifest.product&&previous.channel===manifest.channel,'UPDATE_RECEIPT');
    check(manifest.sequence>=previous.sequence,'UPDATE_REPLAY');
    check(manifest.sequence!==previous.sequence||hash===previous.manifestSha256,'UPDATE_EQUIVOCATION');
    check(compare(manifest.version,previous.version)>=0,'UPDATE_DOWNGRADE');
  }
  return {product:manifest.product,channel:manifest.channel,sequence:manifest.sequence,version:manifest.version,manifestSha256:hash};
}
function channelUrl(product,channel){check(['desktop','server'].includes(product)&&['stable','prerelease'].includes(channel),'UPDATE_CHANNEL');// 0.5.6 and earlier can only verify the Core 1.0.0 bridge.
  const suffix=product==='desktop'&&channel==='stable'?'-v2':'';
  return CHANNEL_BASE+product+'-'+channel+suffix+'.json';}
module.exports={REPOSITORY,IDENTITY,ISSUER,CHANNEL_BASE,bytes,canonical,digest,version,compare,artifactUrl,validateManifest,verifySignature,verifyEnvelope,verifyArtifact,receipt,channelUrl,check,fail};
