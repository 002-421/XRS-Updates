const fs=require('node:fs/promises');const p=require('../protocol.cjs');const {download}=require('../client.cjs');
async function main(){let files;try{files=await fs.readdir('channels');}catch(e){if(e.code==='ENOENT')return;throw e;}
for(const name of files){p.check(/^(desktop|server)-(stable|prerelease)\.json$/.test(name),'CHANNEL_FILENAME');const [product,channel]=name.replace('.json','').split('-');const envelope=JSON.parse(await fs.readFile('channels/'+name,'utf8'));const manifest=p.verifyEnvelope(envelope,{product,channel});p.verifyArtifact(await download(manifest.artifact.url,manifest.artifact.size),manifest);console.log('PASS signed, unexpired, anonymously available channel:',name);}}
main().catch(e=>{console.error(e.code||e.message);process.exitCode=1;});
