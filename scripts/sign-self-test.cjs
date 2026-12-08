const fs=require('node:fs/promises');const {sign}=require('sigstore');const p=require('../protocol.cjs');
async function main(){
  p.check(process.env.GITHUB_ACTIONS==='true'&&process.env.GITHUB_REF==='refs/heads/main'&&process.env.GITHUB_REPOSITORY===p.REPOSITORY,'SIGNER_CONTEXT');
  const payload={type:'xrs-signature-acceptance',schemaVersion:1,repository:p.REPOSITORY,runId:process.env.GITHUB_RUN_ID,message:'Synthetic signature verification only. This is not an application update manifest.'};
  const bundle=await sign(p.bytes(payload),{timeout:20000,retry:2});
  p.verifySignature(p.bytes(payload),bundle);
  let rejected=false;try{p.verifySignature(p.bytes({...payload,message:'tampered'}),bundle);}catch{rejected=true;}p.check(rejected,'SIGNATURE_TAMPER_ACCEPTED');
  await fs.mkdir('out',{recursive:true});await fs.writeFile('out/signature-acceptance.json',JSON.stringify({payload,bundle},null,2)+'\n');
  console.log('PASS real GitHub OIDC signature, pinned Fulcio/Rekor/CT verification and exact publisher identity. Tampered payload rejected. No application channel was published.');
}
main().catch(e=>{const code=e.code||e.message;console.error(typeof code==='string'&&/^[A-Z_]{3,70}$/.test(code)?code:'SIGNATURE_ACCEPTANCE_FAILED');process.exitCode=1;});
