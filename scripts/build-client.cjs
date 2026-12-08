const fs=require('node:fs/promises');const path=require('node:path');const {build}=require('esbuild');
async function main(){await fs.mkdir('out',{recursive:true});for(const name of ['client','protocol'])await build({entryPoints:[name+'.cjs'],bundle:true,platform:'node',format:'cjs',target:'node22',minify:true,sourcemap:false,outfile:path.join('out',name+'-runtime.cjs'),legalComments:'eof'});}
main().catch(e=>{console.error(e.message);process.exitCode=1;});
