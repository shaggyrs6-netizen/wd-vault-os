"""Linux only. Swap the prepared file with its predecessor without discarding either inode."""
import ctypes, os, sys
libc=ctypes.CDLL(None,use_errno=True)
exchange=libc.renameat2
exchange.argtypes=[ctypes.c_int,ctypes.c_char_p,ctypes.c_int,ctypes.c_char_p,ctypes.c_uint]
if exchange(-100,os.fsencode(sys.argv[1]),-100,os.fsencode(sys.argv[2]),2):
    raise OSError(ctypes.get_errno(), 'Atomic exchange unavailable')
