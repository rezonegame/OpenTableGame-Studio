"""Accept two approved binaries, verify all six files, preserve the stable URL."""
from pathlib import Path
import hashlib,json,os,subprocess,sys

def require(value,message):
    if not value: raise RuntimeError(message)
def gh(*args):
    return subprocess.check_output(['gh',*args])
def api(path,*args):
    return json.loads(gh('api','repos/'+repo+'/'+path,*args))
def digest(data):return 'sha256:'+hashlib.sha256(data).hexdigest()
def files(r):return {a['name']:a['digest'] for a in r['assets']}
def download(a):
    data=gh('api','repos/'+repo+'/releases/assets/'+str(a['id']),'-H','Accept: application/octet-stream')
    require(len(data)==a['size'] and digest(data)==a['digest'],a['name'])
    return data

repo=os.environ['GITHUB_REPOSITORY']
require(repo=='rezonegame/OpenTableGame-Studio','unexpected repo')
rev=os.environ['GITHUB_SHA']
plan=json.loads(Path('.github/release/distribution.json').read_bytes())
version,build=plan['version'],plan['build']
require(os.environ['CONFIRMATION']==f'{version}+{build}' and build>plan['prior']['build'],'confirm build')
require(os.environ['STUDIO_CHANNEL']==plan['channel']=='stable','channel')
tag='studio-stable'
require(api('git/ref/heads/main')['object']['sha']==rev,'main changed')
previous=api('git/ref/tags/'+tag)['object']['sha']
require(digest(previous.encode())==plan['prior']['tagDigest'],'old tag changed')
prior=api('releases/tags/'+tag)
require(prior['name']=="OpenTableGame Studio {} · build {}".format(plan['prior']['version'],plan['prior']['build']),'old version changed')
exe='Studio-Windows-x64.exe'
web='Studio-Portable.html'
names=['windows-x86_64.otgs',exe,web,'Studio-release.json','Studio-release.sig','windows-x86_64.signed']
page=Path(f'docs/releases/{version}.md')
require(page.read_text().split('## 更新说明')[-1].strip()==Path('RELEASE.md').read_text().strip(),'notes drift')
require(set(plan['files'])=={exe,web},'targets')
if sys.argv[1]=='intake':
    draft=api('releases/'+str(int(os.environ['DRAFT_ID'])))
    require(draft['draft'] and draft['tag_name']=='studio-incoming-'+str(build),'wrong draft')
    require(files(draft)=={k:'sha256:'+v for k,v in plan['files'].items()},'draft digest mismatch')
    Path('payload').mkdir()
    for a in draft['assets']:
        name=a['name']
        (Path('payload')/('windows-x86_64' if name==exe else web)).write_bytes(download(a))
    with open(os.environ['GITHUB_ENV'],'a') as f:print('STUDIO_BUILD='+str(build),file=f)
elif sys.argv[1]=='publish':
    require(set(files(prior))<=set(names),'unrecognized live assets')
    old=Path('backup')
    old.mkdir()
    gh('release','download',tag,'--dir',str(old))
    for a in prior['assets']:
        require(digest((old/a['name']).read_bytes())==a['digest'],'backup verification failed')
    out=Path('delivery')
    out.mkdir()
    for n in names:
        src=Path('payload/windows-x86_64') if n==exe else Path('payload')/web if n==web else Path('publish')/n
        (out/n).write_bytes(src.read_bytes())
    subprocess.run(['node','.github/release/manifest.mjs','verify',str(out)],check=True)
    expected={n:digest((out/n).read_bytes()) for n in names}
    require(all(expected[n]=='sha256:'+h for n,h in plan['files'].items()),'candidate changed')
    title=f'OpenTableGame Studio {version} · build {build}'
    def point(commit):
        api('git/refs/tags/'+tag,'-X','PATCH','-f','sha='+commit,'-F','force=true')
    def edit(name,notes):
        gh('release','edit',tag,'--draft=false','--prerelease=false','--latest','--title',name,'--notes-file',str(notes))
    try:
        for n in names:gh('release','upload',tag,str(out/n),'--clobber')
        require(files(api('releases/tags/'+tag))==expected,'published hash mismatch')
        point(rev)
        edit(title,page)
        live=api('releases/latest')
        require(live['name']==title and files(live)==expected and live['tag_name']==tag,'release mismatch')
        require(api('git/ref/tags/'+tag)['object']['sha']==rev,'tag mismatch')
        print(title,'six files verified')
    except Exception:
        print('Restoring previous distribution',flush=True)
        for n in names:
            if (old/n).exists():gh('release','upload',tag,str(old/n),'--clobber')
            elif n in files(api('releases/tags/'+tag)):gh('release','delete-asset',tag,n,'--yes')
        point(previous)
        (old/'notes.md').write_text(prior['body'])
        edit(prior['name'],old/'notes.md')
        require(files(api('releases/tags/'+tag))==files(prior),'verify rollback')
        raise
else:raise ValueError('mode')
