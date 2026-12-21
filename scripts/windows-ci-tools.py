"""Prepare official portable CI tools without changing Windows security policy."""
import hashlib,json,os,pathlib,re,urllib.request,zipfile,io,sys
assert sys.version_info[:2]==(3,12), 'Python 3.12 is required on the XRS runner'
print('Using installed Python',sys.version.split()[0],flush=True)
root=pathlib.Path(os.environ['RUNNER_TOOL_CACHE'])/'xrs-ci-tools'
paths=[pathlib.Path(os.environ['ProgramFiles'])/'Git/bin',pathlib.Path(sys.executable).parent]
tools=[('PowerShell/PowerShell','v7.7.1','PowerShell-7.7.1-win-x64.zip',115465936,'8f4c3878c8da9a5a599c23294fd585ab3c4269a4ec140cf18b7904cdca132a48','powershell','pwsh.exe'),
       ('cli/cli','v2.108.0','gh_2.108.0_windows_amd64.zip',15420133,'fbf16c540c4c167fd0b55da15e52cd62ee47a36bdb54e3092583699eff301ef7','github','bin/gh.exe')]
for repo,tag,name,size,sha,folder,exe in tools:
 # Pin the official release reviewed during runner migration. Cached jobs need no API call.
 release={'tag_name':tag}
 asset={'size':size,'browser_download_url':'https://github.com/'+repo+'/releases/download/'+tag+'/'+name}
 digest='sha256:'+sha
 print('Preparing',repo,tag,flush=True)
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

# Subsequent steps inherit the short runner-owned temp path, including PS 5.1 tests.
with open(os.environ['GITHUB_ENV'],'a',encoding='utf-8') as output:
 for key in ['TEMP','TMP']:output.write(key+'='+os.environ['RUNNER_TEMP']+'\n')
