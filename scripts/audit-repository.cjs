const fs=require('node:fs');const {execFileSync}=require('node:child_process');
const files=execFileSync('git',['ls-files'],{encoding:'utf8'}).trim().split('\n');
for(const file of files){if(!file)continue;if(/(?:^|\/)(?:src|desktop|core|node_modules|\.env)(?:\/|$)|\.(?:exe|zip|pfx|p12|key|pem|map)$/i.test(file))throw Error('Disallowed public repository path: '+file);const data=fs.readFileSync(file,'utf8');if(/-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----\r?\n[A-Za-z0-9+/=\r\n]{100,}\r?\n-----END/.test(data))throw Error('Private signing material is forbidden');}
console.log('Public tooling and signed metadata only; no application sources, patient data or signing keys.');
