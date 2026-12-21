"""Prepare official portable CI tools without changing Windows security policy."""
import hashlib,json,os,pathlib,re,urllib.request,zipfile,io
root=pathlib.Path(os.environ['RUNNER_TOOL_CACHE'])/'xrs-ci-tools'
paths=[pathlib.Path(os.environ['ProgramFiles'])/'Git/bin']
for repo,pattern,folder,exe in [('PowerShell/PowerShell',r'PowerShell-[0-9.]+-win-x64.zip','powershell','pwsh.exe'),('cli/cli',r'gh_[0-9.]+_windows_amd64.zip','github','bin/gh.exe')]:
 req=urllib.request.Request('https://api.github.com/repos/'+repo+'/releases/latest',headers={'Accept':'application/vnd.github+json','User-Agent':'XRS-CI'})
 with urllib.request.urlopen(req,timeout=60) as response:release=json.load(response)
 assert not release['draft'] and not release['prerelease']
 asset,=[a for a in release['assets'] if re.fullmatch(pattern,a['name'])]
 assert asset['browser_download_url'].startswith('https://github.com/'+repo+'/releases/download/')
 digest=asset.get('digest','');assert re.fullmatch('sha256:[a-f0-9]{64}',digest), 'Missing official asset SHA-256'
 assert 0<asset['size']<300*1024*1024
 print('Preparing',repo,release['tag_name'],flush=True)
 cache=root/digest[7:];cache.mkdir(parents=True,exist_ok=True)
 package=cache/'tool.zip'
 data=package.read_bytes() if package.exists() else b''
 if hashlib.sha256(data).hexdigest()!=digest[7:]:
  with urllib.request.urlopen(asset['browser_download_url'],timeout=120) as response:data=response.read(asset['size']+1)
 assert len(data)==asset['size'] and hashlib.sha256(data).hexdigest()==digest[7:]
 package.write_bytes(data)
 destination=cache/folder;destination.mkdir(parents=True,exist_ok=True)
 with zipfile.ZipFile(io.BytesIO(data)) as archive:
  assert all(not pathlib.PurePosixPath(n.replace('\\','/')).is_absolute() and '..' not in pathlib.PurePosixPath(n.replace('\\','/')).parts and ':' not in n for n in archive.namelist())
  files=[n for n in archive.namelist() if not n.endswith('/')]
  valid=all((destination/n).is_file() and hashlib.sha256((destination/n).read_bytes()).digest()==hashlib.sha256(archive.read(n)).digest() for n in files)
  if not valid:archive.extractall(destination)
 matches=list(destination.rglob(pathlib.Path(exe).name));assert len(matches)==1
 paths.append(matches[0].parent)
 print(repo,release['tag_name'],digest)
with open(os.environ['GITHUB_PATH'],'a',encoding='utf-8') as output:
 for path in paths:output.write(str(path)+'\n')
