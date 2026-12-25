"""Repackage the verified installer for a desktop with the Alpha 1 launcher."""
from pathlib import Path
import sys
from verify import app, here, pack, sha256

launcher = (here/'wd-willow-drag.desktop').read_text()
launcher = launcher.replace('Name=Set Up Willow\n','Name=Update Willow to Alpha 2\n')
launcher = launcher.replace('Comment=Set up WD Vault OS','Comment=Check your existing installation and update Willow')
launcher = launcher.replace('whole Set Up Willow folder','whole Update Willow to Alpha 2 folder')
prefix = 'Willow Update/Update Willow to Alpha 2/'
bundle = pack([(prefix+'Willow.pyz', app, 0o100644),
               (prefix+'wd-willow-alpha2.desktop', launcher.encode(), 0o100644),
               ('Willow Update/Applications', b'../../.local/share/applications', 0o120777)], (0,0,0))
if __name__=='__main__':
    with Path('Willow-Update.zip').open('xb') as file:
        file.write(bundle)
    print('Willow-Update.zip',len(bundle),sha256(bundle).hexdigest())
