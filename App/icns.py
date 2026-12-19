"""Package the @1x and @2x PNG renditions in an ICNS container."""
from pathlib import Path
from struct import pack
import sys

def element(key, body):
    return key.encode('ascii') + pack('>I', len(body) + 8) + body

parts = []
for points, normal, retina in [(16,'icp4','ic11'),(32,'icp5','ic12'),(128,'ic07','ic13'),
                                (256,'ic08','ic14'),(512,'ic09','ic10')]:
    for suffix, key in [('',normal),('@2x',retina)]:
        data = (Path(sys.argv[1]) / f'icon_{points}x{points}{suffix}.png').read_bytes()
        assert data.startswith(b'\x89PNG')
        parts.append(element(key,data))
Path(sys.argv[2]).write_bytes(element('icns', b''.join(parts)))
