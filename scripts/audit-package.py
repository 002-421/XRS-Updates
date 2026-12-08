"""Reject application source trees, profiles and secret material before PUBLIC publication."""
import pathlib,re,sys,zipfile
target=pathlib.Path(sys.argv[1])
forbidden=re.compile(r'(^|/)(\.git|\.env|profiles?|userdata|patient-data|test-output)(/|$)|\.(ts|tsx|map|pfx|p12|dpapi|xrsproposal|docx|pdf)$|(^|/)xrs-test-mode\.json$',re.I)
def inspect(name,data):
    name=name.replace('\\','/')
    if forbidden.search(name) or name.endswith('shared-core.zip'):
        raise SystemExit('PUBLIC_PACKAGE_FORBIDDEN_PATH: original sources, test-mode markers or user data are forbidden')
    if re.search(rb'-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----\r?\n[A-Za-z0-9+/=\r\n]{100,}\r?\n-----END',data):
        raise SystemExit('PUBLIC_PACKAGE_PRIVATE_KEY: publication forbidden')
if target.is_dir():
    files=list(f for f in target.rglob('*') if f.is_file())
    if not files:raise SystemExit('Empty extracted installer')
    for file in files:inspect(file.relative_to(target).as_posix(),file.read_bytes())
else:
    with zipfile.ZipFile(target) as archive:
        for item in archive.infolist():
            if '..' in pathlib.PurePosixPath(item.filename).parts:raise SystemExit('Unsafe archive path')
            inspect(item.filename,archive.read(item))
print('PUBLIC PACKAGE AUDIT PASS: no original TypeScript, source maps, profiles, medical documents or private keys')
