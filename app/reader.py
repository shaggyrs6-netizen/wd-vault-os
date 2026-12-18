"""Offline speech qualification. Private AT-SPI bus and temporary ALSA output."""
from pathlib import Path
import os, shutil, subprocess as sp, time, array, sys, re
tmp=Path('/tmp')
run=Path('/run/reader')
def start():
    os.umask(0o077)
    home=tmp/'reader'
    home.mkdir()
    schemas=tmp/'schemas'
    schemas.mkdir()
    for f in Path('/usr/share/glib-2.0/schemas').glob('*Orca*.xml'):shutil.copy(f,schemas)
    sp.run(['glib-compile-schemas',schemas],check=True)
    os.environ.update(HOME=str(home),GSETTINGS_BACKEND='memory',GSETTINGS_SCHEMA_DIR=str(schemas),GDK_BACKEND='wayland',XDG_SESSION_TYPE='wayland')
    config=tmp/'config'
    shutil.copytree('/etc/speech-dispatcher',config)
    with (config/'speechd.conf').open('a') as f:
        f.write('\nAudioOutputMethod "alsa"\nAudioALSADevice "proof"\nAddModule "espeak-ng" "sd_espeak-ng" "espeak-ng.conf"\nDefaultModule espeak-ng\n')
    (home/'.asoundrc').write_text('pcm.proof { type file slave.pcm "null" file "/tmp/speech.raw" format "raw" }\n')
    speech=sp.Popen(['speech-dispatcher','-s','-t','0','-C',config])
    time.sleep(.6)
    orca=sp.Popen(['orca','--debug-file=/tmp/orca.log'])
    samples=tmp/'speech.raw'
    log=tmp/'orca.log'
    allowed=('screen reader on','Settings','Chat','My memory','Display and text size','High contrast','Reduce motion','Done','Connect to ChatGPT','Send','Field guide to moths','Message Willow','Local only','Allow local progress','Disconnect Codex')
    reported=set()
    offset=0
    last=0
    ready=False
    with (run/'result').open('x') as report:
        for i in range(1200):
            if speech.poll()!=None or orca.poll()!=None:raise RuntimeError('Speech service stopped')
            if (run/'stop').exists():break
            if log.exists():
                with log.open(errors='replace') as f:
                    f.seek(offset)
                    for line in f:
                        if 'SPEECH OUTPUT:' not in line:continue
                        for word in allowed:
                            if word.lower() in line.lower() and word not in reported:
                                print('Orca output',word,file=report,flush=True)
                                reported.add(word)
                    offset=f.tell()
            if samples.exists():
                with samples.open('rb') as f:
                    f.seek(last)
                    raw=f.read(1048576)
                if raw:
                    pcm=array.array('h',raw[:len(raw)//2*2])
                    last+=2*len(pcm)
                    peak=max(map(abs,pcm),default=0)
                    if peak>100:
                        print('PCM bytes',last,'peak',peak,file=report,flush=True)
                        if not ready and (run/'at-spi/bus').is_socket():
                            (run/'ready').touch()
                            ready=True
            time.sleep(.25)
    orca.terminate()
    speech.terminate()
if __name__=='__main__':start()
