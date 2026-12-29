"""Build the portable macOS app with both native runtimes. No Homebrew or npm."""
import argparse, hashlib, io, os, platform, plistlib, shutil, stat, subprocess, sys, tarfile, tempfile
from pathlib import Path
root=Path(__file__).resolve().parents[1]
version='2.0.4'
sha={
 'arm64':('8294b7aa9b03997481c06babf1e8b270c859358f27da57a11509afe537ac381d',
          '1fbcedce981db03dfc92d5cf8d5141950c33cc656402faf923dcbc59bb6375d3'),
 'x64':('d1b5e999db158c62fe8f7267a4476b035d8bd93b1a605bac24a3f0dd166e3316',
        '331757dcbe1b8112a3aa566a54af9c507d205edb7622690ab2aa6b6e3dd0b00c')}
def run(*args):
    subprocess.run([os.fspath(s) for s in args],check=True)
def digest(p):
    h=hashlib.sha256()
    with p.open('rb')as f:
        for block in iter(lambda:f.read(1048576),b''):h.update(block)
    return h.hexdigest()
def fetch(cache,url,want):
    p=cache/url.rsplit('/',1)[1]
    if not p.exists():
        with tempfile.TemporaryDirectory(dir=cache)as tmp:
            f=Path(tmp)/p.name
            run('curl','-q','-fsSL','--retry','3','--proto','=https','--proto-redir','=https','-o',f,url)
            if digest(f)!=want:raise ValueError('Incorrect archive digest: '+p.name)
            os.replace(f,p)
    if digest(p)!=want:raise ValueError('Cached file digest mismatch: '+p.name)
    return p
def unpack(t,name,dest,exe=True):
    member=t.getmember(name)
    # Official library aliases are relative symlinks. Materialise only the referenced ABI names.
    if member.issym():
        if Path(member.linkname).name!=member.linkname:raise ValueError('Invalid alias')
        member=t.getmember(str(Path(name).parent.as_posix())+'/'+member.linkname)
    if not member.isfile():raise ValueError('Not a regular runtime component: '+name)
    with t.extractfile(member)as r,dest.open('wb')as f:shutil.copyfileobj(r,f)
    dest.chmod(0o755 if exe else 0o644)
def runtime(app,cache,arch):
    dest=app/'Runtime'/arch
    dest.mkdir(parents=True)
    node='node-v24.19.0-darwin-'+arch
    f=fetch(cache,'https://nodejs.org/dist/v24.19.0/'+node+'.tar.gz',sha[arch][0])
    with tarfile.open(f,'r:gz')as t:
        unpack(t,node+'/bin/node',dest/'node')
        unpack(t,node+'/LICENSE',dest/'NODE-LICENSE.txt',False)
    f=fetch(cache,'https://github.com/ggml-org/llama.cpp/releases/download/b12948/llama-b12948-bin-macos-'+arch+'.tar.gz',sha[arch][1])
    with tarfile.open(f,'r:gz')as t:
        unpack(t,'llama-b12948/LICENSE',dest/'LLAMA-LICENSE.txt',False)
        libs=['ggml','ggml-base','ggml-blas','ggml-cpu','ggml-rpc','llama','llama-common','mtmd']
        if arch=='arm64':libs.append('ggml-metal')
        for n in ['llama-server','libllama-server-impl.dylib']+['lib'+k+'.1.dylib'for k in libs]:
            unpack(t,'llama-b12948/'+n,dest/n)
    for p in dest.iterdir():
        if p.suffix=='.txt':continue
        with p.open('rb')as f:
            header=f.read(8)
        expected={'arm64':0x100000c,'x64':0x1000007}[arch]
        if header[:4]!=bytes.fromhex('cffaedfe')or int.from_bytes(header[4:8],'little')!=expected:
            raise ValueError('Non-native binary: '+p.name)
def populate(bundle,cache):
    contents=bundle/'Contents'
    app=contents/'Resources'/'App'
    (contents/'MacOS').mkdir(parents=True)
    for sub in ['Standalone','Toolbox','macos','Model']:(app/sub).mkdir(parents=True,exist_ok=True)
    for n in ['Standalone/index.html','Standalone/style.css','Standalone/ui.js','Standalone/server.cjs',
              'macos/models.cjs','macos/weights.json','macos/runtime.cjs','GPU-Search.html',
              'Model/active-lora.txt','Model/LICENSE.txt','Model/BGE-LICENSE.txt','使用说明.md','macos/README.md']:
        shutil.copyfile(root/n,app/n)
    for f in (root/'Toolbox').iterdir():
        if f.is_file()and f.suffix in ('.cjs','.json','.i8'):shutil.copyfile(f,app/'Toolbox'/f.name)
    shutil.copytree(root/'Toolbox/ocr',app/'Toolbox/ocr',ignore=shutil.ignore_patterns('.bin','.DS_Store','*.log'))
    for arch in sha:runtime(app,cache,arch)
    meta=dict(CFBundleName='GPU Study',CFBundleIdentifier='org.gpu-study.offline',CFBundleExecutable='GPU Study',
              CFBundlePackageType='APPL',CFBundleVersion='204',CFBundleShortVersionString=version,CFBundleIconFile='AppIcon',
              LSMinimumSystemVersion='14.0',NSHighResolutionCapable=True,CFBundleDevelopmentRegion='zh-Hans',
              LSArchitecturePriority=['arm64','x86_64'])
    (contents/'Info.plist').write_bytes(plistlib.dumps(meta))
    if any(p.suffix.lower()in ['.exe','.cmd','.dll','.gguf','.py']for p in app.rglob('*')):raise ValueError('unexpected bundle contents')
def sign(bundle,folder):
    c=bundle/'Contents'
    exe=c/'MacOS/GPU Study'
    run('xcrun','clang','-fobjc-arc','-O2','-arch','arm64','-arch','x86_64','-mmacosx-version-min=14.0',
        '-framework','Cocoa',root/'macos/main.m','-o',exe)
    run('lipo',exe,'-verify_arch','arm64','x86_64')
    run('xcrun','swift',root/'macos/icon.swift',folder/'AppIcon.iconset')
    run('iconutil','-c','icns',folder/'AppIcon.iconset','-o',c/'Resources/AppIcon.icns')
    for f in (c/'Resources/App/Runtime').glob('*/*'):
        if f.suffix=='.txt':continue
        if subprocess.run(['codesign','--verify','--strict',str(f)],capture_output=True).returncode:
            run('codesign','--force','--sign','-','--timestamp=none',f)
        run('codesign','--verify','--strict',f)
    run('codesign','--force','--sign','-','--timestamp=none',bundle)
    run('codesign','--verify','--deep','--strict','--verbose=1',bundle)
def main():
    p=argparse.ArgumentParser()
    p.add_argument('--output',type=Path,required=True)
    p.add_argument('--cache',type=Path,required=True)
    p.add_argument('--stage-only',action='store_true',help='Check resources and native architectures without creating a release')
    a=p.parse_args()
    a.output.mkdir(exist_ok=True,parents=True)
    a.cache.mkdir(exist_ok=True,parents=True)
    if not a.stage_only and sys.platform!='darwin':raise OSError('Use macOS to compile and sign the Finder app')
    with tempfile.TemporaryDirectory(dir=a.output)as temp:
        directory=Path(temp)
        folder=directory/'GPU-Study'
        bundle=folder/'GPU Study.app'
        populate(bundle,a.cache)
        print('Verified universal resources and both ABI sets',flush=True)
        if a.stage_only:return
        sign(bundle,directory)
        shutil.copyfile(root/'macos/README.md',folder/'使用说明.txt')
        archive=a.output/('GPU-Study-v'+version+'-macOS-Universal.zip')
        run('ditto','-c','-k','--norsrc','--keepParent',folder,archive)
        archive.with_suffix('.zip.sha256').write_bytes((digest(archive)+'  '+archive.name+'\n').encode())
        print('Built',archive.name,digest(archive))
if __name__=='__main__':main()
