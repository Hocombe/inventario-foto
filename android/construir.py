"""Construye el .apk firmado con las herramientas de Google, sin Gradle.
Uso: python construir.py 1.0.0   (el número de versión interno se calcula de él)"""
import os, subprocess, sys, shutil, pathlib, secrets, zipfile
AQUI = pathlib.Path(__file__).resolve().parent; RAIZ = AQUI.parent; FUERA = RAIZ.parent
SDK = FUERA / 'ANDROID-SDK'; BT = SDK / 'build-tools-36'; JAR = SDK / 'android-36' / 'android.jar'
CLAVES = FUERA / 'CLAVES-ANDROID'; CLAVE = CLAVES / 'inventario-foto.p12'; SECRETO = CLAVES / 'inventario-foto.contraseña.txt'
JDK = pathlib.Path(os.environ['JAVA_HOME']) / 'bin'
ORT = SDK / 'ort'; ABIS = sys.argv[2].split(',') if len(sys.argv) > 2 else ['arm64-v8a', 'armeabi-v7a']   # x86_64 solo para el emulador
version = sys.argv[1]; a, b, c = map(int, version.split('.')); codigo = a * 10000 + b * 100 + c
OBRA = AQUI / 'obra'; shutil.rmtree(OBRA, ignore_errors=True); (OBRA / 'clases').mkdir(parents=True); (OBRA / 'assets').mkdir()
def haz(*x, **k): subprocess.run([str(i) for i in x], check=True, **k)
if not CLAVE.exists():
    CLAVES.mkdir(exist_ok=True); (CLAVES / '.gitignore').write_text('*\n')
    SECRETO.write_text(secrets.token_urlsafe(24))
    haz(JDK / 'keytool', '-genkeypair', '-keystore', CLAVE, '-storetype', 'PKCS12', '-storepass:file', SECRETO, '-alias', 'inventario',
        '-keyalg', 'RSA', '-keysize', '4096', '-validity', '18000', '-dname', 'CN=Inventario con Foto')
shutil.copytree(RAIZ / 'app', OBRA / 'assets' / 'app', ignore=shutil.ignore_patterns('.claude', 'sw.js', '_*'))
haz(BT / 'aapt2', 'compile', '--dir', AQUI / 'res', '-o', OBRA / 'res.zip')
haz(BT / 'aapt2', 'link', '-o', OBRA / 'base.apk', '-I', JAR, '--manifest', AQUI / 'AndroidManifest.xml', '-A', OBRA / 'assets', '-0', 'onnx', '-0', 'wasm',
    *(['--debug-mode'] if 'x86_64' in ABIS else []), '--min-sdk-version', '26', '--target-sdk-version', '36', '--version-code', codigo, '--version-name', version, OBRA / 'res.zip')
haz(JDK / 'javac', '-Xlint:-options', '-source', '11', '-target', '11', '-encoding', 'utf-8', '-cp', f'{JAR}{os.pathsep}{ORT / "clases.jar"}', '-d', OBRA / 'clases', *AQUI.glob('src/**/*.java'))
haz(JDK / 'java', '-cp', BT / 'lib' / 'd8.jar', 'com.android.tools.r8.D8', '--release', '--min-api', '26', '--lib', JAR, '--output', OBRA, *(OBRA / 'clases').glob('**/*.class'), ORT / 'clases.jar')
with zipfile.ZipFile(OBRA / 'base.apk', 'a', zipfile.ZIP_DEFLATED) as z: 
    z.write(OBRA / 'classes.dex', 'classes.dex')
    with zipfile.ZipFile(next(ORT.glob('*.aar'))) as q:
        for n in q.namelist():
            if n.endswith('.so') and n.split('/')[1] in ABIS: z.writestr(zipfile.ZipInfo('lib/' + n[4:]), q.read(n), zipfile.ZIP_STORED)
haz(BT / 'zipalign', '-f', '-P', '16', '4', OBRA / 'base.apk', OBRA / 'alineado.apk')
fin = RAIZ / f'inventario-con-foto-{version}{"-pruebas" if "x86_64" in ABIS else ""}.apk'
haz(JDK / 'java', '-jar', BT / 'lib' / 'apksigner.jar', 'sign', '--ks', CLAVE, '--ks-pass', f'file:{SECRETO}', '--out', fin, OBRA / 'alineado.apk')
pathlib.Path(str(fin) + '.idsig').unlink(missing_ok=True); shutil.rmtree(OBRA); print(fin, round(fin.stat().st_size / 1e6, 1), 'MB')
